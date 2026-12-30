// Part of Beecomb Agents (Apache-2.0); see NOTICE.
import type { Agent, SimulationEvent } from '@/lib/agent-types'
import { asNumber, asString } from './types'

/** What one agent has used. Kept after its node goes away. */
export interface AgentSpending {
  name: string
  label?: string
  isMain?: boolean
  tokensUsed: number
  /** Real cost, when known */
  cost?: number
  model?: string
}

type Spending = Map<string, AgentSpending>

/** Update what each agent has used after an event. Agents that finished before
 *  the panel was opened have no node, but their usage arrives all the same. */
export function recordSpending(spending: Spending, before: Map<string, Agent>, agents: Map<string, Agent>, event: SimulationEvent): Spending {
  const next = new Map(spending)
  for (const [id, agent] of agents) {
    if (before.get(id) === agent) continue
    const known = next.get(id)
    // A node that comes back starts from zero until its usage is reported
    const isBlank = agent.tokensUsed === 0 && agent.cost === undefined
    next.set(id, {
      name: agent.name,
      label: agent.label,
      isMain: agent.isMain,
      tokensUsed: isBlank ? known?.tokensUsed ?? 0 : agent.tokensUsed,
      cost: agent.cost ?? known?.cost,
      model: agent.model ?? known?.model,
    })
  }
  const { payload } = event
  const id = asString(payload.agent)
  if (id && !agents.has(id) && (event.type === 'context_update' || event.type === 'model_detected')) {
    const known = next.get(id) ?? { name: id, tokensUsed: 0 }
    next.set(id, event.type === 'model_detected'
      ? { ...known, model: asString(payload.model) || known.model }
      : { ...known, tokensUsed: asNumber(payload.tokens), cost: typeof payload.costUsd === 'number' ? payload.costUsd : known.cost })
  }
  return next
}
