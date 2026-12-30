// Part of Beecomb Agents (Apache-2.0); see NOTICE.
import type { Agent, ToolCallNode } from './agent-types'
import { isAgentCall, toolProgress, type ProgressLine } from './tool-progress'
import { agentTitle } from './utils'

export interface Relaunchable {
  name: string
  status: ProgressLine
  /** What to ask for, without its session */
  target: { agent: string; toolUseId?: string }
}

function forAgent(agent: Agent | undefined, toolCalls: Map<string, ToolCallNode>, now: number): Relaunchable | undefined {
  if (!agent || agent.isMain || agent.state === 'complete' || agent.runtime === 'codex') return undefined
  const launch = [...toolCalls.values()].find(c => c.toolUseId && c.toolUseId === agent.launchedBy)
  // A local model runs inside a command of the agent that launched it
  const target = launch && !isAgentCall(launch) ? { agent: launch.agentId, toolUseId: launch.toolUseId } : { agent: agent.id }
  const since = { toolName: 'Agent', state: 'running', args: '', startedAt: launch?.startedAt } as ToolCallNode
  return { name: agentTitle(agent), status: toolProgress(since, agent, [], now).status, target }
}

/** What the panel can relaunch: the call that was clicked, or else the agent in focus. */
export function relaunchable(
  agentId: string | null, toolCallId: string | null, agents: Map<string, Agent>, toolCalls: Map<string, ToolCallNode>, now: number,
): Relaunchable | undefined {
  const call = toolCallId ? toolCalls.get(toolCallId) : undefined
  if (!call) return forAgent(agentId ? agents.get(agentId) : undefined, toolCalls, now)
  if (call.state !== 'running' || !call.toolUseId) return undefined
  if (isAgentCall(call)) return forAgent([...agents.values()].find(a => a.launchedBy === call.toolUseId), toolCalls, now)
  if (call.toolName !== 'Bash') return undefined
  const owner = forAgent(agents.get(call.agentId), toolCalls, now)
  if (owner?.target.toolUseId) return owner
  return { name: `Bash: ${call.args}`, status: toolProgress(call, undefined, [], now).status, target: { agent: call.agentId, toolUseId: call.toolUseId } }
}
