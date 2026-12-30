// Part of Beecomb Agents (Apache-2.0); see NOTICE.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { commandProcesses, Relauncher } from '../src/relaunch'
import { isOwnPageRequest } from '../src/request-guard'
import type { Process } from '../src/resources'

const wrap = (command: string) => `/bin/zsh -c source /x.sh && eval '${command}' < /dev/null && pwd -P >| /tmp/claude-1-cwd`
const proc = (pid: number, ppid: number, args: string): Process => ({ pid, ppid, args, cpu: 0, rss: 0 })
const machine = [
  proc(10, 1, 'claude'), proc(11, 10, wrap('make verify')), proc(12, 11, 'make verify'), proc(13, 12, 'node test'),
  proc(14, 10, wrap('make')), proc(20, 1, 'claude'), proc(21, 20, wrap('make verify')),
]
const pids = (found: ReturnType<typeof commandProcesses>) => (typeof found === 'string' ? found : found.map(p => p.pid))

test('finds only the processes of that command in that session', () => {
  assert.deepEqual(pids(commandProcesses(machine, 10, 'make verify')), [11, 12, 13])
  assert.deepEqual(pids(commandProcesses(machine, 10, 'make')), [14])
  assert.equal(commandProcesses(machine, 10, 'make ver'), 'none')
  assert.equal(commandProcesses(machine, 10, ''), 'none')
  assert.equal(commandProcesses([...machine, proc(15, 10, wrap('make verify'))], 10, 'make verify'), 'several')
})

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'beecomb-control-'))
  const killed: number[] = []
  const relauncher = new Relauncher({
    agent: (_, name) => (name === 'revisa' ? { agentId: 'a1', agentType: 'dt-qa' } : undefined),
    commands: () => [
      { sessionId: 's1', agent: 'revisa', toolUseId: 't1', command: 'make verify' },
      { sessionId: 's1', agent: 'orchestrator', toolUseId: 't2', command: 'make' },
    ],
    task: id => (id === 'T012' ? { task: { id, text: 'Validador', status: 'in_progress' }, file: 'docs/TASKS.md' } : undefined),
  }, dir, { processes: async () => machine, sessionPids: () => new Map([['s1', 10]]), kill: pid => { killed.push(pid) } })
  const read = (name: string) => fs.readFileSync(path.join(dir, name), 'utf8')
  const listen = () => { fs.mkdirSync(path.join(dir, 's1'), { recursive: true }); fs.writeFileSync(path.join(dir, 's1', 'listener'), String(process.pid)) }
  return { dir, killed, relauncher, read, listen }
}

test('a command is closed and its call says to run it again, up to 3 times', async () => {
  const { killed, relauncher, read } = setup()
  const target = { sessionId: 's1', agent: 'orchestrator', toolUseId: 't2' }
  assert.deepEqual(await relauncher.relaunch(target).then(r => [r.ok, r.attempt, r.closed]), [true, 1, false])
  assert.deepEqual(killed, [14])
  assert.match(read('notes/t2'), /attempt 1 of 3/)
  await relauncher.relaunch(target)
  await relauncher.relaunch(target)
  assert.equal((await relauncher.relaunch(target)).closed, true)
  assert.match(read('notes/t2'), /Do not run it again/)
})

test('an agent is only stopped if its session can be told', async () => {
  const { dir, killed, relauncher, read, listen } = setup()
  const target = { sessionId: 's1', agent: 'revisa' }
  assert.equal((await relauncher.relaunch(target)).ok, false)
  assert.deepEqual([killed, fs.readdirSync(dir)], [[], []])
  listen()
  assert.equal((await relauncher.relaunch(target)).ok, true)
  assert.deepEqual(killed, [11, 12, 13])
  assert.equal(read('stopped/a1'), '')
  assert.match(read('s1/message'), /"revisa" \(type dt-qa, id a1\)/)
})

test('a task that nobody has is handed to its session', async () => {
  const { relauncher, read, listen } = setup()
  const ask = (taskId: string) => relauncher.relaunch({ sessionId: 's1', agent: '', taskId })
  assert.equal((await ask('T012')).ok, false)
  listen()
  assert.equal((await ask('T999')).ok, false)
  assert.equal((await ask('T012')).attempt, 1)
  assert.match(read('s1/message'), /"T012: Validador" of docs\/TASKS\.md/)
})

test('rejects ids that are not ids and things that already ended', async () => {
  const { killed, relauncher } = setup()
  for (const target of [
    { sessionId: '../x', agent: 'revisa' }, { sessionId: 's1', agent: 'orchestrator', toolUseId: '../../x' },
    { sessionId: 's1', agent: 'otro' }, { sessionId: 's1', agent: 'orchestrator', toolUseId: 't9' },
  ]) assert.equal((await relauncher.relaunch(target)).ok, false)
  assert.deepEqual(killed, [])
})

test('only the page this server sent can give orders', () => {
  const good = { host: '127.0.0.1:3001', origin: 'http://127.0.0.1:3001', 'content-type': 'application/json', 'x-beecomb-token': 'k' }
  assert.equal(isOwnPageRequest(good, 'k'), true)
  for (const bad of [{ origin: 'http://evil.test' }, { origin: undefined }, { host: 'evil.test', origin: 'http://evil.test' }, { 'x-beecomb-token': 'z' }, { 'content-type': 'text/plain' }]) {
    assert.equal(isOwnPageRequest({ ...good, ...bad }, 'k'), false)
  }
})

test('hook.js denies tools to a stopped agent, adds notes and wakes the session', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'beecomb-home-'))
  const base = path.join(home, '.claude', 'beecomb-agents'), control = path.join(base, 'control')
  const setupScript = path.join(__dirname, '..', '..', 'scripts', 'setup.js')
  assert.equal(spawnSync(process.execPath, [setupScript], { env: { ...process.env, HOME: home } }).status, 0)
  const hook = path.join(base, 'hook.js')
  const run = (event: object) => spawnSync(process.execPath, [hook], { input: JSON.stringify(event), env: { ...process.env, HOME: home }, encoding: 'utf8' }).stdout
  for (const d of ['stopped', 'notes']) fs.mkdirSync(path.join(control, d), { recursive: true })
  fs.writeFileSync(path.join(control, 'stopped', 'a1'), '')
  fs.writeFileSync(path.join(control, 'notes', 't1'), 'otra vez')

  assert.equal(JSON.parse(run({ hook_event_name: 'PreToolUse', agent_id: 'a1', cwd: home })).hookSpecificOutput.permissionDecision, 'deny')
  assert.equal(run({ hook_event_name: 'PreToolUse', agent_id: 'a2', cwd: home }), '')
  assert.equal(JSON.parse(run({ hook_event_name: 'PostToolUseFailure', tool_use_id: 't1', cwd: home })).hookSpecificOutput.additionalContext, 'otra vez')
  assert.equal(run({ hook_event_name: 'PostToolUseFailure', tool_use_id: 't1', cwd: home }), '')

  const listen = () => {
    const child = spawn(process.execPath, [hook, '--listen'], { env: { ...process.env, HOME: home } })
    child.stdin.end(JSON.stringify({ hook_event_name: 'Stop', session_id: 's1', cwd: home }))
    let text = ''
    child.stderr.on('data', d => { text += d })
    return new Promise<[number | null, string]>(resolve => child.on('close', code => resolve([code, text])))
  }
  assert.deepEqual(await listen(), [0, '']) // nobody is watching
  fs.writeFileSync(path.join(base, 'x-1.json'), JSON.stringify({ pid: process.pid, port: 1, workspace: home }))
  const waiting = listen()
  while (!fs.existsSync(path.join(control, 's1', 'listener'))) await new Promise(r => setTimeout(r, 20))
  assert.deepEqual(await listen(), [0, '']) // one is enough
  fs.writeFileSync(path.join(control, 's1', 'message'), 'despierta')
  assert.deepEqual(await waiting, [2, 'despierta'])
  assert.equal(fs.existsSync(path.join(control, 's1', 'listener')), false)
})
