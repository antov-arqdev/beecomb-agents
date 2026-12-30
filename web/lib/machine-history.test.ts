// Part of Beecomb Agents (Apache-2.0); see NOTICE.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addReading, HISTORY_MS, trendPoints, type MachineReading } from './machine-history'

const machine = (gpu?: number) => ({ cpu: 0, memBytes: 0, memTotalBytes: 1, gpu })

test('drops what is older than the window', () => {
  let history: MachineReading[] = []
  for (const time of [0, HISTORY_MS / 2, HISTORY_MS + 1]) history = addReading(history, machine(1), time)
  assert.deepEqual(history.map(r => r.time), [HISTORY_MS / 2, HISTORY_MS + 1])
})

test('ends at the right edge with the current value', () => {
  const history = [{ time: 0, machine: machine(0) }, { time: 1, machine: machine() }, { time: HISTORY_MS / 2, machine: machine(75) }]
  assert.deepEqual(trendPoints(history, m => m.gpu, 100, 20).map(p => [p.x, p.y]), [[0, 20], [100, 5]])
  // With little to show, a minute is the least it covers
  assert.equal(trendPoints([{ time: 0, machine: machine(0) }, { time: 30_000, machine: machine(0) }], m => m.gpu, 100, 20)[0].x, 50)
})
