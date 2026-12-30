// Part of Beecomb Agents (Apache-2.0); see NOTICE.
/** Opening the panel on a session that already ran many subagents. */
import { describe, it, before, after } from 'node:test'
import * as assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import Module from 'node:module'
import type { AgentEvent } from '../src/protocol'

const M = Module as unknown as { _resolveFilename: (request: string, ...rest: unknown[]) => string }
const original = M._resolveFilename
M._resolveFilename = function (request: string, ...rest: unknown[]) {
  return request === 'vscode' ? path.resolve(__dirname, '../../scripts/vscode-shim.js') : original.call(this, request, ...rest)
}
const { SessionWatcher } = require('../src/session-watcher') as typeof import('../src/session-watcher')
M._resolveFilename = original

const line = (o: unknown) => JSON.stringify(o) + '\n'
const launch = (id: string, name: string) => line({ type: 'assistant', uuid: id, message: { role: 'assistant', model: 'claude-opus-5-6', content: [
  { type: 'tool_use', id, name: 'Agent', input: { description: name, prompt: 'x' } }] } })
const launched = (id: string, agentId: string, status = 'async_launched') => line({ type: 'user', uuid: `r-${id}`, toolUseResult: { status, agentId },
  message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'ok' }] } })
const notice = (id: string, agentId: string) => line({ type: 'attachment', attachment: { type: 'queued_command',
  prompt: `<task-notification>\n<task-id>${agentId}</task-id>\n<tool-use-id>${id}</tool-use-id>\n<status>completed</status>\n</task-notification>` } })
const work = (id: string) => line({ type: 'assistant', uuid: `w-${id}`, message: { role: 'assistant', model: 'claude-opus-5-6', content: [
  { type: 'tool_use', id: `t-${id}`, name: 'Bash', input: { command: 'ls' } }] } })

describe('opening a session with subagents', () => {
  let root: string, events: AgentEvent[], watcher: InstanceType<typeof SessionWatcher>
  const subagent = (id: string) => path.join(root, 's1', 'subagents', `agent-${id}.jsonl`)
  const names = (type: string) => events.filter(e => e.type === type).map(e => e.payload.name).filter(n => n !== 'orchestrator').sort()

  before(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'beecomb-agents-replay-'))
    fs.mkdirSync(path.join(root, 's1', 'subagents'), { recursive: true })
    for (const id of ['done', 'sync', 'busy', 'lost']) {
      fs.writeFileSync(subagent(id), work(id))
      fs.writeFileSync(subagent(id).replace('.jsonl', '.meta.json'), JSON.stringify({ agentType: 'qa', description: id }))
    }
    const old = new Date(Date.now() - 60 * 60 * 1000)
    fs.utimesSync(subagent('lost'), old, old)
    fs.writeFileSync(path.join(root, 's1.jsonl'),
      launch('1', 'done') + launched('1', 'done') + launch('2', 'sync') + launched('2', 'sync', 'completed') +
      launch('3', 'busy') + launched('3', 'busy') + launch('4', 'lost') + launched('4', 'lost') + notice('1', 'done'))
    events = []
    watcher = new SessionWatcher()
    watcher.onEvent(e => { events.push(e) })
    ;(watcher as unknown as { watchSession(id: string, file: string): void }).watchSession('s1', path.join(root, 's1.jsonl'))
  })
  after(() => { watcher.dispose(); fs.rmSync(root, { recursive: true, force: true }) })

  it('shows only those still working, also when the panel is opened again', () => {
    for (let i = 0; i < 2; i++) {
      events.length = 0
      watcher.replaySessionStart()
      assert.deepEqual(names('agent_spawn'), ['busy'])
    }
  })

  it('completes the one that was working when its notice arrives', () => {
    events.length = 0
    fs.appendFileSync(path.join(root, 's1.jsonl'), notice('3', 'busy'))
    ;(watcher as unknown as { readNewLines(id: string): void }).readNewLines('s1')
    assert.deepEqual(names('agent_complete'), ['busy'])
    watcher.replaySessionStart()
    assert.deepEqual(names('agent_spawn'), [])
  })

  it('brings a finished one back if it works again', () => {
    events.length = 0
    fs.appendFileSync(subagent('done'), work('again'))
    ;(watcher as unknown as { readNewLines(id: string): void }).readNewLines('s1')
    const { readSubagentNewLines } = require('../src/subagent-watcher') as typeof import('../src/subagent-watcher')
    const internals = watcher as unknown as { selfDelegate: Parameters<typeof readSubagentNewLines>[0]; parser: Parameters<typeof readSubagentNewLines>[1] }
    readSubagentNewLines(internals.selfDelegate, internals.parser, subagent('done'), 's1')
    assert.deepEqual(names('agent_spawn'), ['done'])
    assert.ok(events.some(e => e.type === 'model_detected' && e.payload.agent === 'done'))
  })
})
