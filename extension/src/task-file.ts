// Part of Beecomb Agents (Apache-2.0); see NOTICE.
/**
 * The project's own task list, read from its Markdown file (docs/TASKS.md or
 * similar): tables with an id and a status column, or lists of checkboxes.
 */
import * as fs from 'fs'
import * as path from 'path'
import type { ProjectTask, ProjectTasks } from './protocol'

const POLL_INTERVAL_MS = 2500
const FILE_NAME = /^(tasks?|tareas?)\.md$/i
const FOLDERS = ['docs', '.']
const MAX_FILE_BYTES = 2 * 1024 * 1024
const TEXT_MAX = 300

const STATUS_COLUMN = /^(estado|status)$/i
const ID_COLUMN = /^(id|#|c[oó]digo)$/i
const TEXT_COLUMN = /^(tarea|task|rebanada|t[ií]tulo|title|descripci[oó]n|description|nombre|name)$/i
const CHECKBOX = /^\s*[-*+]\s+\[([ xX~/-])\]\s+(.+)$/

const plain = (cell: string) => cell
  .replace(/\\\|/g, '|').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\*\*|~~|`/g, '').trim()

const cellsOf = (line: string) => line.trim().replace(/^\||(?<!\\)\|$/g, '').split(/(?<!\\)\|/).map(plain)

/** Undefined for tasks that will not be done. */
function toStatus(text: string): ProjectTask['status'] | undefined {
  const word = text.toLowerCase().replace(/^[^\p{L}✅✔]+/u, '')
  if (/^(cancel|descart)/.test(word)) return undefined
  if (/^(hech|done|complet|termin|finaliz|list[ao]|✅|✔)/.test(word)) return 'completed'
  if (/^(en[ _-]?(curso|progreso|revisi)|in[ _-]?(progress|review)|doing|wip)/.test(word)) return 'in_progress'
  if (/^(bloq|block)/.test(word)) return 'blocked'
  return 'pending'
}

export function parseTaskFile(markdown: string): ProjectTask[] {
  const tasks: ProjectTask[] = []
  let columns: { id: number; text: number; status: number } | undefined
  let isFenced = false
  const add = (id: string | undefined, text: string, status: ProjectTask['status'] | undefined) => {
    if (status && text) tasks.push({ ...(id ? { id } : {}), text: text.slice(0, TEXT_MAX), status })
  }
  for (const line of markdown.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) isFenced = !isFenced
    if (isFenced) continue
    if (!line.trim().startsWith('|')) {
      columns = undefined
      const box = CHECKBOX.exec(line)
      if (box) add(undefined, plain(box[2]), /x/i.test(box[1]) ? 'completed' : box[1] === ' ' ? 'pending' : box[1] === '-' ? undefined : 'in_progress')
      continue
    }
    const cells = cellsOf(line)
    if (!columns) {
      const status = cells.findIndex(c => STATUS_COLUMN.test(c))
      const id = cells.findIndex(c => ID_COLUMN.test(c))
      if (status < 0 || id < 0) continue
      const text = cells.findIndex(c => TEXT_COLUMN.test(c))
      columns = { id, status, text: text >= 0 ? text : id + 1 }
    } else if (!cells.every(c => /^:?-*:?$/.test(c))) {
      add(cells[columns.id], cells[columns.text] ?? '', toStatus(cells[columns.status] ?? ''))
    }
  }
  return tasks
}

export function findTaskFile(root: string): string | undefined {
  for (const folder of FOLDERS) {
    const dir = path.join(root, folder)
    try {
      const name = fs.readdirSync(dir).sort().find(n => FILE_NAME.test(n))
      if (name) return path.join(dir, name)
    } catch { /* no such folder */ }
  }
  return undefined
}

/** Keeps whoever is looking up to date with the project's task file. */
export class TaskFileMonitor {
  private timer: NodeJS.Timeout | undefined
  private read: { file: string; mtimeMs: number; size: number; tasks: ProjectTasks } | undefined

  constructor(
    private readonly root: string,
    private readonly send: (tasks: ProjectTasks | null) => void,
    private readonly isWatched: () => boolean,
  ) {}

  /** Sent every time, not only on change: a view may have just been opened. */
  start(): void {
    const tick = () => { if (this.isWatched()) this.send(this.current()) }
    tick()
    this.timer = setInterval(tick, POLL_INTERVAL_MS)
  }

  current(): ProjectTasks | null {
    const file = findTaskFile(this.root)
    if (!file) return null
    try {
      const { mtimeMs, size } = fs.statSync(file)
      if (size > MAX_FILE_BYTES) return null
      if (this.read?.file !== file || this.read.mtimeMs !== mtimeMs || this.read.size !== size) {
        const tasks = parseTaskFile(fs.readFileSync(file, 'utf8'))
        this.read = { file, mtimeMs, size, tasks: { file: path.relative(this.root, file), tasks } }
      }
      return this.read.tasks.tasks.length > 0 ? this.read.tasks : null
    } catch { return null }
  }

  /** The task with that id, with the file it is in. */
  find(id: string): { task: ProjectTask; file: string } | undefined {
    const known = this.current()
    const task = known?.tasks.find(t => t.id === id)
    return known && task ? { task, file: known.file } : undefined
  }

  dispose(): void { clearInterval(this.timer) }
}
