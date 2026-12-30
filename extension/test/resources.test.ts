// Part of Beecomb Agents (Apache-2.0); see NOTICE.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { attribute, parseProcesses, parseVmStat, ResourceMonitor } from '../src/resources'
import type { AgentEvent } from '../src/protocol'

const GB = 1024 ** 3

test('shares the processes of a session out among its agents', () => {
  const processes = parseProcesses([
    '  10     1  20.0  1048576 /x/claude --resume',
    `  11    10   0.0  0 /bin/zsh -c source x && eval 'npm test -- --grep '"'"'a b'"'"'' < /dev/null`,
    '  12    11 200.0  2097152 node test.js',
    '  13    10  10.0  1048576 some-server',
    '  20     1  40.0  1048576 /x/ollama runner --model muse-dev:latest --port 1',
    '  30     1  90.0  1048576 unrelated',
  ].join('\n'))
  const sessions = attribute(
    processes, new Map([['s', 10]]),
    [{ sessionId: 's', agent: 'qa', text: 'npmtestgrepab' }],
    [{ sessionId: 's', agent: 'local', model: 'muse-dev' }],
    [{ name: 'muse-dev:latest', bytes: 21 * GB }], 10,
  )
  assert.deepEqual(sessions, { s: {
    orchestrator: { cpu: 3, memBytes: 2 * GB },
    qa: { cpu: 20, memBytes: 2 * GB },
    local: { cpu: 4, memBytes: 21 * GB, model: true },
  } })
})

test('a closed session or an unloaded model has no figures', () => {
  assert.deepEqual(attribute([], new Map([['s', 10]]), [], [{ sessionId: 's', agent: 'l', model: 'm' }], [], 1), {})
})

test('counts used memory like Activity Monitor', () => {
  const text = 'Mach Virtual Memory Statistics: (page size of 100 bytes)\nPages purgeable:   1.\nPages wired down:  4.\nAnonymous pages:  10.\nPages occupied by compressor: 2.\n'
  assert.equal(parseVmStat(text), 1500)
  assert.equal(parseVmStat(''), undefined)
})

test('a sample never carries command lines', async () => {
  const monitor = new ResourceMonitor(() => {}, () => true)
  monitor.observe({ time: 0, type: 'tool_call_start', sessionId: 's', payload: { agent: 'qa', tool: 'Bash', toolUseId: 't', inputData: { command: 'echo secreto' } } } as AgentEvent)
  const sample = await monitor.sample()
  assert.ok(!JSON.stringify(sample).includes('secreto'))
  assert.ok(sample.machine.memBytes > 0 && sample.machine.memBytes <= sample.machine.memTotalBytes)
})
