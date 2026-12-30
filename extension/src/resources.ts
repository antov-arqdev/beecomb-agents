// Part of Beecomb Agents (Apache-2.0); see NOTICE.
/**
 * CPU and memory of the machine and of each agent.
 *
 * Claude Code runs all of a session's agents in one process, so what can be
 * told apart is:
 *   - main agent: that process and everything it launched, except what is below
 *   - its agents: the commands they have running
 *   - local models: the model loaded in Ollama and the process that runs it
 *
 * Only reads (`ps`, `vm_stat`, `ioreg`, the temperature sensors, and Ollama on this machine). Command
 * lines are used here to pair processes with agents and never leave this module.
 */
import { execFile } from 'child_process'
import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'
import type { AgentEvent, AgentResources, ResourceSample, Temperatures } from './protocol'
import { ORCHESTRATOR_NAME } from './constants'
import { parseTemperatures, SENSOR_SCRIPT } from './temperatures'

const SAMPLE_INTERVAL_MS = 2500
/** Temperatures change slowly */
const TEMPERATURE_INTERVAL_MS = 10_000
const COMMAND_TIMEOUT_MS = 2000
const MAX_OUTPUT = 16 * 1024 * 1024
const OLLAMA_PREFIX = 'ollama/'
/** Enough of a command to recognize its process. */
const COMMAND_MATCH_LENGTH = 80

export interface Process { pid: number; ppid: number; cpu: number; rss: number; args: string }
export interface LoadedModel { name: string; bytes: number }

interface Command { sessionId: string; agent: string; text: string; /** As it was written */ command?: string }
interface LocalAgent { sessionId: string; agent: string; model: string }

/** Letters and digits only: shells and `ps` quote the rest in different ways. */
export const plain = (text: string) => text.replace(/[^\p{L}\p{N}]+/gu, '')

export function parseProcesses(output: string): Process[] {
  const processes: Process[] = []
  for (const line of output.split('\n')) {
    const m = /^\s*(\d+)\s+(\d+)\s+([\d.,]+)\s+(\d+)\s+(.*)$/.exec(line)
    if (m) processes.push({ pid: +m[1], ppid: +m[2], cpu: parseFloat(m[3].replace(',', '.')), rss: +m[4] * 1024, args: m[5] })
  }
  return processes
}

/** Memory in use as Activity Monitor counts it: apps, wired and compressed. */
export function parseVmStat(output: string): number | undefined {
  const pageSize = Number(/page size of (\d+)/.exec(output)?.[1])
  const pages = (name: string) => Number(new RegExp(`^${name}:\\s+(\\d+)`, 'm').exec(output)?.[1])
  const used = (pages('Anonymous pages') - pages('Pages purgeable') + pages('Pages wired down') + pages('Pages occupied by compressor')) * pageSize
  return Number.isFinite(used) ? used : undefined
}

const sameModel = (a: string, b: string) => a.replace(/:latest$/, '') === b.replace(/:latest$/, '')

/** Share the processes out among the agents of each session. */
export function attribute(
  processes: Process[], sessionPids: Map<string, number>, commands: Command[],
  locals: LocalAgent[], models: LoadedModel[], cores: number,
): ResourceSample['sessions'] {
  const sessions: ResourceSample['sessions'] = {}
  const add = (sessionId: string, agent: string, cpu: number, memBytes: number, extra?: Partial<AgentResources>) => {
    const agents = (sessions[sessionId] ??= {})
    const known = agents[agent] ?? { cpu: 0, memBytes: 0 }
    agents[agent] = { ...known, ...extra, cpu: known.cpu + cpu / cores, memBytes: known.memBytes + memBytes }
  }

  const byPid = new Map(processes.map(p => [p.pid, p]))
  const children = new Map<number, Process[]>()
  for (const p of processes) children.set(p.ppid, [...(children.get(p.ppid) ?? []), p])

  for (const [sessionId, pid] of sessionPids) {
    const root = byPid.get(pid)
    if (!root) continue
    const pending = commands.filter(c => c.sessionId === sessionId && c.agent !== ORCHESTRATOR_NAME && c.text)
    const visit = (p: Process, owner: string) => {
      if (owner === ORCHESTRATOR_NAME && p !== root && pending.length > 0) {
        const args = plain(p.args)
        const i = pending.findIndex(c => args.includes(c.text))
        if (i >= 0) owner = pending.splice(i, 1)[0].agent
      }
      add(sessionId, owner, p.cpu, p.rss)
      for (const child of children.get(p.pid) ?? []) visit(child, owner)
    }
    visit(root, ORCHESTRATOR_NAME)
  }

  for (const { sessionId, agent, model } of locals) {
    const loaded = models.find(m => sameModel(m.name, model))
    if (!loaded) continue
    const runner = processes.find(p => {
      const name = /\brunner\b.*--model[ =](\S+)/.exec(p.args)?.[1]
      return name !== undefined && sameModel(name, model)
    })
    add(sessionId, agent, runner?.cpu ?? 0, loaded.bytes, { model: true })
  }
  return sessions
}

function run(file: string, args: string[]): Promise<string> {
  return new Promise(resolve => {
    execFile(file, args, { timeout: COMMAND_TIMEOUT_MS, maxBuffer: MAX_OUTPUT }, (error, stdout) => resolve(error ? '' : stdout))
  })
}

/** Claude Code keeps one file per running session, named after its process. */
export function readSessionPids(): Map<string, number> {
  const dir = path.join(os.homedir(), '.claude', 'sessions')
  const pids = new Map<string, number>()
  let files: string[] = []
  try { files = fs.readdirSync(dir) } catch { /* older versions don't have it */ }
  for (const file of files) {
    if (!/^\d+\.json$/.test(file)) continue
    try {
      const { pid, sessionId } = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'))
      if (typeof pid === 'number' && typeof sessionId === 'string') pids.set(sessionId, pid)
    } catch { /* being written */ }
  }
  return pids
}

export async function readLoadedModels(): Promise<LoadedModel[]> {
  const port = /:(\d+)\/?$/.exec(process.env.OLLAMA_HOST ?? '')?.[1] ?? '11434'
  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/ps`, { signal: AbortSignal.timeout(COMMAND_TIMEOUT_MS) })
    const { models } = await response.json() as { models?: Array<{ name?: string; size?: number }> }
    return (models ?? []).flatMap(m => (m.name && m.size ? [{ name: m.name, bytes: m.size }] : []))
  } catch { return [] }
}

export async function listProcesses(): Promise<Process[]> {
  return process.platform === 'win32' ? [] : parseProcesses(await run('/bin/ps', ['-axww', '-o', 'pid=,ppid=,%cpu=,rss=,args=']))
}

/** Percent, where the machine tells */
export async function readGpu(): Promise<number | undefined> {
  if (process.platform !== 'darwin') return undefined
  const use = /"Device Utilization %"=(\d+)/.exec(await run('/usr/sbin/ioreg', ['-r', '-d', '1', '-c', 'IOAccelerator']))?.[1]
  return use === undefined ? undefined : Number(use)
}

export class ResourceMonitor {
  private commands = new Map<string, Command>()
  private locals = new Map<string, LocalAgent>()
  private timer: NodeJS.Timeout | undefined
  private lastCpu = os.cpus()
  private disposed = false
  private heat: { at: number; value?: Temperatures } = { at: -Infinity }

  /** `isWatched` tells whether someone is looking: otherwise nothing is measured. */
  constructor(private readonly send: (sample: ResourceSample) => void, private readonly isWatched: () => boolean) {}

  start(): void {
    const tick = async () => {
      if (this.isWatched()) {
        const sample = await this.sample().catch(() => undefined)
        if (sample && !this.disposed) this.send(sample)
      }
      if (!this.disposed) this.timer = setTimeout(tick, SAMPLE_INTERVAL_MS)
    }
    void tick()
  }

  /** Learn from the event stream which commands and local models each agent runs. */
  observe({ type, payload, sessionId }: AgentEvent): void {
    if (!sessionId) return
    const agent = String(payload.agent ?? payload.name ?? '')
    const id = `${sessionId}\n${agent}`
    if (type === 'tool_call_start' && payload.tool === 'Bash' && typeof payload.toolUseId === 'string') {
      const command = (payload.inputData as { command?: unknown } | undefined)?.command
      // Hooks repeat the call without its command
      if (typeof command === 'string') this.commands.set(payload.toolUseId, { sessionId, agent, text: plain(command).slice(0, COMMAND_MATCH_LENGTH), command })
    } else if (type === 'tool_call_end' && typeof payload.toolUseId === 'string') {
      this.commands.delete(payload.toolUseId)
    } else if (type === 'agent_complete') {
      this.locals.delete(id)
      for (const [key, c] of this.commands) if (c.sessionId === sessionId && c.agent === agent) this.commands.delete(key)
    } else if ((type === 'agent_spawn' || type === 'model_detected') && payload.external
      && typeof payload.model === 'string' && payload.model.startsWith(OLLAMA_PREFIX)) {
      this.locals.set(id, { sessionId, agent, model: payload.model.slice(OLLAMA_PREFIX.length) })
    }
  }

  /** Commands that agents have running now. */
  runningCommands(): Array<{ sessionId: string; agent: string; toolUseId: string; command: string }> {
    return [...this.commands].map(([toolUseId, { sessionId, agent, command }]) => ({ sessionId, agent, toolUseId, command: command ?? '' }))
  }

  async sample(): Promise<ResourceSample> {
    const isMac = process.platform === 'darwin'
    const [processes, vmStat, gpu, models, temperatures] = await Promise.all([
      listProcesses(),
      isMac ? run('/usr/bin/vm_stat', []) : '',
      readGpu(),
      readLoadedModels(),
      isMac ? this.temperatures() : undefined,
    ])
    return {
      machine: {
        cpu: this.machineCpu(),
        memBytes: parseVmStat(vmStat) ?? os.totalmem() - os.freemem(),
        memTotalBytes: os.totalmem(),
        ...(gpu !== undefined ? { gpu } : {}),
        ...(temperatures ? { temperatures } : {}),
      },
      sessions: attribute(processes, readSessionPids(), [...this.commands.values()], [...this.locals.values()], models, os.cpus().length),
    }
  }

  private async temperatures(): Promise<Temperatures | undefined> {
    if (Date.now() - this.heat.at >= TEMPERATURE_INTERVAL_MS) {
      this.heat.at = Date.now()
      this.heat.value = parseTemperatures(await run('/usr/bin/osascript', ['-l', 'JavaScript', '-e', SENSOR_SCRIPT]))
    }
    return this.heat.value
  }

  private machineCpu(): number {
    const now = os.cpus()
    let busy = 0, total = 0
    now.forEach((cpu, i) => {
      const before = this.lastCpu[i]?.times
      if (!before) return
      const spent = Object.entries(cpu.times).map(([k, v]) => [k, v - before[k as keyof typeof before]] as const)
      total += spent.reduce((sum, [, v]) => sum + v, 0)
      busy += spent.reduce((sum, [k, v]) => sum + (k === 'idle' ? 0 : v), 0)
    })
    this.lastCpu = now
    return total > 0 ? (busy / total) * 100 : 0
  }

  dispose(): void {
    this.disposed = true
    if (this.timer) clearTimeout(this.timer)
  }
}
