// Part of Beecomb Agents (Apache-2.0); see NOTICE.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clockLabel, markerStep } from './time-axis'

test('labels never touch, however long the session', () => {
  for (const span of [1, 45, 600, 1038, 20_000, 400_000]) {
    const step = markerStep(span, 385, 55)
    assert.ok((step / span) * 385 >= 55, `${span}s → ${step}s`)
  }
  assert.equal(markerStep(1038, 385, 55), 300)
})

test('reads as a clock', () => {
  assert.deepEqual([45, 300, 3725].map(clockLabel), ['0:45', '5:00', '1:02:05'])
})
