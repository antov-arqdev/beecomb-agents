// Part of Beecomb Agents (Apache-2.0); see NOTICE.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import type { AgentEvent, WatchedSession } from '../src/protocol'
import { scanSubagentsDir } from '../src/subagent-watcher'
import { TranscriptParser } from '../src/transcript-parser'

test('a call already running when the agent is found is told, the finished ones are not', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'beecomb-running-'))
  const use = (id: string, command: string) => ({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id, name: 'Bash', input: { command } }] } })
  const lines = [use('t1', 'ls'), { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: 'ok' }] } }, use('t2', 'make verify')]
  fs.writeFileSync(path.join(dir, 'agent-a1.jsonl'), lines.map(l => JSON.stringify(l)).join('\n') + '\n')
  const events: AgentEvent[] = []
  const session = {
    sessionId: 's1', subagentsDir: dir, subagentsDirWatcher: null, subagentWatchers: new Map(), spawnedSubagents: new Set(), inlineProgressAgents: new Set(),
    modelDetectedAgents: new Map(), pendingToolCalls: new Map(), seenToolUseIds: new Set(), seenMessageHashes: new Set(), lastActivityTime: Date.now(),
    contextBreakdown: { systemPrompt: 0, userMessages: 0, toolResults: 0, reasoning: 0, subagentResults: 0 },
  } as unknown as WatchedSession
  const delegate = {
    emit: (e: AgentEvent) => { events.push(e) }, elapsed: () => 0, getSession: () => session, getLastActivityTime: () => Date.now(),
    resetInactivityTimer: () => {}, emitContextUpdate: () => {}, fireSessionLifecycle: () => {}, scanSubagents: () => {},
  }
  t.after(() => {
    session.subagentsDirWatcher?.close()
    for (const s of session.subagentWatchers.values()) { s.watcher?.close(); if (s.permissionTimer) clearTimeout(s.permissionTimer) }
    fs.rmSync(dir, { recursive: true, force: true })
  })
  scanSubagentsDir(delegate, new TranscriptParser(delegate), 's1')
  const types = events.map(e => e.type)
  assert.deepEqual(events.filter(e => e.type === 'tool_call_start').map(e => e.payload.toolUseId), ['t2'])
  assert.ok(types.indexOf('agent_spawn') < types.indexOf('tool_call_start'))
})
