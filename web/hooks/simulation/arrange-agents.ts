// Part of Beecomb Agents (Apache-2.0); see NOTICE.
import type { Agent } from '@/lib/agent-types'
import { AGENT_ROLES } from '@/lib/agent-roles'
import { placeInGroup, type Point } from '@/lib/honeycomb'

/** Where an agent is, or is heading to. */
export const settledPoint = (agent: Agent): Point => agent.home ?? agent

/**
 * Bring each group as close to the main agent as it fits, e.g. after others
 * left. Agents glide to their `home`; the ones the user dragged stay put.
 */
export function arrangeAgents(agents: Map<string, Agent>): Map<string, Agent> {
  const main = [...agents.values()].find(a => a.isMain)
  if (!main) return agents
  const isFixed = (a: Agent) => a.isMain || a.pinned || !a.role
  const taken = [...agents.values()].filter(isFixed).map(settledPoint)
  const arranged = new Map(agents)
  for (const [id, agent] of agents) {
    if (isFixed(agent) || !agent.role) continue
    const home = placeInGroup(main, AGENT_ROLES[agent.role].angle, taken)
    taken.push(home)
    arranged.set(id, { ...agent, home })
  }
  return arranged
}
