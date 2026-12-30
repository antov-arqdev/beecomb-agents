// Part of Beecomb Agents (Apache-2.0); see NOTICE.
/**
 * Finds the commands and agents that got stuck and, if the user wants, has them
 * relaunched (see relaunch.ts).
 *
 * Stuck means without activity for some minutes:
 *   - a command: its processes use no CPU
 *   - a run of a local model: no news from it, and the model is not working
 *   - an agent of Claude: it neither wrote anything nor has a tool running
 *
 * Waiting for a permission or for a model to load does not count. What an agent
 * waits for (another agent, a command) is judged on its own.
 */
import * as fs from 'fs'
import * as path from 'path'
import { ORCHESTRATOR_NAME } from './constants'
import { isDelicateCommand, isDelicateTool, LOCAL_RUN } from './delicate'
import { createLogger } from './logger'
import type { AgentEvent, WatchItem, WatchSettings, WatchState } from './protocol'
import { commandProcesses, CONTROL_DIR, realSystem, type Relauncher, type RelaunchSources } from './relaunch'
import { plain, readGpu, readLoadedModels, type LoadedModel, type Process } from './resources'

export const WATCH_MINUTES = [2, 5, 10]
// Closing processes is for the user to turn on
const DEFAULTS: WatchSettings = { auto: false, minutes: 5 }
const TICK_MS = 5000
/** Percent of one core. Less than this is only the process waiting */
const BUSY_CPU = 1
/** Percent of the GPU from which a model may be working */
const BUSY_GPU = 30
/** An event this recent happened while this was watching */
const LIVE_MS = 30_000
/** Thinking for long looks the same as being stuck: leave an agent this much longer */
const AGENT_PATIENCE = 2
/** A session that keeps getting stuck needs the user, whatever each count says */
const MAX_AUTO_PER_HOUR = 6
const HOUR_MS = 60 * 60 * 1000
const RETRY_MS = 60_000
const MODEL_WAIT = 'Esperando al modelo'
const log = createLogger('StuckMonitor')

interface Call { tool: string; command?: string }
interface Watched {
  sessionId: string
  agent: string
  lastAt: number
  /** It was seen doing something, not only found when this was opened */
  live: boolean
  delicate: boolean
}
interface WatchedCommand extends Watched { toolUseId: string; command: string }
interface WatchedAgent extends Watched {
  agentId?: string
  /** For a local model: the command that launched it */
  launchedBy?: string
  external: boolean
  model?: string
  isWaiting: boolean
  calls: Map<string, Call>
}

export interface Probe {
  now(): number
  processes(): Promise<Process[]>
  sessionPids(): Map<string, number>
  gpu(): Promise<number | undefined>
  models(): Promise<LoadedModel[]>
}
const realProbe: Probe = { now: Date.now, processes: realSystem.processes, sessionPids: realSystem.sessionPids, gpu: readGpu, models: readLoadedModels }

function treeCpu(processes: Process[], roots: Process[]): number {
  const seen = new Set(roots.map(p => p.pid))
  // `ps` lists by pid, and a child may come before its parent
  for (let size = -1; size !== seen.size;) {
    size = seen.size
    for (const p of processes) if (seen.has(p.ppid)) seen.add(p.pid)
  }
  return processes.reduce((sum, p) => sum + (seen.has(p.pid) ? p.cpu : 0), 0)
}

export class StuckMonitor {
  private commands = new Map<string, WatchedCommand>()
  private agents = new Map<string, WatchedAgent>()
  private asks = new Map<string, { why: NonNullable<WatchItem['asks']>; at: number }>()
  private autoAt: Array<{ sessionId: string; at: number }> = []
  private timer: NodeJS.Timeout | undefined
  private disposed = false

  constructor(
    private readonly sources: RelaunchSources,
    private readonly relauncher: Relauncher,
    private readonly send: (state: WatchState) => void,
    private readonly dir = CONTROL_DIR,
    private readonly probe = realProbe,
  ) {}

  start(): void {
    const next = async () => {
      await this.tick().catch(error => log.error('Watch failed:', error))
      if (!this.disposed) this.timer = setTimeout(next, TICK_MS)
    }
    void next()
  }

  dispose(): void {
    this.disposed = true
    clearTimeout(this.timer)
  }

  /** Kept in a file: every panel follows the same choice. */
  settings(): WatchSettings {
    try {
      const { auto, minutes } = JSON.parse(fs.readFileSync(path.join(this.dir, 'watch.json'), 'utf8')) as Partial<WatchSettings>
      return {
        auto: typeof auto === 'boolean' ? auto : DEFAULTS.auto,
        minutes: typeof minutes === 'number' && minutes > 0 ? minutes : DEFAULTS.minutes,
      }
    } catch { return DEFAULTS }
  }

  configure({ auto, minutes }: Partial<WatchSettings>): WatchSettings | undefined {
    if (typeof auto !== 'boolean' || !WATCH_MINUTES.includes(minutes as number)) return undefined
    fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 })
    fs.writeFileSync(path.join(this.dir, 'watch.json'), JSON.stringify({ auto, minutes }), { mode: 0o600 })
    this.send(this.state())
    return { auto, minutes: minutes as number }
  }

  observe({ type, payload, sessionId, at }: AgentEvent): void {
    if (!sessionId || payload.runtime === 'codex') return
    const name = String(payload.agent ?? payload.name ?? '')
    if (!name) return
    const now = this.probe.now()
    const live = type !== 'agent_spawn' && now - (at ?? now) < LIVE_MS
    const id = `${sessionId}\n${name}`
    const toolUseId = typeof payload.toolUseId === 'string' ? payload.toolUseId : undefined

    if (type === 'agent_complete') {
      for (const [key, c] of this.commands) if (c.sessionId === sessionId && c.agent === name) this.commands.delete(key)
      const ended = this.agents.get(id)
      this.agents.delete(id)
      if (ended && !ended.external && !(ended.agentId && this.relauncher.isStopped(ended.agentId))) this.relauncher.recovered(sessionId, 'agent', name)
      return
    }

    const external = payload.external === true
    let agent = this.agents.get(id)
    // The main agent is not judged: without activity, it is waiting for the user
    if (!agent && (name !== ORCHESTRATOR_NAME) && type !== 'context_update' && type !== 'model_detected') {
      agent = { sessionId, agent: name, lastAt: now, live: false, delicate: false, external, isWaiting: false, calls: new Map() }
      this.agents.set(id, agent)
    }
    if (agent) {
      // Opening the panel again repeats the old events
      agent.lastAt = Math.max(agent.lastAt, Math.min(at ?? now, now))
      agent.live ||= live
      agent.isWaiting = type === 'permission_requested'
      if (typeof payload.parentToolUseId === 'string') agent.launchedBy = payload.parentToolUseId
      if (typeof payload.model === 'string') agent.model = payload.model
    }

    if (!toolUseId) return
    if (type === 'tool_call_start') {
      const tool = String(payload.tool)
      const command = (payload.inputData as { command?: unknown } | undefined)?.command
      const text = typeof command === 'string' ? command : undefined
      agent?.calls.set(toolUseId, { tool, command: text })
      const delicate = tool === 'Bash' ? text !== undefined && isDelicateCommand(text) : isDelicateTool(tool)
      if (agent && delicate) agent.delicate = true
      if (tool === 'Bash' && text && !external && !this.commands.has(toolUseId)) this.commands.set(toolUseId, { sessionId, agent: name, toolUseId, command: text, lastAt: now, live, delicate })
    } else if (type === 'tool_call_end') {
      agent?.calls.delete(toolUseId)
      const ended = this.commands.get(toolUseId)
      this.commands.delete(toolUseId)
      // The result of a closed command does not always say that it failed
      if (ended && !this.relauncher.wasClosed(toolUseId)) this.relauncher.recovered(sessionId, 'command', ended.command)
    }
  }

  async tick(): Promise<void> {
    const pids = this.probe.sessionPids()
    const now = this.probe.now()
    if (this.commands.size > 0) await this.lookAtCommands(pids, now)
    const running = new Set(this.sources.commands().map(c => c.toolUseId))
    for (const id of [...this.commands.keys()]) if (!running.has(id)) this.commands.delete(id)
    for (const agent of this.agents.values()) {
      // What it waits for is judged on its own, or may need a permission
      if (!pids.has(agent.sessionId) || (!agent.external && agent.calls.size > 0)) agent.lastAt = now
      if (!agent.external) agent.agentId = this.sources.agent(agent.sessionId, agent.agent)?.agentId ?? agent.agentId
    }
    const settings = this.settings()
    if (settings.auto) await this.relaunchStuck(settings)
    if (!this.disposed) this.send(this.state())
  }

  state(): WatchState {
    const settings = this.settings()
    const records = this.relauncher.records()
    const limit = settings.minutes * 60_000
    const now = this.probe.now()
    const items: WatchItem[] = []
    const add = (kind: 'agent' | 'command', id: string, name: string, watched: Watched, more: Partial<WatchItem>) => {
      const isStuck = now - watched.lastAt >= limit
      const record = records.find(r => r.sessionId === watched.sessionId && r.kind === kind && r.name === name && r.state !== 'recovered')
      if (!isStuck && !record && !more.closing) return
      const asks = !isStuck || !settings.auto || more.closing ? undefined
        : watched.delicate ? 'delicate' : !watched.live ? 'unseen' : this.asks.get(id)?.why
      items.push({
        sessionId: watched.sessionId, agent: watched.agent, attempt: record?.count ?? 0, ...more,
        ...(isStuck ? { since: watched.lastAt } : {}), ...(asks ? { asks } : {}),
      })
    }
    for (const c of this.commands.values()) add('command', c.toolUseId, c.command, c, { toolUseId: c.toolUseId, command: c.command })
    for (const a of this.agents.values()) {
      if (a.external) continue
      const closing = a.agentId !== undefined && this.relauncher.isStopped(a.agentId)
      add('agent', a.agentId ?? '', a.agent, a, closing ? { closing } : {})
    }
    return { settings, items, records }
  }

  private async lookAtCommands(pids: Map<string, number>, now: number): Promise<void> {
    const commands = [...this.commands.values()]
    const isLocal = (c: WatchedCommand) => LOCAL_RUN.test(c.command)
    const hasLocal = commands.some(isLocal)
    const [processes, gpu, models] = await Promise.all([
      this.probe.processes(), hasLocal ? this.probe.gpu() : undefined, hasLocal ? this.probe.models() : [],
    ])
    for (const c of commands) {
      const pid = pids.get(c.sessionId)
      const tree = pid === undefined ? 'none' : commandProcesses(processes, pid, c.command)
      // Without a process of its own it has not started: it needs a permission
      if (typeof tree === 'string') { c.lastAt = now; continue }
      const local = [...this.agents.values()].filter(a => a.external && a.sessionId === c.sessionId && a.launchedBy === c.toolUseId)
      if (local.some(a => a.delicate)) c.delicate = true
      const isBusy = isLocal(c)
        ? (gpu ?? 0) >= BUSY_GPU || local.some(a => a.isWaiting || this.isLoading(a, models) || this.runsCommand(a, processes))
          || (local.length === 0 && treeCpu(processes, tree) >= BUSY_CPU)
        : treeCpu(processes, tree) >= BUSY_CPU
      c.lastAt = isBusy ? now : Math.max(c.lastAt, ...local.map(a => a.lastAt))
    }
  }

  private isLoading(agent: WatchedAgent, models: LoadedModel[]): boolean {
    if (!agent.model?.startsWith('ollama/') || ![...agent.calls.values()].some(c => c.tool === MODEL_WAIT)) return false
    const name = agent.model.slice('ollama/'.length).replace(/:latest$/, '')
    return !models.some(m => m.name.replace(/:latest$/, '') === name)
  }

  /** The commands of a local model run under OpenCode's own service. */
  private runsCommand(agent: WatchedAgent, processes: Process[]): boolean {
    return [...agent.calls.values()].some(({ command }) => {
      const text = plain(command ?? '')
      return text !== '' && treeCpu(processes, processes.filter(p => plain(p.args).includes(text))) >= BUSY_CPU
    })
  }

  private async relaunchStuck(settings: WatchSettings): Promise<void> {
    const now = this.probe.now()
    for (const item of this.state().items) {
      const id = item.toolUseId ?? this.agents.get(`${item.sessionId}\n${item.agent}`)?.agentId
      if (item.since === undefined || item.closing || !id) continue
      if (item.asks === 'delicate' || item.asks === 'unseen') continue
      if (!item.toolUseId && now - item.since < settings.minutes * AGENT_PATIENCE * 60_000) continue
      if (now - (this.asks.get(id)?.at ?? -Infinity) < RETRY_MS) continue
      this.autoAt = this.autoAt.filter(a => now - a.at < HOUR_MS)
      if (this.autoAt.filter(a => a.sessionId === item.sessionId).length >= MAX_AUTO_PER_HOUR) {
        this.asks.set(id, { why: 'many', at: now })
        continue
      }
      if (!this.relauncher.claim(id)) continue
      const { ok, message } = await this.relauncher.relaunch(
        { sessionId: item.sessionId, agent: item.agent, toolUseId: item.toolUseId }, { minutes: Math.floor((now - item.since) / 60_000) },
      )
      log.info(`Relaunched by itself: ${ok ? 'done' : message}`)
      if (ok) this.autoAt.push({ sessionId: item.sessionId, at: now })
      else {
        this.relauncher.release(id)
        this.asks.set(id, { why: 'failed', at: now })
      }
    }
  }
}
