// Part of Beecomb Agents (Apache-2.0); see NOTICE.
/**
 * Relaunch a command, an agent or a task that got stuck, at the user's request
 * or by itself (see stuck-monitor.ts).
 *
 * Nothing is run from here: what is stuck gets closed, and the session that
 * launched it is asked to launch it again, so it all stays in that session.
 * After MAX_RELAUNCHES it is closed for good. See hook-control.js for the way
 * the session gets the message.
 */
import { createHash } from 'crypto'
import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'
import { createLogger } from './logger'
import type { ProjectTask, RelaunchRecord, RelaunchResult, RelaunchTarget } from './protocol'
import { listProcesses, readSessionPids, plain, type Process } from './resources'

export const MAX_RELAUNCHES = 3
export const CONTROL_DIR = path.join(os.homedir(), '.claude', 'beecomb-agents', 'control')
const FORGET_MS = 24 * 60 * 60 * 1000
const KILL_AFTER_MS = 3000
const NAME_MAX = 200

export interface StuckAgent { agentId: string; agentType?: string }
export interface RunningCommand { sessionId: string; agent: string; toolUseId: string; command: string }

export interface RelaunchSources {
  /** The agent of that name still at work, if any */
  agent(sessionId: string, name: string): StuckAgent | undefined
  commands(): RunningCommand[]
  /** The project's task with that id, and the file it is in */
  task?(id: string): { task: ProjectTask; file: string } | undefined
}

/** Set when nobody pressed the button: how long it had been without activity */
export interface Automatic { minutes: number }
type Outcome = Omit<RelaunchResult, keyof RelaunchTarget>

export interface System {
  processes(): Promise<Process[]>
  sessionPids(): Map<string, number>
  kill(pid: number, signal: NodeJS.Signals): void
}

export const realSystem: System = { processes: listProcesses, sessionPids: readSessionPids, kill: (pid, signal) => { process.kill(pid, signal) } }
const isId = (value: unknown): value is string => typeof value === 'string' && /^[\w-]+$/.test(value)
const keyOf = (sessionId: string, kind: string, name: string) => createHash('sha256').update(`${sessionId}\n${kind} ${name}`).digest('hex').slice(0, 24)
const quote = (text: string) => `"${text.replace(/\s+/g, ' ').slice(0, NAME_MAX)}"`

/** Processes of a command that this session runs. Claude Code runs it as
 *  `<shell> -c "… eval '<command>' < /dev/null && pwd …"`; anything less exact
 *  could be another command, and it is better to close nothing. */
export function commandProcesses(processes: Process[], sessionPid: number, command: string): Process[] | 'none' | 'several' {
  const children = new Map<number, Process[]>()
  for (const p of processes) children.set(p.ppid, [...(children.get(p.ppid) ?? []), p])
  if (!plain(command)) return 'none'
  const text = `eval${plain(command)}`
  const isIt = ({ args }: Process) => {
    const line = plain(args)
    const at = line.indexOf(text)
    return at >= 0 && /^(devnull|pwd|$)/.test(line.slice(at + text.length))
  }
  const found: Process[] = []
  const visit = (pid: number) => {
    for (const child of children.get(pid) ?? []) {
      if (isIt(child)) found.push(child)
      else visit(child.pid)
    }
  }
  visit(sessionPid)
  if (found.length !== 1) return found.length === 0 ? 'none' : 'several'
  const tree = [found[0]]
  for (const p of tree) tree.push(...(children.get(p.pid) ?? []))
  return tree
}

const CARE = 'If something may have been left half done and is not safe to repeat (git push, deploy, migration, deletion, sending), do not repeat it: ask the user first.'
const SPEAK = 'Talk to the user in the language of this conversation.'
const DEAF = 'Esta sesión todavía no puede recibir avisos. Escribe algo en ella, o ábrela de nuevo, y repite.'
const log = createLogger('Relaunch')

export class Relauncher {
  constructor(private readonly sources: RelaunchSources, private readonly dir = CONTROL_DIR, private readonly system = realSystem) {}

  async relaunch(target: RelaunchTarget, auto?: Automatic): Promise<RelaunchResult> {
    const { sessionId, agent, toolUseId, taskId } = target
    const fail = (message: string): RelaunchResult => ({ sessionId, agent, toolUseId, taskId, ok: false, message })
    if (!isId(sessionId) || typeof agent !== 'string' || (toolUseId !== undefined && !isId(toolUseId))
      || (taskId !== undefined && typeof taskId !== 'string')) return fail('Petición no válida.')
    try {
      const outcome = taskId !== undefined ? this.task(sessionId, taskId)
        : toolUseId ? this.command(sessionId, toolUseId, auto) : this.agent(sessionId, agent, auto)
      return { ...target, ...await outcome }
    } catch (error) {
      log.error('Relaunch failed:', error)
      return fail('No se pudo relanzar.')
    }
  }

  private async command(sessionId: string, toolUseId: string, auto?: Automatic): Promise<Outcome> {
    const running = this.sources.commands().find(c => c.sessionId === sessionId && c.toolUseId === toolUseId)
    if (!running) return { ok: false, message: 'Ese comando ya terminó.' }
    const tree = await this.find(running)
    if (typeof tree === 'string') return { ok: false, message: tree }

    const { attempt, closed } = this.count(sessionId, 'command', running.command, auto)
    this.write(path.join('claims', toolUseId), '')
    this.write(path.join('notes', toolUseId), closed
      ? `${auto ? 'Beecomb Agents closed this command' : 'The user closed this command from Beecomb Agents'}: it was already relaunched ${MAX_RELAUNCHES} times and got stuck again. Do not run it again. Explain what failed and what you suggest instead. ${SPEAK}`
      : `${this.who(attempt, auto)}: the command was stuck, so it was closed. Run it again. ${CARE} ${SPEAK}`)
    this.close(tree)
    return { ok: true, attempt, closed, message: closed ? 'Comando cerrado: ya se relanzó 3 veces.' : 'Comando cerrado. Claude lo ejecutará de nuevo (intento {attempt} de 3).' }
  }

  private async agent(sessionId: string, name: string, auto?: Automatic): Promise<Outcome> {
    const stuck = this.sources.agent(sessionId, name)
    if (!stuck || !isId(stuck.agentId)) return { ok: false, message: 'Ese agente ya terminó.' }
    if (!this.isListening(sessionId)) return { ok: false, message: DEAF }
    const trees: Process[][] = []
    for (const running of this.sources.commands().filter(c => c.sessionId === sessionId && c.agent === name)) {
      const tree = await this.find(running)
      if (typeof tree !== 'string') trees.push(tree)
    }

    const { attempt, closed } = this.count(sessionId, 'agent', name, auto)
    const who = `${quote(name)} (${stuck.agentType ? `type ${stuck.agentType}, ` : ''}id ${stuck.agentId})`
    this.write(path.join('stopped', stuck.agentId), '')
    this.write(path.join(sessionId, 'message'), closed
      ? `${auto ? `Beecomb Agents closed the agent ${who}` : `The user closed the agent ${who} from Beecomb Agents`}: it was already relaunched ${MAX_RELAUNCHES} times and got stuck again. If it is still running, stop it with TaskStop. Do not launch it again. Explain to the user what failed and what you suggest instead. ${SPEAK}`
      : `${this.who(attempt, auto)}, on the agent ${who}, because it was stuck. It cannot use tools any more; if it is still running, stop it with TaskStop. Check what it left done and launch another one of the same type, with the same description and the same task, to go on from there. ${CARE} ${SPEAK}`)
    for (const tree of trees) this.close(tree)
    return { ok: true, attempt, closed, message: closed ? 'Agente cerrado: ya se relanzó 3 veces.' : 'Agente detenido. Claude lanzará otro (intento {attempt} de 3).' }
  }

  /** A task that nobody has: there is nothing to close, only to go on. */
  private task(sessionId: string, id: string): Outcome {
    const found = this.sources.task?.(id)
    if (!found || found.task.status === 'completed') return { ok: false, message: 'Esa tarea ya no está pendiente en el archivo de tareas.' }
    if (!this.isListening(sessionId)) return { ok: false, message: DEAF }
    const { attempt, closed } = this.count(sessionId, 'task', id)
    const what = `the task ${quote(`${id}: ${found.task.text}`)} of ${found.file}`
    this.write(path.join(sessionId, 'message'), closed
      ? `The user asked again from Beecomb Agents for ${what}, but it was already relaunched ${MAX_RELAUNCHES} times. Do not launch anything for it. Explain to the user what keeps it from being finished and what you suggest. ${SPEAK}`
      : `${this.who(attempt)}, on ${what}. No agent is working on it now. Check what was left done and what blocks it, and have the agent that this project uses for it go on from there. ${CARE} ${SPEAK}`)
    return { ok: true, attempt, closed, message: closed ? 'Tarea cerrada: ya se relanzó 3 veces.' : 'Claude retomará la tarea (intento {attempt} de 3).' }
  }

  private who(attempt: number, auto?: Automatic): string {
    const times = `(attempt ${attempt} of ${MAX_RELAUNCHES})`
    return auto
      ? `Beecomb Agents relaunches by itself what has no activity for ${auto.minutes} minutes, as the user set it up ${times}`
      : `The user pressed "Relaunch" in Beecomb Agents ${times}`
  }

  private async find(running: RunningCommand): Promise<Process[] | string> {
    const pid = this.system.sessionPids().get(running.sessionId)
    if (!pid) return 'No encontré el proceso de esta sesión.'
    const tree = commandProcesses(await this.system.processes(), pid, running.command)
    if (tree === 'none') return 'No encontré el proceso de ese comando.'
    if (tree === 'several') return 'Hay varios comandos iguales en marcha y no puedo distinguir cuál cerrar.'
    return tree
  }

  private close(tree: Process[]): void {
    const signal = (p: Process, name: NodeJS.Signals) => { try { this.system.kill(p.pid, name) } catch { /* already gone */ } }
    for (const p of tree) signal(p, 'SIGTERM')
    setTimeout(async () => {
      const now = await this.system.processes()
      for (const p of tree) if (now.some(q => q.pid === p.pid && q.args === p.args)) signal(p, 'SIGKILL')
    }, KILL_AFTER_MS).unref()
  }

  private isListening(sessionId: string): boolean {
    try {
      process.kill(Number(fs.readFileSync(path.join(this.dir, sessionId, 'listener'), 'utf8')) || NaN, 0)
      return true
    } catch { return false }
  }

  /** Whether that agent was already told to end. */
  isStopped(agentId: string): boolean {
    return fs.existsSync(path.join(this.dir, 'stopped', agentId))
  }

  /** Whether that command ended because it was closed from here. */
  wasClosed(toolUseId: string): boolean {
    return fs.existsSync(path.join(this.dir, 'claims', toolUseId))
  }

  /** Several panels may watch the same session: only the first one acts. */
  claim(id: string): boolean {
    if (!isId(id)) return false
    const file = path.join(this.dir, 'claims', id)
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
      fs.writeFileSync(file, '', { flag: 'wx', mode: 0o600 })
      return true
    } catch { return false }
  }

  release(id: string): void {
    try { fs.unlinkSync(path.join(this.dir, 'claims', id)) } catch { /* not claimed */ }
  }

  /** What was relaunched lately, the latest first. */
  records(): RelaunchRecord[] {
    return Object.values(this.readRecords()).sort((a, b) => b.at - a.at)
  }

  /** It ended well after being relaunched: next time it starts from zero. */
  recovered(sessionId: string, kind: RelaunchRecord['kind'], name: string): void {
    const all = this.readRecords()
    const record = all[keyOf(sessionId, kind, name)]
    if (record?.state !== 'relaunched') return
    record.state = 'recovered'
    this.write('attempts.json', JSON.stringify(all))
  }

  private readRecords(): Record<string, RelaunchRecord> {
    let all: Record<string, RelaunchRecord> = {}
    try { all = JSON.parse(fs.readFileSync(path.join(this.dir, 'attempts.json'), 'utf8')) } catch { /* first one */ }
    return Object.fromEntries(Object.entries(all).filter(([, r]) => r.state && Date.now() - r.at < FORGET_MS))
  }

  /** How many times this was relaunched, with this one. */
  private count(sessionId: string, kind: RelaunchRecord['kind'], name: string, auto?: Automatic): { attempt: number; closed: boolean } {
    const all = this.readRecords()
    const key = keyOf(sessionId, kind, name)
    this.tidy()
    const attempt = (all[key] && all[key].state !== 'recovered' ? all[key].count : 0) + 1
    const closed = attempt > MAX_RELAUNCHES
    all[key] = { sessionId, kind, name, count: attempt, at: Date.now(), state: closed ? 'closed' : 'relaunched', ...(auto ? { auto: true } : {}) }
    this.write('attempts.json', JSON.stringify(all))
    return { attempt, closed }
  }

  /** Forget the agents and calls of days ago. */
  private tidy(): void {
    for (const folder of ['stopped', 'notes', 'claims']) {
      const dir = path.join(this.dir, folder)
      let names: string[] = []
      try { names = fs.readdirSync(dir) } catch { /* nothing yet */ }
      for (const name of names) {
        const file = path.join(dir, name)
        try { if (Date.now() - fs.statSync(file).mtimeMs > FORGET_MS) fs.unlinkSync(file) } catch { /* already gone */ }
      }
    }
  }

  private write(name: string, text: string): void {
    const file = path.join(this.dir, name)
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
    fs.writeFileSync(`${file}.tmp`, text, { mode: 0o600 })
    fs.renameSync(`${file}.tmp`, file)
  }
}
