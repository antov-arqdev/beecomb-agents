// Part of Beecomb Agents (Apache-2.0); see NOTICE.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseTemperatures } from '../src/temperatures'

test('takes the hottest sensor of each part and ignores the ones that are off', () => {
  const output = JSON.stringify({ state: 1, sensors: [
    ['PMU tdie1', 56.9], ['PMU tdie2', 58.4], ['PMU tdev1', -9201], ['PMU tcal', 99], ['NAND CH0 temp', 39], ['gas gauge battery', 37], ['gas gauge battery', 0],
  ] })
  assert.deepEqual(parseTemperatures(output), { state: 'fair', chip: 58.4, ssd: 39, battery: 37 })
})

test('says nothing when there is nothing to say', () => {
  assert.equal(parseTemperatures(''), undefined)
  assert.equal(parseTemperatures('{"state":0,"sensors":[]}'), undefined)
})
