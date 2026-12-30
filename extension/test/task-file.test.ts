// Part of Beecomb Agents (Apache-2.0); see NOTICE.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { parseTaskFile, TaskFileMonitor } from '../src/task-file'

test('reads the tables that have an id and a status, and only those', () => {
  const tasks = parseTaskFile(`| Columna | Significado |
|---|---|
| \`estado\` | PENDIENTE |

| id | rebanada | RF | estado |
|---|---|---|---|
| F0-1 | \`Login\` (S3 \\| MinIO) **ya** | — | HECHA caa6700 |
| F0-2 | Roles | — | \`EN_CURSO\` |
| F0-3 | Export | — | BLOQUEADA (diferida) |
| F0-4 | Nada | — | CANCELADA |

| id | tarea | estado |
|:--|---|--:|
| T1 | Otra | PENDIENTE |`)
  assert.deepEqual(tasks, [
    { id: 'F0-1', text: 'Login (S3 | MinIO) ya', status: 'completed' },
    { id: 'F0-2', text: 'Roles', status: 'in_progress' },
    { id: 'F0-3', text: 'Export', status: 'blocked' },
    { id: 'T1', text: 'Otra', status: 'pending' },
  ])
})

test('reads checkboxes, but not inside code', () => {
  assert.deepEqual(parseTaskFile('- [x] Uno\n- [ ] Dos\n```\n- [ ] ejemplo\n```'), [
    { text: 'Uno', status: 'completed' }, { text: 'Dos', status: 'pending' },
  ])
})

test('follows the file as it is created and changed', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tareas-'))
  const monitor = new TaskFileMonitor(root, () => {}, () => true)
  assert.equal(monitor.current(), null)
  fs.mkdirSync(path.join(root, 'docs'))
  const file = path.join(root, 'docs', 'TASKS.md')
  fs.writeFileSync(file, '- [ ] Uno')
  assert.equal(monitor.current()?.tasks[0].status, 'pending')
  assert.equal(monitor.current()?.file, path.join('docs', 'TASKS.md'))
  fs.writeFileSync(file, '- [x] Uno, ya')
  assert.equal(monitor.current()?.tasks[0].status, 'completed')
  fs.rmSync(root, { recursive: true })
})
