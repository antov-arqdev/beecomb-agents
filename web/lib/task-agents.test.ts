// Part of Beecomb Agents (Apache-2.0); see NOTICE.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Agent, ToolCallNode } from './agent-types'
import type { WatchItem } from './bridge-types'
import { taskAgents } from './task-agents'
import { watchOfAgent, whatNext } from './watch'

const agent = (id: string, over: Partial<Agent> = {}) => [id, { id, name: id, state: 'thinking', ...over } as Agent] as const
const call = (toolUseId: string, inputData: Record<string, unknown>) => [toolUseId, { id: toolUseId, toolUseId, inputData } as unknown as ToolCallNode] as const

test('finds who has a task by its id, wherever the assignment says it', () => {
  const agents = new Map([
    agent('main', { isMain: true, task: 'T001' }), agent('T002: pruebas'), agent('old', { task: 'T003', state: 'complete' }),
    agent('Desarrollador local', { launchedBy: 'b' }), agent('T0010 y RT001'), agent('paso 5'),
  ])
  const calls = new Map([call('b', { command: 'opencode run "Lee tareas/T004.md"' })])
  const found = taskAgents(['T001', 'T002', 'T003', 'T004', '5'], agents, calls)
  assert.deepEqual([...found].map(([id, a]) => [id, a.id]), [['T002', 'T002: pruebas'], ['T004', 'Desarrollador local']])
})

test('a local model is watched through its command, the main agent never', () => {
  const items: WatchItem[] = [{ sessionId: 's', agent: 'orchestrator', toolUseId: 'b', attempt: 0, since: 1 }, { sessionId: 's', agent: 'orchestrator', attempt: 0, since: 1 }]
  assert.equal(watchOfAgent(items, agent('Local', { launchedBy: 'b' })[1]), items[0])
  assert.equal(watchOfAgent(items, agent('orchestrator', { isMain: true })[1]), undefined)
})

test('says why something is not relaunched by itself', () => {
  const item: WatchItem = { sessionId: 's', agent: 'a', attempt: 0, since: 1, asks: 'delicate' }
  assert.match(whatNext(item, true)!, /a medias/)
  assert.match(whatNext(item, false)!, /apagado/)
  assert.equal(whatNext({ ...item, since: undefined }, true), undefined)
})
