// Part of Beecomb Agents (Apache-2.0); see NOTICE.
/** Nothing of what users do may leave their computer: no telemetry, no outside servers. */
import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import * as path from 'node:path'

const ROOT = path.join(__dirname, '..')
const CODE = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '*.ts', '*.tsx', '*.js', '*.sh'], { cwd: ROOT, encoding: 'utf8' })
  // ci/ holds the checks of the project, which the app neither contains nor runs
  .split('\n').filter(file => file && !/\.test\.ts$/.test(file) && !file.startsWith('ci/'))
  .map(file => ({ file, text: readFileSync(path.join(ROOT, file), 'utf8') }))

test('the code names no outside address', () => {
  const outside = CODE.flatMap(({ file, text }) => text.split('\n')
    .filter(line => !/^\s*(\*|\/\/|\/\*)/.test(line))
    .flatMap(line => [...line.matchAll(/\b(?:https?|wss?):\/\/([^\s/'"`:$]+)/g)])
    .filter(([, host]) => !/^(127\.0\.0\.1|localhost|www\.w3\.org)$/.test(host))
    .map(([url]) => `${file}: ${url}`))
  assert.deepEqual(outside, [])
})

test('requests go only to this computer', () => {
  const calls = CODE.flatMap(({ file, text }) => [...text.matchAll(/\b(?:fetch|https?\.(?:request|get)|new (?:EventSource|WebSocket)|sendBeacon)\(([^]{0,160})/g)]
    .map(([, args]) => ({ file, args })))
  assert.ok(calls.length > 0)
  for (const { file, args } of calls) assert.match(args, /^\s*[`'"](?:http:\/\/127\.0\.0\.1:|\/)|(?:hostname|host): '127\.0\.0\.1'/, file)
})

test('no telemetry service or library', () => {
  for (const { file, text } of CODE) assert.doesNotMatch(text, /telemetry|supabase|posthog|sentry|segment\.io|google-analytics/i, file)
})
