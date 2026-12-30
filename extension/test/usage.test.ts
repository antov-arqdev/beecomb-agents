// Part of Beecomb Agents (Apache-2.0); see NOTICE.
import { it } from 'node:test'
import assert from 'node:assert/strict'
import { messageCost, recordUsage, type AgentUsage } from '../src/usage'

const close = (a: number | undefined, b: number) => assert.ok(a !== undefined && Math.abs(a - b) < 1e-9, `${a} != ${b}`)

it('prices each kind of token at its own rate', () => {
  const usage = { input_tokens: 1e6, output_tokens: 1e6, cache_read_input_tokens: 1e6, cache_creation_input_tokens: 2e6, cache_creation: { ephemeral_1h_input_tokens: 1e6 } }
  close(messageCost('claude-opus-5-6', usage), 4 + 20 + 0.2 + 5 + 8)
  close(messageCost('claude-sonnet-5-6', { output_tokens: 1e6 }), 10)
  close(messageCost('claude-opus-4-1', { output_tokens: 1e6 }), 75)
  close(messageCost('claude-opus-5', { output_tokens: 1e6 }), 25)
  assert.equal(messageCost('qwen3.6:35b', { output_tokens: 1 }), undefined)
})

it('counts a response once although it spans several lines', () => {
  const usages = new Map<string, AgentUsage>()
  const message = { id: 'm1', model: 'claude-sonnet-5-6', usage: { input_tokens: 1000, output_tokens: 1000 } }
  recordUsage(usages, 'a', message); recordUsage(usages, 'a', message)
  recordUsage(usages, 'a', { ...message, id: 'm2' })
  close(usages.get('a')?.costUsd, 0.024)
  assert.equal(usages.get('a')?.contextTokens, 2000)
})
