// Modified from Agent Flow 0.9.7 (Apache-2.0); see NOTICE.
import type { SimulationState } from './types'
import { arrangeAgents } from './arrange-agents'
import {
  TOOL_KEEP_PER_AGENT, TOOL_KEEP_S, TOOL_MAX_RUNNING_S, AGENT_KEEP_S, AGENT_DONE_OPACITY,
  DISCOVERY_HOLD_S, DISCOVERY_LERP_SPEED,
  BUBBLE_VISIBLE_S,
  ANIM_SPEED,
} from '@/lib/canvas-constants'

function animateAgents(agents: SimulationState['agents'], deltaTime: number, currentTime: number): SimulationState['agents'] {
  let newAgents = agents
  for (const [id, agent] of agents) {
    let updated = false
    let opacity = agent.opacity
    let scale = agent.scale
    let timeAlive = agent.timeAlive
    let messageBubbles = agent.messageBubbles
    let { x, y, home } = agent

    if (home) {
      const share = Math.min(1, deltaTime * ANIM_SPEED.agentGlide)
      x += (home.x - x) * share
      y += (home.y - y) * share
      if (Math.hypot(home.x - x, home.y - y) < 0.5) { ({ x, y } = home); home = undefined }
      updated = true
    }
    if (agent.state !== 'complete' && opacity < 1) { opacity = Math.min(1, opacity + deltaTime * ANIM_SPEED.agentFadeIn); updated = true }
    if (scale < 1) { scale = Math.min(1, scale + deltaTime * ANIM_SPEED.agentScaleIn); updated = true }
    if (agent.state === 'complete' && !agent.isMain) {
      const floor = currentTime - (agent.completeTime ?? 0) < AGENT_KEEP_S ? AGENT_DONE_OPACITY : 0
      if (opacity > floor) { opacity = Math.max(floor, opacity - deltaTime * ANIM_SPEED.agentFadeOut); updated = true }
      else if (opacity < floor) { opacity = Math.min(floor, opacity + deltaTime * ANIM_SPEED.agentFadeIn); updated = true }
    }
    if (agent.state !== 'complete') { timeAlive += deltaTime; updated = true }
    // Prune expired message bubbles
    if (messageBubbles.length > 0) {
      const pruned = messageBubbles.filter(b => currentTime - b.time <= BUBBLE_VISIBLE_S)
      if (pruned.length !== messageBubbles.length) { messageBubbles = pruned; updated = true }
    }
    if (updated) {
      if (newAgents === agents) newAgents = new Map(agents)
      newAgents.set(id, { ...agent, x, y, home, opacity, scale, timeAlive, messageBubbles })
    }
  }
  return newAgents
}

function animateEdges(edges: SimulationState['edges'], deltaTime: number): SimulationState['edges'] {
  if (edges.some(e => e.opacity < 1)) {
    return edges.map(e =>
      e.opacity < 1 ? { ...e, opacity: Math.min(1, e.opacity + deltaTime * ANIM_SPEED.edgeFadeIn) } : e
    )
  }
  return edges
}

/** Ids of the calls each agent finished just now. The map is in start order. */
export function recentToolCalls(toolCalls: SimulationState['toolCalls'], currentTime: number): Set<string> {
  const counts = new Map<string, number>()
  const keep = new Set<string>()
  for (const [id, tc] of [...toolCalls].reverse()) {
    if (tc.state === 'running' || currentTime - (tc.completeTime ?? tc.startTime) >= TOOL_KEEP_S) continue
    const count = (counts.get(tc.agentId) ?? 0) + 1
    counts.set(tc.agentId, count)
    if (count <= TOOL_KEEP_PER_AGENT) keep.add(id)
  }
  return keep
}

function animateToolCalls(toolCalls: SimulationState['toolCalls'], deltaTime: number, newTime: number): SimulationState['toolCalls'] {
  let newToolCalls = toolCalls
  const keep = recentToolCalls(toolCalls, newTime)
  for (const [id, tc] of toolCalls) {
    let newOpacity = tc.opacity
    if (tc.state === 'running') {
      const runningSince = newTime - tc.startTime
      if (runningSince > TOOL_MAX_RUNNING_S) {
        newOpacity = Math.max(0, tc.opacity - deltaTime * ANIM_SPEED.toolFadeOut)
      } else {
        newOpacity = Math.min(1, tc.opacity + deltaTime * ANIM_SPEED.toolFadeIn)
      }
    } else {
      newOpacity = keep.has(id)
        ? Math.min(1, tc.opacity + deltaTime * ANIM_SPEED.toolFadeIn)
        : Math.max(0, tc.opacity - deltaTime * ANIM_SPEED.toolFadeOut)
    }
    if (newOpacity !== tc.opacity) {
      if (newToolCalls === toolCalls) newToolCalls = new Map(toolCalls)
      newToolCalls.set(id, { ...tc, opacity: newOpacity })
    }
  }
  return newToolCalls
}

function cleanupFaded(
  agents: SimulationState['agents'],
  toolCalls: SimulationState['toolCalls'],
  edges: SimulationState['edges'],
  originalAgents: SimulationState['agents'],
  originalToolCalls: SimulationState['toolCalls'],
  newTime: number,
): { agents: SimulationState['agents']; toolCalls: SimulationState['toolCalls']; edges: SimulationState['edges'] } {
  let newAgents = agents
  let newToolCalls = toolCalls
  let filteredEdges = edges

  // Cleanup faded agents (completed sub-agents) and their edges
  const fadedAgentIds: string[] = []
  for (const [id, agent] of newAgents) {
    if (!agent.isMain && agent.state === 'complete' && agent.opacity <= 0 && newTime - (agent.completeTime ?? 0) >= AGENT_KEEP_S) {
      fadedAgentIds.push(id)
    }
  }
  if (fadedAgentIds.length > 0) {
    if (newAgents === originalAgents) newAgents = new Map(originalAgents)
    const fadedSet = new Set(fadedAgentIds)
    for (const id of fadedAgentIds) newAgents.delete(id)
    newAgents = arrangeAgents(newAgents)
    filteredEdges = filteredEdges.filter(e => !fadedSet.has(e.from) && !fadedSet.has(e.to))
  }

  // Cleanup faded tool calls (opacity <= 0) and their edges
  const fadedToolIds: string[] = []
  const keep = recentToolCalls(newToolCalls, newTime)
  for (const [id, tc] of newToolCalls) {
    // New calls start transparent too: only those already let go are removed
    const isExpired = tc.state === 'running' ? newTime - tc.startTime > TOOL_MAX_RUNNING_S : !keep.has(id)
    if ((tc.opacity <= 0 && isExpired) || !newAgents.has(tc.agentId)) fadedToolIds.push(id)
  }
  if (fadedToolIds.length > 0) {
    if (newToolCalls === originalToolCalls) newToolCalls = new Map(originalToolCalls)
    const fadedSet = new Set(fadedToolIds)
    for (const id of fadedToolIds) newToolCalls.delete(id)
    filteredEdges = filteredEdges.filter(e => !(e.type === 'tool' && fadedSet.has(e.to)))
  }

  // Remove orphaned edges whose endpoints no longer exist
  filteredEdges = filteredEdges.filter(e => {
    const fromExists = newAgents.has(e.from)
    if (!fromExists) return false
    const toExists = newAgents.has(e.to) || newToolCalls.has(e.to)
    return toExists
  })
  return { agents: newAgents, toolCalls: newToolCalls, edges: filteredEdges }
}

function animateDiscoveries(discoveries: SimulationState['discoveries'], deltaTime: number, newTime: number): SimulationState['discoveries'] {
  return discoveries
    .map(d => {
      const age = newTime - d.timestamp
      const lerpT = Math.min(1, deltaTime * DISCOVERY_LERP_SPEED)
      const x = d.x + (d.targetX - d.x) * lerpT
      const y = d.y + (d.targetY - d.y) * lerpT
      if (age < DISCOVERY_HOLD_S) {
        return { ...d, x, y, opacity: Math.min(0.9, d.opacity + deltaTime * ANIM_SPEED.discoveryFadeIn) }
      } else {
        return { ...d, x, y, opacity: Math.max(0, d.opacity - deltaTime * ANIM_SPEED.discoveryFadeOut) }
      }
    })
    .filter(d => d.opacity > 0)
}

export function animateParticles(particles: SimulationState['particles'], deltaTime: number, speed: number): SimulationState['particles'] {
  return particles.flatMap(p => {
    const isHandover = p.type === 'dispatch' || p.type === 'return'
    const isReturn = p.type === 'return' || p.type === 'tool_return'
    const step = deltaTime * speed * (isHandover ? ANIM_SPEED.handoverSpeed : ANIM_SPEED.particleSpeed)
    const progress = isReturn ? p.progress - step : p.progress + step
    if (progress > 0 && progress < 1) return [{ ...p, progress }]
    return p.repeats ? [{ ...p, progress: isReturn ? 1 : 0, repeats: p.repeats - 1 }] : []
  })
}

export function computeNextFrame(prev: SimulationState, deltaTime: number, newTime: number, maxT: number, currentState: SimulationState): SimulationState {
      const newAgentsRaw = animateAgents(currentState.agents, deltaTime, currentState.currentTime)
      const newEdgesRaw = animateEdges(currentState.edges, deltaTime)
      const newToolCallsRaw = animateToolCalls(currentState.toolCalls, deltaTime, newTime)

      const { agents: newAgents, toolCalls: newToolCalls, edges: filteredEdges } =
        cleanupFaded(newAgentsRaw, newToolCallsRaw, newEdgesRaw, currentState.agents, currentState.toolCalls, newTime)

      const newDiscoveries = animateDiscoveries(currentState.discoveries, deltaTime, newTime)
      const newParticles = animateParticles(currentState.particles, deltaTime, currentState.speed)

      return {
        ...currentState, currentTime: newTime, eventIndex: currentState.eventIndex,
        agents: newAgents, toolCalls: newToolCalls,
        particles: newParticles, edges: filteredEdges,
        discoveries: newDiscoveries,
        maxTimeReached: maxT,
      }
}
