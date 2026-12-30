// Part of Beecomb Agents (Apache-2.0); see NOTICE.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applyTaskTool, noteTaskResult, type TaskLists } from '../src/task-list'

const show = (lists: TaskLists) => (lists.get('a') ?? []).map(t => `${t.text}:${t.status}`)

test('follows TodoWrite, and ignores other tools', () => {
  const lists: TaskLists = new Map()
  assert.equal(applyTaskTool(lists, 'a', 'Bash', { command: 'x' }), false)
  applyTaskTool(lists, 'a', 'TodoWrite', { todos: [{ content: 'x', status: 'completed' }, { content: 'y', status: 'in_progress' }] })
  assert.deepEqual(show(lists), ['x:completed', 'y:in_progress'])
})

test('follows TaskCreate and TaskUpdate by the id in the result', () => {
  const lists: TaskLists = new Map()
  applyTaskTool(lists, 'a', 'TaskCreate', { subject: 'x' }, 'c1')
  applyTaskTool(lists, 'a', 'TaskCreate', { subject: 'y' }, 'c2')
  noteTaskResult(lists, 'c1', 'Task #1 created successfully: x')
  noteTaskResult(lists, 'c2', 'Task #2 created successfully: y')
  applyTaskTool(lists, 'a', 'TaskUpdate', { taskId: '1', status: 'completed' })
  applyTaskTool(lists, 'a', 'TaskUpdate', { taskId: '2', status: 'deleted' })
  assert.deepEqual(show(lists), ['x:completed'])
  applyTaskTool(lists, 'a', 'TaskCreate', { subject: 'z' }, 'c3')
  assert.deepEqual(show(lists), ['z:pending'])
})

test("follows the desktop app's plan", () => {
  const lists: TaskLists = new Map()
  const plan = 'mcp__ccd_turn__update_plan'
  applyTaskTool(lists, 'a', plan, { items: ['x', 'y', 'z'].map((content, i) => ({ content, status: i ? 'pending' : 'in_progress' })) })
  applyTaskTool(lists, 'a', plan, { advance: true })
  assert.deepEqual(show(lists), ['x:completed', 'y:in_progress', 'z:pending'])
  applyTaskTool(lists, 'a', plan, { done: [2], start: 3 })
  assert.deepEqual(show(lists), ['x:completed', 'y:completed', 'z:in_progress'])
  applyTaskTool(lists, 'a', 'mcp__ccd_turn__wrap_up', { recap: '' })
  assert.deepEqual(show(lists), ['x:completed', 'y:completed', 'z:completed'])
})
