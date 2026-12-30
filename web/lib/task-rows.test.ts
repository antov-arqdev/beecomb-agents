// Part of Beecomb Agents (Apache-2.0); see NOTICE.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { projectRows } from './task-rows'

test('puts what is under way first and the latest done after everything else', () => {
  const rows = projectRows([
    { id: 'A', text: '', status: 'completed' }, { id: 'B', text: '', status: 'completed' }, { id: 'C', text: '', status: 'blocked' },
    { id: 'D', text: '', status: 'pending' }, { id: 'E', text: '', status: 'in_progress' }, { text: '', status: 'pending' },
  ])
  assert.deepEqual(rows.map(r => r.label), ['E', 'D', '6', 'C', 'B', 'A'])
})
