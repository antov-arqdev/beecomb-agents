// Part of Beecomb Agents (Apache-2.0); see NOTICE.
/** Which agent has each task of the project's file. */
import type { Agent, ToolCallNode } from './agent-types'

const isActive = (agent: Agent) => agent.state !== 'complete'

/** Ids such as "T012": a bare number could be anything. */
function mentions(id: string): RegExp | undefined {
  if (!/\d/.test(id) || !/\p{L}/u.test(id)) return undefined
  return new RegExp(`(?<![\\p{L}\\p{N}_-])${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}_])`, 'iu')
}

/** What the agent was asked to do, in every place where it may say the id. */
function assignment(agent: Agent, calls: ReadonlyMap<string, ToolCallNode>): string {
  const launch = agent.launchedBy ? [...calls.values()].find(c => c.toolUseId === agent.launchedBy) : undefined
  return [agent.name, agent.task, launch?.args, launch?.inputData && JSON.stringify(launch.inputData)].filter(Boolean).join('\n')
}

/** The agent at work on each task; the latest one if there are several. */
export function taskAgents(ids: readonly string[], agents: ReadonlyMap<string, Agent>, calls: ReadonlyMap<string, ToolCallNode>): Map<string, Agent> {
  const found = new Map<string, Agent>()
  const working = [...agents.values()].filter(a => !a.isMain && isActive(a)).map(agent => ({ agent, text: assignment(agent, calls) }))
  for (const id of ids) {
    const pattern = mentions(id)
    const agent = pattern && working.findLast(w => pattern.test(w.text))?.agent
    if (agent) found.set(id, agent)
  }
  return found
}
