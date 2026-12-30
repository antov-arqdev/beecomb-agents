// Part of Beecomb Agents (Apache-2.0); see NOTICE.
import type { Agent } from './agent-types'
import type { ProjectTask, TaskItem } from './bridge-types'
import { agentTitle } from './utils'

export interface TaskRow { key: string; /** As written in the project's file */ id?: string; label: string; text: string; status: ProjectTask['status'] }

/** What is under way first, then what is left, and what is done last (latest on top). */
export function projectRows(tasks: readonly ProjectTask[]): TaskRow[] {
  const rows = tasks.map((t, i) => ({ key: `${i}`, ...(t.id ? { id: t.id } : {}), label: t.id ?? String(i + 1), text: t.text, status: t.status }))
  const of = (status: TaskRow['status']) => rows.filter(r => r.status === status)
  return [...of('in_progress'), ...of('pending'), ...of('blocked'), ...of('completed').reverse()]
}

/** The agents' own lists, in their order, the orchestrator's first. */
export function agentRows(tasks: ReadonlyMap<string, readonly TaskItem[]>, agents: ReadonlyMap<string, Agent>): TaskRow[] {
  return [...tasks]
    .flatMap(([id, items]) => { const agent = agents.get(id); return agent ? [{ agent, items }] : [] })
    .sort((a, b) => Number(b.agent.isMain) - Number(a.agent.isMain))
    .flatMap(({ agent, items }) => items.map((t, i) => ({ key: `${agent.id}-${i}`, label: agentTitle(agent), text: t.text, status: t.status })))
}
