// Part of Beecomb Agents (Apache-2.0); see NOTICE.
/**
 * Relaunch a command or an agent that got stuck, at the user's request.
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
import type { RelaunchResult, RelaunchTarget } from './protocol'
import { listProcesses, readSessionPids, plain, type Process } from './resources'

export const MAX_RELAUNCHES = 3
const CONTROL_DIR = path.join(os.homedir(), '.claude', 'beecomb-agents', 'control')
const FORGET_MS = 24 * 60 * 60 * 1000
const KILL_AFTER_MS = 3000
const NAME_MAX = 200

export interface StuckAgent { agentId: string; agentType?: string }
export interface RunningCommand { sessionId: string; agent: string; toolUseId: string; command: string }

export interface RelaunchSources {
  /** The agent of that name still at work, if any */
  agent(sessionId: string, name: string): StuckAgent | undefined
  commands(): RunningCommand[]
}

interface System {
  processes(): Promise<Process[]>
  sessionPids(): Map<string, number>
  kill(pid: number, signal: NodeJS.Signals): void
}

const realSystem: System = { processes: listProcesses, sessionPids: readSessionPids, kill: (pid, signal) => { process.kill(pid, signal) } }
const isId = (value: unknown): value is string => typeof value === 'string' && /^[\w-]+$/.test(value)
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
const log = createLogger('Relaunch')

export class Relauncher {
  constructor(private readonly sources: RelaunchSources, private readonly dir = CONTROL_DIR, private readonly system = realSystem) {}

  async relaunch(target: RelaunchTarget): Promise<RelaunchResult> {
    const { sessionId, agent, toolUseId } = target
    const fail = (message: string): RelaunchResult => ({ sessionId, agent, toolUseId, ok: false, message })
    if (!isId(sessionId) || typeof agent !== 'string' || (toolUseId !== undefined && !isId(toolUseId))) return fail('Petición no válida.')
    try {
      return { ...target, ...await (toolUseId ? this.command(sessionId, toolUseId) : this.agent(sessionId, agent)) }
    } catch (error) {
      log.error('Relaunch failed:', error)
      return fail('No se pudo relanzar.')
    }
  }

  private async command(sessionId: string, toolUseId: string): Promise<Omit<RelaunchResult, keyof RelaunchTarget>> {
    const running = this.sources.commands().find(c => c.sessionId === sessionId && c.toolUseId === toolUseId)
    if (!running) return { ok: false, message: 'Ese comando ya terminó.' }
    const tree = await this.find(running)
    if (typeof tree === 'string') return { ok: false, message: tree }

    const { attempt, closed } = this.count(sessionId, `command ${running.command}`)
    this.write(path.join('notes', toolUseId), closed
      ? `The user closed this command from Beecomb Agents: it was already relaunched ${MAX_RELAUNCHES} times and got stuck again. Do not run it again. Explain what failed and what you suggest instead. ${SPEAK}`
      : `The user pressed "Relaunch" in Beecomb Agents (attempt ${attempt} of ${MAX_RELAUNCHES}): the command was stuck, so it was closed. Run it again. ${CARE} ${SPEAK}`)
    this.close(tree)
    return { ok: true, attempt, closed, message: closed ? 'Comando cerrado: ya se relanzó 3 veces.' : 'Comando cerrado. Claude lo ejecutará de nuevo (intento {attempt} de 3).' }
  }

  private async agent(sessionId: string, name: string): Promise<Omit<RelaunchResult, keyof RelaunchTarget>> {
    const stuck = this.sources.agent(sessionId, name)
    if (!stuck || !isId(stuck.agentId)) return { ok: false, message: 'Ese agente ya terminó.' }
    if (!this.isListening(sessionId)) {
      return { ok: false, message: 'Esta sesión todavía no puede recibir avisos. Escribe algo en ella, o ábrela de nuevo, y repite.' }
    }
    const trees: Process[][] = []
    for (const running of this.sources.commands().filter(c => c.sessionId === sessionId && c.agent === name)) {
      const tree = await this.find(running)
      if (typeof tree !== 'string') trees.push(tree)
    }

    const { attempt, closed } = this.count(sessionId, `agent ${name}`)
    const who = `${quote(name)} (${stuck.agentType ? `type ${stuck.agentType}, ` : ''}id ${stuck.agentId})`
    this.write(path.join('stopped', stuck.agentId), '')
    this.write(path.join(sessionId, 'message'), closed
      ? `The user closed the agent ${who} from Beecomb Agents: it was already relaunched ${MAX_RELAUNCHES} times and got stuck again. If it is still running, stop it with TaskStop. Do not launch it again. Explain to the user what failed and what you suggest instead. ${SPEAK}`
      : `The user pressed "Relaunch" in Beecomb Agents (attempt ${attempt} of ${MAX_RELAUNCHES}) on the agent ${who}, because it was stuck. It cannot use tools any more; if it is still running, stop it with TaskStop. Check what it left done and launch another one of the same type, with the same description and the same task, to go on from there. ${CARE} ${SPEAK}`)
    for (const tree of trees) this.close(tree)
    return { ok: true, attempt, closed, message: closed ? 'Agente cerrado: ya se relanzó 3 veces.' : 'Agente detenido. Claude lanzará otro (intento {attempt} de 3).' }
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

  /** How many times this was relaunched, with this one. */
  private count(sessionId: string, what: string): { attempt: number; closed: boolean } {
    const file = path.join(this.dir, 'attempts.json')
    const key = createHash('sha256').update(`${sessionId}\n${what}`).digest('hex').slice(0, 24)
    let all: Record<string, { count: number; at: number }> = {}
    try { all = JSON.parse(fs.readFileSync(file, 'utf8')) } catch { /* first one */ }
    all = Object.fromEntries(Object.entries(all).filter(([, { at }]) => Date.now() - at < FORGET_MS))
    this.tidy()
    const attempt = (all[key]?.count ?? 0) + 1
    all[key] = { count: attempt, at: Date.now() }
    this.write('attempts.json', JSON.stringify(all))
    return { attempt, closed: attempt > MAX_RELAUNCHES }
  }

  /** Forget the agents and calls of days ago. */
  private tidy(): void {
    for (const folder of ['stopped', 'notes']) {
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
