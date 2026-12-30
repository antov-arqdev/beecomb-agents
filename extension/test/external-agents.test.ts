// Part of Beecomb Agents (Apache-2.0); see NOTICE.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { ExternalAgentLinker } from '../src/external-agents'

const RUN = 'cd app && opencode run --model ollama/qwen "tarea" < /dev/null'

describe('ExternalAgentLinker', () => {
  it('links a run to the Claude call that launched it', () => {
    const linker = new ExternalAgentLinker()
    linker.callStarted('claude-1', 'call-1', RUN, '/w')
    assert.deepEqual(linker.open('local-1', '/w/app', {}), { sessionId: 'claude-1', name: 'Desarrollador local', toolUseId: 'call-1' })
  })

  it('keeps runs nobody delegated in their own session', () => {
    const linker = new ExternalAgentLinker()
    linker.callStarted('claude-1', 'call-1', 'opencode --help; ls run', '/w')
    linker.callStarted('claude-1', 'call-2', RUN, '/otro')
    assert.equal(linker.open('local-1', '/w', {}).sessionId, 'local-1')
  })

  it('names parallel runs apart and pairs each with its own call', () => {
    const linker = new ExternalAgentLinker()
    linker.callStarted('claude-1', 'call-1', RUN, '/w')
    linker.callStarted('claude-1', 'call-2', RUN, '/w')
    const [a, b] = [linker.open('local-1', '/w', {}), linker.open('local-2', '/w', {})]
    assert.deepEqual([a.toolUseId, b.toolUseId], ['call-1', 'call-2'])
    assert.deepEqual([a.name, b.name], ['Desarrollador local', 'Desarrollador local 2'])
  })

  it('accepts a background launch shortly after its call returned, not later', () => {
    let now = 0
    const linker = new ExternalAgentLinker(() => now)
    linker.callStarted('claude-1', 'call-1', RUN, '/w')
    linker.callEnded('call-1')
    now = 5_000
    assert.equal(linker.open('local-1', '/w', {}).sessionId, 'claude-1')
    linker.callStarted('claude-1', 'call-2', RUN, '/w')
    linker.callEnded('call-2')
    now = 60_000
    assert.equal(linker.open('local-2', '/w', {}).sessionId, 'local-2')
  })
})
