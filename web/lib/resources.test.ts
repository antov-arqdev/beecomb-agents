// Part of Beecomb Agents (Apache-2.0); see NOTICE.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { formatGB, resourcesLine } from './resources'
import { processEvent } from '@/hooks/simulation/process-event'
import { createEmptyState } from '@/hooks/simulation/types'
import { COLORS, getStateColor } from './colors'
import { AGENT_ROLES } from './agent-roles'

test('says what each kind of agent uses', () => {
  const claude = { isMain: false, model: 'claude-opus-5-6', state: 'thinking' } as const
  assert.equal(formatGB(48 * 1024 ** 3), '48 GB')
  assert.equal(resourcesLine(claude, { cpu: 4.26, memBytes: 0.35 * 1024 ** 3 }, true), 'RAM: 0.3 GB · CPU: 4.3%')
  assert.equal(resourcesLine(claude, undefined, true), 'RAM: compartida con Claude')
  assert.equal(resourcesLine({ ...claude, model: 'ollama/muse-dev:latest' }, undefined, true), 'RAM: modelo sin cargar')
  assert.equal(resourcesLine(claude, undefined, false), undefined)
})

test('keeps the latest task list of each agent', () => {
  const ctx = { getContextWindowSize: () => 1, blockIdCounter: { current: 0 } }
  const send = (state: ReturnType<typeof createEmptyState>, tasks: unknown) =>
    processEvent({ time: 0, type: 'tasks_update', payload: { agent: 'a', tasks } }, state, ctx)
  const state = send(send(createEmptyState(), [{ text: 'x', status: 'pending' }]), [{ text: 'x', status: 'completed' }])
  assert.deepEqual(state.tasks.get('a'), [{ text: 'x', status: 'completed' }])
})

/** WCAG contrast between two #rrggbb colours. */
function contrast(a: string, b: string): number {
  const luminance = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0)
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

test('indicators are vivid and stand out from the background', () => {
  const states = (['idle', 'thinking', 'tool_calling', 'complete', 'error', 'waiting_permission'] as const).map(getStateColor)
  for (const color of [...states, ...Object.values(AGENT_ROLES).map(r => r.color)]) {
    const channels = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16))
    assert.ok(contrast(color, COLORS.void) >= 3, `${color} ${contrast(color, COLORS.void)}`)
    assert.ok(1 - Math.min(...channels) / Math.max(...channels) > 0.65, `${color} is pastel`)
  }
  // Tasks handed over are not taken for a group or a state
  assert.ok(![...states, ...Object.values(AGENT_ROLES).map(r => r.color)].includes(COLORS.dispatch))
  assert.ok(contrast(COLORS.textMuted, COLORS.void) >= 4.5)
})
