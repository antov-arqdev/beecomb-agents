// Part of Beecomb Agents (Apache-2.0); see NOTICE.
/** Task lists the agents keep, read from the tools they manage them with. */
import type { TaskItem } from './protocol'

const TEXT_MAX = 200

interface TrackedTask extends TaskItem {
  id?: string
  /** Call that created it, until its result says its id */
  callId?: string
}

export type TaskLists = Map<string, TrackedTask[]>

function toStatus(value: unknown): TaskItem['status'] {
  return value === 'in_progress' || value === 'completed' ? value : 'pending'
}

function toItems(value: unknown): TrackedTask[] | undefined {
  if (!Array.isArray(value)) return undefined
  return value.flatMap(item => {
    const text = item?.content
    return typeof text === 'string' && item.status !== 'cancelled' ? [{ text: text.slice(0, TEXT_MAX), status: toStatus(item.status) }] : []
  })
}

function updatePlan(tasks: TrackedTask[], input: Record<string, unknown>): TrackedTask[] {
  const replaced = toItems(input.items)
  if (replaced) return replaced
  const next = tasks.map(t => ({ ...t }))
  if (input.advance) {
    for (const t of next) if (t.status === 'in_progress') t.status = 'completed'
    const pending = next.find(t => t.status === 'pending')
    if (pending) pending.status = 'in_progress'
  }
  for (const n of Array.isArray(input.done) ? input.done : []) if (next[n - 1]) next[n - 1].status = 'completed'
  if (typeof input.start === 'number' && next[input.start - 1]) next[input.start - 1].status = 'in_progress'
  return next
}

/** Apply a tool call to its agent's list. Returns whether it was about tasks. */
export function applyTaskTool(lists: TaskLists, agent: string, tool: string, input: Record<string, unknown>, callId?: string): boolean {
  const tasks = lists.get(agent) ?? []
  const name = tool.split('__').pop()!.toLowerCase()
  if (name === 'todowrite') {
    const items = toItems(input.todos)
    if (!items) return false
    lists.set(agent, items)
  } else if (name === 'update_plan') {
    lists.set(agent, updatePlan(tasks, input))
  } else if (name === 'wrap_up') {
    if (tasks.length === 0) return false
    lists.set(agent, tasks.map(t => ({ ...t, status: 'completed' })))
  } else if (name === 'taskcreate') {
    // A new list starts once the previous one is done
    const isDone = tasks.every(t => t.status === 'completed')
    lists.set(agent, [...(isDone ? [] : tasks), { text: String(input.subject ?? '').slice(0, TEXT_MAX), status: 'pending', callId }])
  } else if (name === 'taskupdate') {
    const id = String(input.taskId ?? '')
    if (!tasks.some(t => t.id === id)) return false
    lists.set(agent, input.status === 'deleted' ? tasks.filter(t => t.id !== id) : tasks.map(t => (t.id !== id ? t : {
      ...t,
      ...(input.status ? { status: toStatus(input.status) } : {}),
      ...(typeof input.subject === 'string' ? { text: input.subject.slice(0, TEXT_MAX) } : {}),
    })))
  } else return false
  return true
}

/** TaskCreate's result says the id that later updates use, e.g. "Task #3 created". */
export function noteTaskResult(lists: TaskLists, callId: string, result: string): void {
  for (const tasks of lists.values()) {
    const task = tasks.find(t => t.callId === callId)
    if (!task) continue
    task.id = /#(\w+)/.exec(result)?.[1]
    task.callId = undefined
  }
}

export function tasksPayload(agent: string, tasks: TaskItem[]): Record<string, unknown> {
  return { agent, tasks: tasks.map(({ text, status }) => ({ text, status })) }
}
