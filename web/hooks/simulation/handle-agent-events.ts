// Modified from Agent Flow 0.9.7 (Apache-2.0); see NOTICE.
import {
  type Agent,
  type TimelineEntry,
  emptyContextBreakdown,
} from '@/lib/agent-types'
import { COLORS } from '@/lib/colors'
import { arrangeAgents, settledPoint } from './arrange-agents'
import { placeInGroup } from '@/lib/honeycomb'
import { AGENT_ROLES, agentRole } from '@/lib/agent-roles'
import { withTimelineModel } from '@/lib/timeline-models'
import { pushTimelineBlock, type ProcessEventContext, type MutableEventState } from './process-event'
import { isAgentCall } from '@/lib/tool-progress'
import { edgeId, asString, asBoolean } from './types'

/** Agent types that say nothing about the agent: its description is a better title. */
const GENERIC_AGENT_TYPES = new Set(['general-purpose', 'claude', 'fork', 'workflow-subagent'])

function spawnLabel(payload: Record<string, unknown>): string | undefined {
  if (typeof payload.label === 'string' && payload.label) return payload.label
  const type = payload.agentType
  return typeof type === 'string' && type && !GENERIC_AGENT_TYPES.has(type) ? type : undefined
}

export function handleAgentSpawn(
  payload: Record<string, unknown>,
  currentTime: number,
  state: MutableEventState,
  ctx: ProcessEventContext,
): void {
  const name = asString(payload.name)
  // The call that launched the agent knows which agent made it better than the hook does
  const launchCall = [...state.toolCalls.values()].find(tc => tc.toolUseId && tc.toolUseId === payload.parentToolUseId)
  const parentId = launchCall?.agentId ?? (typeof payload.parent === 'string' ? payload.parent : undefined)
  const isMain = asBoolean(payload.isMain)
  const task = typeof payload.task === 'string' ? payload.task : undefined
  const model = typeof payload.model === 'string' ? payload.model : undefined
  const effort = typeof payload.effort === 'string' ? payload.effort : undefined
  const modelFamily = typeof payload.modelFamily === 'string' ? payload.modelFamily : undefined
  const label = spawnLabel(payload)
  const launchedBy = asString(payload.parentToolUseId) || undefined
  const tokensMax = typeof payload.tokensMax === 'number' && payload.tokensMax > 0 ? payload.tokensMax : undefined
  const runtime = payload.runtime === 'codex' ? 'codex' as const : undefined

  // If the agent already exists (e.g. session resuming after inactivity),
  // reactivate it instead of replacing — preserves accumulated stats.
  const existing = state.agents.get(name)
  if (existing) {
    state.agents.set(name, {
      ...existing,
      state: 'idle',
      completeTime: undefined,
      ...(task ? { task } : {}),
      ...(model && model !== existing.model ? { model, modelFamily, tokensMax: ctx.getContextWindowSize(model) } : {}),
      ...(modelFamily ? { modelFamily } : {}),
      ...(tokensMax ? { tokensMax } : {}),
      ...(runtime ? { runtime } : {}),
      ...(effort ? { effort } : {}),
      ...(launchedBy ? { launchedBy } : {}),
      ...(label ? { label } : {}),
    })
    // The type can arrive after the first event, and it decides the group
    if (label && label !== existing.label && existing.role) {
      const role = agentRole({ name, label, external: asBoolean(payload.external) })
      if (role !== existing.role) {
        state.agents.set(name, { ...state.agents.get(name)!, role })
        state.agents = arrangeAgents(state.agents)
      }
    }
    if (model) recordTimelineModel(state, name, model)
    return
  }

  const parent = parentId ? state.agents.get(parentId) : undefined
  const role = parent ? agentRole({ name, label, external: asBoolean(payload.external) }) : undefined
  // Groups grow from the main agent, whoever launched each one
  const origin = [...state.agents.values()].find(a => a.isMain) ?? parent
  const { x, y } = role && origin ? placeInGroup(origin, AGENT_ROLES[role].angle, [...state.agents.values()].map(settledPoint)) : { x: 0, y: 0 }

  const agent: Agent = {
    id: name, name, state: 'idle',
    parentId: parentId || null,
    tokensUsed: 0, tokensMax: tokensMax ?? ctx.getContextWindowSize(model),
    contextBreakdown: emptyContextBreakdown(),
    toolCalls: 0, timeAlive: 0,
    x, y, vx: 0, vy: 0,
    pinned: false, isMain,
    ...(runtime ? { runtime } : {}),
    ...(model ? { model } : {}),
    ...(modelFamily ? { modelFamily } : {}),
    ...(effort ? { effort } : {}),
    ...(label ? { label } : {}),
    ...(launchedBy ? { launchedBy } : {}),
    ...(role ? { role } : {}),
    task,
    spawnTime: currentTime,
    opacity: 0, scale: 0.3,
    messageBubbles: [],
  }
  state.agents.set(name, agent)

  if (parentId) {
    state.edges.push({ id: edgeId(parentId, name), from: parentId, to: name, type: 'parent-child', opacity: 0 })
  }

  // Keep models recorded by an earlier entry for this name (the agent itself
  // may have been cleaned up after fading out)
  const previousModels = state.timelineEntries.get(name)?.models
  const timelineEntry: TimelineEntry = {
    id: `timeline-${name}`,
    agentId: name,
    agentName: name,
    startTime: currentTime,
    blocks: [],
    ...(previousModels ? { models: previousModels } : {}),
  }
  pushTimelineBlock(timelineEntry, currentTime, { type: 'idle', label: 'Iniciando', color: COLORS.idle }, ctx)
  state.timelineEntries.set(name, timelineEntry)
  if (model) recordTimelineModel(state, name, model)

  state.conversations.set(name, [])

}

export function handleAgentComplete(
  payload: Record<string, unknown>,
  currentTime: number,
  state: MutableEventState,
  ctx: ProcessEventContext,
): void {
  const name = asString(payload.name)
  const agent = state.agents.get(name)
  if (agent && agent.state !== 'complete') {
    state.agents.set(name, { ...agent, state: 'complete', completeTime: currentTime })

    const entry = state.timelineEntries.get(name)
    if (entry) {
      pushTimelineBlock(entry, currentTime, { type: 'complete', label: 'Terminado', color: COLORS.complete, endTime: currentTime }, ctx)
      entry.endTime = currentTime
    }

    const agentsToComplete = [name]
    for (const [childId, childAgent] of state.agents) {
      if (childAgent.parentId === name && childAgent.state !== 'complete') {
        state.agents.set(childId, { ...childAgent, state: 'complete', completeTime: currentTime })
        agentsToComplete.push(childId)
        const childEntry = state.timelineEntries.get(childId)
        if (childEntry) {
          pushTimelineBlock(childEntry, currentTime, { type: 'complete', label: 'Terminado', color: COLORS.complete, endTime: currentTime }, ctx)
          childEntry.endTime = currentTime
        }
      }
    }

    for (const [tcId, tc] of state.toolCalls) {
      // The call that launched it is over too, even if its own result never comes
      const launchedIt = isAgentCall(tc) && tc.toolUseId !== undefined && tc.toolUseId === agent.launchedBy
      if ((launchedIt || agentsToComplete.includes(tc.agentId)) && tc.state === 'running') {
        state.toolCalls.set(tcId, { ...tc, state: 'complete', completeTime: currentTime })
      }
    }
  }
}

export function handlePermissionRequested(
  payload: Record<string, unknown>,
  currentTime: number,
  state: MutableEventState,
  ctx: ProcessEventContext,
): void {
  const agentName = asString(payload.agent, 'Orchestrator')
  const agent = state.agents.get(agentName)
  if (agent && agent.state !== 'complete') {
    state.agents.set(agentName, {
      ...agent,
      state: 'waiting_permission',
    })

    const entry = state.timelineEntries.get(agentName)
    if (entry) {
      pushTimelineBlock(entry, currentTime, { type: 'idle', label: 'Espera permiso', color: COLORS.waiting_permission }, ctx)
    }
  }
}

export function handleAgentIdle(
  payload: Record<string, unknown>,
  state: MutableEventState,
): void {
  const idleName = asString(payload.name)
  const idleAgent = state.agents.get(idleName)
  if (idleAgent && (idleAgent.state === 'tool_calling' || idleAgent.state === 'waiting_permission')) {
    state.agents.set(idleName, { ...idleAgent, state: 'thinking', currentTool: undefined })
  }
}

export function handleModelDetected(
  payload: Record<string, unknown>,
  state: MutableEventState,
  ctx: ProcessEventContext,
): void {
  const agentName = asString(payload.agent)
  const model = asString(payload.model)
  const effort = typeof payload.effort === 'string' ? payload.effort : undefined
  const modelFamily = typeof payload.modelFamily === 'string' ? payload.modelFamily : undefined
  const agent = state.agents.get(agentName)
  if (agent) {
    state.agents.set(agentName, {
      ...agent,
      model,
      ...(effort ? { effort } : {}),
      ...(model !== agent.model ? { modelFamily, tokensMax: ctx.getContextWindowSize(model) } : {}),
      ...(modelFamily ? { modelFamily } : {}),
    })
  }
  recordTimelineModel(state, agentName, model)
}

/** Add a model to the agent's timeline entry, which outlives the agent node. */
function recordTimelineModel(state: MutableEventState, agentName: string, model: string): void {
  const entry = state.timelineEntries.get(agentName)
  if (!entry) return
  const updated = withTimelineModel(entry, model)
  if (updated !== entry) state.timelineEntries.set(agentName, updated)
}
