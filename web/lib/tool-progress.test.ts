// Part of Beecomb Agents (Apache-2.0); see NOTICE.
import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import type { Agent, SimulationEvent, ToolCallNode } from './agent-types'
import { formatElapsed, toolProgress } from './tool-progress'
import { createEmptyState } from '../hooks/simulation/types'
import { processEvent } from '../hooks/simulation/process-event'

const call = (over: Partial<ToolCallNode>) => ({ id: 't', agentId: 'main', toolName: 'Bash', state: 'running', args: 'make verify', startedAt: 0, ...over }) as ToolCallNode
const child = (over: Partial<Agent>) => ({ id: 'qa', label: 'dt-qa', state: 'thinking', toolCalls: 8, tokensUsed: 34_000, messageBubbles: [], lastActiveAt: 0, ...over }) as Agent

test('elapsed time reads as a clock', () => {
  assert.deepEqual([42_000, 725_000, 3_840_000].map(formatElapsed), ['0:42', '12:05', '1 h 04 min'])
})

test('a launched agent shows its step, its work and whether it moves on', () => {
  const agentCall = call({ toolName: 'Agent', args: 'revisa la tarea 1' })
  const step = call({ id: 's', agentId: 'qa', args: 'pnpm test' })
  const at = (now: number) => toolProgress(agentCall, child({}), [agentCall, step], now)
  assert.equal(at(30_000).title, 'dt-qa')
  assert.deepEqual(at(30_000).lines.map(l => l.text), ['revisa la tarea 1', '▸ Bash: pnpm test', '8 acciones · 34k tokens'])
  assert.equal(at(30_000).status.text, 'En curso · 0:30')
  assert.equal(at(90_000).status.tone, 'warning')
  assert.equal(at(400_000).status.tone, 'warning', 'whether it is stuck is not decided here')
  const stuck = toolProgress(agentCall, child({}), [agentCall, step], 400_000, { sessionId: 's', agent: 'qa', attempt: 1, since: 0 })
  assert.deepEqual([stuck.status.text, stuck.status.tone, stuck.lines.at(-1)?.text], ['Sin respuesta · 6:40', 'error', 'Intento 1 de 3'])
})

test('the command that runs a local model shows how the model goes', () => {
  const { title, lines } = toolProgress(call({ args: 'opencode run x' }), child({ label: 'Desarrollador local' }), [], 1000)
  assert.deepEqual([title, lines.length], ['Desarrollador local', 3])
})

test('finished calls say how long they took and how they went', () => {
  assert.equal(toolProgress(call({ state: 'complete', endedAt: 65_000, result: 'a\n12 passed' }), undefined, [], 0).status.text, 'Listo en 1:05')
  assert.equal(toolProgress(call({ state: 'complete', endedAt: 100, result: 'a\n12 passed' }), undefined, [], 0).lines[1].text, '12 passed')
  assert.equal(toolProgress(call({ state: 'error', endedAt: 3000, errorMessage: 'Exit code 1' }), undefined, [], 0).status.text, 'Falló en 0:03')
})

function run(events: Array<[SimulationEvent['type'], Record<string, unknown>, number]>) {
  const ctx = { getContextWindowSize: () => 200_000, blockIdCounter: { current: 0 } }
  let state = createEmptyState()
  for (const [type, payload, at] of events) state = processEvent({ time: 0, type, payload, at }, state, ctx)
  return state
}
const launch: Parameters<typeof run>[0] = [
  ['agent_spawn', { name: 'main', isMain: true }, 1],
  ['agent_spawn', { name: 'qa', parent: 'main', parentToolUseId: 'A' }, 2],
  ['tool_call_start', { agent: 'main', tool: 'Agent', toolUseId: 'A', args: 'x' }, 3],
]
const agentCallOf = (state: ReturnType<typeof run>) => [...state.toolCalls.values()].find(c => c.toolUseId === 'A')!

test('the call that launched an agent ends with it', () => {
  const ended = agentCallOf(run([...launch, ['agent_complete', { name: 'qa' }, 50]]))
  assert.deepEqual([ended.state, ended.startedAt, ended.endedAt], ['complete', 3, 50])
})

test('an agent in the background keeps its call running', () => {
  const result: Parameters<typeof run>[0][number] = ['tool_call_end', { agent: 'main', tool: 'Agent', toolUseId: 'A', result: 'Async agent launched successfully.' }, 4]
  assert.equal(agentCallOf(run([...launch, result])).state, 'running')
  assert.equal(agentCallOf(run([...launch, result, ['agent_complete', { name: 'qa' }, 50]])).state, 'complete')
})
