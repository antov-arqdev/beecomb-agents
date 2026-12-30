// Part of Beecomb Agents (Apache-2.0); see NOTICE.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { processEvent, type ProcessEventContext } from './process-event'
import { computeNextFrame } from './animate'
import { createEmptyState } from './types'
import { agentSpend } from '@/components/agent-visualizer/canvas/draw-cost'
import type { SimulationEvent } from '@/lib/agent-types'

const ctx: ProcessEventContext = { getContextWindowSize: () => 200_000, blockIdCounter: { current: 0 } }

test('the total keeps what agents used after they are gone', () => {
  let state = createEmptyState()
  const send = (type: string, payload: Record<string, unknown>) => {
    state = processEvent({ time: state.currentTime, type, payload } as SimulationEvent, state, ctx)
  }
  const total = () => [...state.spending.values()].reduce((sum, a) => sum + agentSpend(a), 0)
  send('agent_spawn', { name: 'main', isMain: true })
  send('context_update', { agent: 'main', tokens: 1000, costUsd: 2 })
  send('agent_spawn', { name: 'qa', parent: 'main' })
  send('context_update', { agent: 'qa', tokens: 500, costUsd: 3 })
  send('context_update', { agent: 'finished before opening', tokens: 700, costUsd: 5 })
  send('agent_spawn', { name: 'local', parent: 'main', model: 'ollama/muse-dev:latest' })
  send('context_update', { agent: 'local', tokens: 90_000 })
  assert.equal(total(), 10)

  send('agent_complete', { name: 'qa' })
  for (let t = 0; t < 15; t += 0.1) state = computeNextFrame(state, 0.1, t, t, { ...state, currentTime: t })
  assert.deepEqual([...state.agents.keys()], ['main', 'local'])
  assert.equal(total(), 10)

  send('agent_spawn', { name: 'qa', parent: 'main' })
  assert.equal(total(), 10)
  send('context_update', { agent: 'qa', tokens: 800, costUsd: 4 })
  assert.equal(total(), 11)
})
