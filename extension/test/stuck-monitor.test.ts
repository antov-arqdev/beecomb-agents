// Part of Beecomb Agents (Apache-2.0); see NOTICE.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { isDelicateCommand, isDelicateTool } from '../src/delicate'
import type { AgentEvent, WatchState } from '../src/protocol'
import { Relauncher, type RelaunchSources, type RunningCommand } from '../src/relaunch'
import type { LoadedModel, Process } from '../src/resources'
import { StuckMonitor } from '../src/stuck-monitor'
import { isInterruption } from '../src/subagent-watcher'

const MIN = 60_000
const proc = (pid: number, ppid: number, args: string, cpu = 0): Process => ({ pid, ppid, args, cpu, rss: 0 })

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'beecomb-watch-'))
  const world = { now: 1_000_000, gpu: 0, models: [] as LoadedModel[], processes: [proc(10, 1, 'claude')], running: [] as RunningCommand[], killed: [] as number[], agents: { qa: 'a1' } as Record<string, string> }
  const sources: RelaunchSources = {
    agent: (_, name) => (world.agents[name] ? { agentId: world.agents[name] } : undefined),
    commands: () => world.running,
  }
  const sessionPids = () => new Map([['s1', 10]])
  const processes = async () => world.processes
  const relauncher = new Relauncher(sources, dir, { processes, sessionPids, kill: pid => { world.killed.push(pid) } })
  let state: WatchState | undefined
  const make = () => new StuckMonitor(sources, relauncher, s => { state = s }, dir, {
    now: () => world.now, processes, sessionPids, gpu: async () => world.gpu, models: async () => world.models,
  })
  const monitor = make()
  const see = (type: AgentEvent['type'], payload: Record<string, unknown>, at = world.now) => monitor.observe({ time: 0, type, payload, sessionId: 's1', at })
  const run = (command: string, { agent = 'orchestrator', id = 't1', cpu = 0, at = world.now } = {}) => {
    world.running.push({ sessionId: 's1', agent, toolUseId: id, command })
    world.processes.push(proc(100 + world.processes.length, 10, `/bin/zsh -c eval '${command}' < /dev/null && pwd`, cpu))
    see('tool_call_start', { agent, tool: 'Bash', toolUseId: id, inputData: { command } }, at)
  }
  const after = async (minutes: number) => { world.now += minutes * MIN; await monitor.tick(); return state!.items }
  fs.mkdirSync(path.join(dir, 's1'), { recursive: true })
  fs.writeFileSync(path.join(dir, 's1', 'listener'), String(process.pid))
  return { dir, world, monitor, make, see, run, after, relauncher, state: () => state! }
}
const manual = (s: ReturnType<typeof setup>) => { s.monitor.configure({ auto: false, minutes: 5 }); return s }
const automatic = (s: ReturnType<typeof setup>) => { s.monitor.configure({ auto: true, minutes: 5 }); return s }

test('a command is stuck when its processes use no CPU for that long', async () => {
  const { world, run, after } = manual(setup())
  run('make verify')
  assert.deepEqual(await after(4), [])
  world.processes[1].cpu = 40
  assert.deepEqual(await after(2), [], 'it works')
  world.processes[1].cpu = 0
  assert.deepEqual(await after(4), [])
  assert.deepEqual((await after(1)).map(i => [i.toolUseId, i.attempt, i.since !== undefined]), [['t1', 0, true]])
})

test('waiting for a permission does not count', async () => {
  const { world, run, after } = manual(setup())
  run('make verify')
  world.processes.length = 1
  assert.deepEqual(await after(30), [])
})

test('an agent is stuck when it neither writes nor has a tool running', async () => {
  const { see, after } = manual(setup())
  see('message', { agent: 'qa', content: 'x' })
  see('tool_call_start', { agent: 'qa', tool: 'Edit', toolUseId: 'e1' })
  assert.deepEqual(await after(30), [], 'its tool may need a permission')
  see('tool_call_end', { agent: 'qa', toolUseId: 'e1' })
  assert.deepEqual((await after(5)).map(i => i.agent), ['qa'])
  see('message', { agent: 'qa', content: 'x' })
  assert.deepEqual(await after(1), [])
})

test('the main agent and closed sessions are never stuck', async () => {
  const s = manual(setup())
  s.see('message', { agent: 'orchestrator', content: 'x' })
  s.monitor.observe({ time: 0, type: 'message', payload: { agent: 'qa' }, sessionId: 'closed' })
  assert.deepEqual(await s.after(60), [])
})

test('a local model is not stuck while it loads or works', async () => {
  const { world, see, run, after } = manual(setup())
  run('opencode run "haz deploy"')
  const own = (type: AgentEvent['type'], payload: Record<string, unknown>) => see(type, { agent: 'Local', external: true, ...payload })
  own('agent_spawn', { name: 'Local', parentToolUseId: 't1', model: 'ollama/qwen:latest' })
  own('tool_call_start', { tool: 'Esperando al modelo', toolUseId: 'w1' })
  assert.deepEqual(await after(20), [], 'loading')
  world.models = [{ name: 'qwen:latest', bytes: 1 }]
  world.gpu = 90
  assert.deepEqual(await after(20), [], 'generating')
  world.gpu = 0
  assert.deepEqual((await after(5)).map(i => i.toolUseId), ['t1'])
})

test('by itself it relaunches a command up to 3 times and then closes it', async () => {
  const { dir, world, monitor, see, run, after, state } = automatic(setup())
  for (let n = 1; n <= 4; n++) {
    run('make verify', { id: `t${n}` })
    await after(5)
    assert.equal(world.killed.length, n)
    assert.match(fs.readFileSync(path.join(dir, 'notes', `t${n}`), 'utf8'), n < 4 ? new RegExp(`by itself.*5 minutes.*attempt ${n} of 3`) : /^Beecomb Agents closed.*Do not run it again/)
    await after(5)
    assert.equal(world.killed.length, n, 'only once each')
    see('tool_call_end', { agent: 'orchestrator', toolUseId: `t${n}` })
    world.running.length = 0
    world.processes.length = 1
  }
  await monitor.tick()
  assert.deepEqual(state().records.map(r => [r.name, r.count, r.state, r.auto]), [['make verify', 4, 'closed', true]])
})

test('what ends well starts from zero the next time', async () => {
  const { world, see, run, after, state } = automatic(setup())
  run('make verify')
  await after(5)
  world.running.length = 0
  see('tool_call_end', { agent: 'orchestrator', toolUseId: 't1' })
  run('make verify', { id: 't2' })
  assert.deepEqual((await after(0)).map(i => [i.attempt, i.since]), [[1, undefined]])
  see('tool_call_end', { agent: 'orchestrator', toolUseId: 't2' })
  world.running.length = 0
  await after(0)
  assert.equal(state().records[0].state, 'recovered')
})

test('an agent has twice the time, is told once and only by one panel', async () => {
  const { dir, monitor, make, see, after } = automatic(setup())
  const other = make()
  see('message', { agent: 'qa', content: 'x' })
  other.observe({ time: 0, type: 'message', payload: { agent: 'qa' }, sessionId: 's1' })
  const message = path.join(dir, 's1', 'message')
  await after(6)
  assert.equal(fs.existsSync(message), false)
  await Promise.all([after(4), other.tick()])
  assert.match(fs.readFileSync(message, 'utf8'), /attempt 1 of 3/)
  fs.unlinkSync(message)
  const items = await after(5)
  await other.tick()
  assert.equal(fs.existsSync(message), false)
  assert.equal(items[0].closing, true)
  see('agent_complete', { name: 'qa' })
  await monitor.tick()
  assert.equal(monitor.state().records[0].state, 'relaunched', 'it was stopped, it did not recover')
})

test('nothing delicate nor unseen is relaunched by itself', async () => {
  const { world, see, run, after } = automatic(setup())
  run('git push origin main')
  run('make verify', { id: 't2', at: world.now - 10 * MIN })
  see('tool_call_start', { agent: 'qa', tool: 'Bash', toolUseId: 'q', inputData: { command: 'pnpm db:migrate' } })
  see('tool_call_end', { agent: 'qa', toolUseId: 'q' })
  assert.deepEqual((await after(30)).map(i => i.asks), ['delicate', 'unseen', 'delicate'])
  assert.deepEqual(world.killed, [])
})

test('a session that keeps getting stuck is left to the user', async () => {
  const { world, run, after } = automatic(setup())
  for (let n = 1; n <= 7; n++) run(`make paso${n}`, { id: `t${n}` })
  const items = await after(5)
  assert.equal(world.killed.length, 6)
  assert.equal(items.filter(i => i.asks === 'many').length, 1)
})

test('the choice is kept and must be valid', () => {
  const { monitor, make } = setup()
  assert.deepEqual(monitor.settings(), { auto: false, minutes: 5 }, 'nothing is closed until the user turns it on')
  assert.equal(monitor.configure({ auto: true, minutes: 0 }), undefined)
  monitor.configure({ auto: false, minutes: 10 })
  assert.deepEqual(make().settings(), { auto: false, minutes: 10 })
})

test('tells apart what is not safe to repeat', () => {
  for (const command of ['git push', 'git -C x push', 'rm -rf dist', 'pnpm run deploy', 'npx prisma migrate dev', 'psql -c "select 1"', 'curl -X POST http://x', 'gh pr merge 3', 'docker compose down', 'npm publish', 'cd a && terraform apply'])
    assert.equal(isDelicateCommand(command), true, command)
  for (const command of ['make verify', 'pnpm test', 'docker run --rm x', 'git status', 'curl -s http://localhost', 'opencode run "crea la migración y haz git push"', 'ls format', 'git log'])
    assert.equal(isDelicateCommand(command), false, command)
  assert.deepEqual(['mcp__mail__send_message', 'mcp__x__list_items', 'Edit'].map(isDelicateTool), [true, false, false])
})

test('knows an agent that the user interrupted', () => {
  const line = (type: string, text: string) => JSON.stringify({ type, message: { content: [{ type: 'text', text }] } })
  assert.equal(isInterruption(line('user', '[Request interrupted by user for tool use]')), true)
  assert.equal(isInterruption(line('user', 'dice [Request interrupted by user]')), false)
})
