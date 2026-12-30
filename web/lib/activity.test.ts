// Part of Beecomb Agents (Apache-2.0); see NOTICE.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { ConversationMessage } from '@/hooks/simulation/types'
import { activityFeed } from './activity'

let id = 0
const say = (type: ConversationMessage['type'], content: string, timestamp: number, extra = {}): ConversationMessage =>
  ({ id: `m${id++}`, type, content, timestamp, ...extra })

test('shows what agents say and sums up their tools, without prompts, reasoning or output', () => {
  const feed = activityFeed(new Map([
    ['main', [
      say('user', 'haz esto', 0), say('thinking', 'pienso', 1), say('assistant', 'Empiezo.', 2),
      say('tool_call', '> Read a.ts', 3, { toolName: 'Read' }), say('tool_result', '< secreto', 4),
      say('tool_call', '> Bash npm test', 6, { toolName: 'Bash', inputData: { command: 'npm test', description: 'Corre las pruebas' } }),
    ]],
    ['qa', [say('assistant', 'Reviso.', 5)]],
  ]))
  assert.deepEqual(feed.map(e => [e.agentId, e.text, e.count, e.isRunning]), [
    ['main', 'Empiezo.', 0, false],
    ['qa', 'Reviso.', 0, false],
    ['main', 'Ejecuta: Corre las pruebas', 2, true],
  ])
  assert.equal(activityFeed(new Map([['qa', [say('assistant', 'x', 1)]], ['b', [say('assistant', 'y', 1)]]]), 'qa').length, 1)
})
