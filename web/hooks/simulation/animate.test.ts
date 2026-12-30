// Part of Beecomb Agents (Apache-2.0); see NOTICE.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { computeNextFrame } from './animate'
import { createEmptyState } from './types'
import { handleAgentSpawn } from './handle-agent-events'
import type { ProcessEventContext } from './process-event'
import type { Agent, ToolCallNode } from '@/lib/agent-types'

test('calls and agents that arrive in a frame with no elapsed time are kept', () => {
  const state = createEmptyState()
  state.agents.set('a', { id: 'a', state: 'complete', completeTime: 0, opacity: 0, scale: 1, messageBubbles: [] } as unknown as Agent)
  for (const s of ['running', 'complete']) {
    state.toolCalls.set(s, { id: s, agentId: 'a', state: s, startTime: 0, opacity: 0 } as unknown as ToolCallNode)
  }
  const first = computeNextFrame(state, 0, 0, 0, state)
  assert.deepEqual([first.agents.size, first.toolCalls.size], [1, 2])
  const next = computeNextFrame(first, 0.1, 0.1, 0.1, first)
  assert.ok(next.agents.get('a')!.opacity > 0)
  assert.ok([...next.toolCalls.values()].every(t => t.opacity > 0))
})

test('a finished agent goes away after ten seconds, with its calls; the main one stays', () => {
  const state = createEmptyState()
  for (const [id, isMain] of [['main', true], ['sub', false]] as const) {
    state.agents.set(id, { id, isMain, state: 'complete', completeTime: 0, opacity: 1, scale: 1, messageBubbles: [] } as unknown as Agent)
  }
  state.toolCalls.set('t', { id: 't', agentId: 'sub', state: 'complete', startTime: 0, opacity: 1 } as unknown as ToolCallNode)
  let current = computeNextFrame(state, 0.1, 9, 9, state)
  assert.equal(current.agents.has('sub'), true)
  for (let t = 10; t < 15; t += 0.1) current = computeNextFrame(current, 0.1, t, t, current)
  assert.deepEqual([...current.agents.keys()], ['main'])
  assert.equal(current.toolCalls.size, 0)
})

test('agents close in when others leave, and stay where the user dragged them', () => {
  const state = createEmptyState()
  const ctx = { getContextWindowSize: () => 1, nextBlockId: () => 0, generateUniqueId: () => 'x', blockIdCounter: { current: 0 } } as unknown as ProcessEventContext
  handleAgentSpawn({ name: 'main', isMain: true }, 0, state, ctx)
  for (let i = 0; i < 6; i++) handleAgentSpawn({ name: `r${i}`, label: 'qa', parent: 'main' }, 0, state, ctx)
  const distance = (a: Agent) => Math.hypot(a.x, a.y)
  const nearest = distance(state.agents.get('r0')!)
  assert.ok(distance(state.agents.get('r5')!) > nearest * 1.5)
  state.agents.set('r4', { ...state.agents.get('r4')!, x: 2000, y: 0, pinned: true })
  for (const id of ['r0', 'r1', 'r2', 'r3']) state.agents.set(id, { ...state.agents.get(id)!, state: 'complete', completeTime: 0 })
  let current = computeNextFrame(state, 0.1, 60, 60, { ...state, currentTime: 60 })
  for (let t = 60; t < 75; t += 0.1) current = computeNextFrame(current, 0.1, t, t, current)
  assert.deepEqual([...current.agents.keys()], ['main', 'r4', 'r5'])
  assert.ok(Math.abs(distance(current.agents.get('r5')!) - nearest) < 1)
  assert.equal(current.agents.get('r4')!.x, 2000)
})

test('a finished call goes away after ten seconds; a running one stays', () => {
  const state = createEmptyState()
  state.agents.set('a', { id: 'a', state: 'idle', opacity: 1, scale: 1, messageBubbles: [] } as unknown as Agent)
  state.toolCalls.set('done', { id: 'done', agentId: 'a', state: 'complete', startTime: 0, completeTime: 20, opacity: 1 } as unknown as ToolCallNode)
  state.toolCalls.set('running', { id: 'running', agentId: 'a', state: 'running', startTime: 0, opacity: 1 } as unknown as ToolCallNode)
  let current = computeNextFrame(state, 0.1, 29, 29, state)
  assert.equal(current.toolCalls.get('done')!.opacity, 1)
  for (let t = 30; t < 35; t += 0.1) current = computeNextFrame(current, 0.1, t, t, current)
  assert.deepEqual([...current.toolCalls.keys()], ['running'])
})
