// Part of Beecomb Agents (Apache-2.0); see NOTICE.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { meterLayout } from './meter-layout'

test('is as wide as the view allows and always fits in it', () => {
  assert.deepEqual(meterLayout(1400, 0, true), { width: 420, place: 'beside', stacked: false })
  assert.equal(meterLayout(1000, 352, true).width, 210)
  assert.deepEqual(meterLayout(640, 0, false), { width: 420, place: 'above', stacked: false })
  assert.deepEqual(meterLayout(360, 0, false), { width: 336, place: 'above', stacked: true })
  for (const [view, left] of [[999, 0], [999, 352], [600, 352], [320, 0]]) {
    assert.ok(meterLayout(view, left, false).width + left + 24 <= view, `${view}`)
  }
})
