// Part of Beecomb Agents (Apache-2.0); see NOTICE.
import { it } from 'node:test'
import assert from 'node:assert/strict'
import { TranscriptParser } from '../src/transcript-parser'
import type { AgentEvent, WatchedSession } from '../src/protocol'

it('reports the effort with the model, and again only when one changes', () => {
  const events: AgentEvent[] = []
  const session = { modelDetectedAgents: new Map(), spawnedSubagents: new Set(), labelSet: true, model: null } as unknown as WatchedSession
  const parser = new TranscriptParser({
    emit: e => { events.push(e) }, elapsed: () => 0, getSession: () => session,
    fireSessionLifecycle: () => {}, emitContextUpdate: () => {}, scanSubagents: () => {},
  })
  const turn = (effort: string) => parser.processTranscriptLine(
    JSON.stringify({ type: 'assistant', sessionId: 's', effort, message: { role: 'assistant', model: 'claude-sonnet-5-6', content: [] } }),
    'orchestrator', new Map(), new Set(), 's')
  turn('medium'); turn('medium'); turn('high')
  assert.deepEqual(events.filter(e => e.type === 'model_detected').map(e => e.payload.effort), ['medium', 'high'])
  assert.equal(session.effort, 'high')
})
