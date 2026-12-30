// Modified from Agent Flow 0.9.7 (Apache-2.0); see NOTICE.
/**
 * Unit tests for settings.json hook handling.
 *
 * The invariant: Beecomb Agents only ever touches its own hooks. Other tools
 * register loopback HTTP hooks too (#73), and a settings file we can't parse
 * must never be overwritten.
 */

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import {
  isBeecombHook, hasBeecombHook,
  mergeBeecombHooks,
  readSettingsFile, writeJsonAtomic,
} from '../src/hook-entries'

const HOOK_CMD = '"/usr/bin/node" "/home/u/.claude/beecomb-agents/hook.js"'
const foreignHttp = () => ({ hooks: [{ type: 'http', url: 'http://127.0.0.1:19847/hook/9207692e/session-start' }] })

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'beecomb-agents-hooks-'))
}

describe('isBeecombHook', () => {
  it('matches our command hook on POSIX and Windows paths', () => {
    assert.equal(isBeecombHook({ hooks: [{ command: HOOK_CMD }] }), true)
    assert.equal(isBeecombHook({ hooks: [{ command: '"C:\\node.exe" "C:\\Users\\u\\.claude\\beecomb-agents\\hook.js"' }] }), true)
  })

  it("does not match other tools' hooks", () => {
    assert.equal(isBeecombHook({ hooks: [{ command: '"node" "/home/u/.claude/agent-flow/hook.js"' }] }), false)
    assert.equal(isBeecombHook({ hooks: [{ type: 'http', url: 'http://127.0.0.1:52341' }] }), false)
    assert.equal(isBeecombHook(foreignHttp()), false)
    assert.equal(isBeecombHook({ hooks: [{ command: 'other-tool notify' }] }), false)
    assert.equal(isBeecombHook({}), false)
  })
})

describe('mergeBeecombHooks', () => {
  it('replaces our entries and keeps everything else', () => {
    const settings: Record<string, unknown> = {
      permissions: { allow: ['Bash(ls)'] },
      hooks: {
        SessionStart: [foreignHttp()],
        Stop: [{ hooks: [{ type: 'command', command: '"/old/node" "/x/.claude/beecomb-agents/hook.js"' }] }],
        UserPromptSubmit: [foreignHttp()],
      },
    }
    const entry = { hooks: [{ type: 'command', command: HOOK_CMD, timeout: 2 }] }
    mergeBeecombHooks(settings, () => entry, ['SessionStart', 'Stop'])
    mergeBeecombHooks(settings, () => entry, ['SessionStart', 'Stop'])

    const hooks = settings.hooks as Record<string, unknown[]>
    assert.deepEqual(hooks.SessionStart, [foreignHttp(), entry])
    assert.deepEqual(hooks.Stop, [entry])
    assert.deepEqual(hooks.UserPromptSubmit, [foreignHttp()])
    assert.deepEqual(settings.permissions, { allow: ['Bash(ls)'] })
  })
})

describe('hasBeecombHook', () => {
  it('is false when only another tool has loopback hooks', () => {
    assert.equal(hasBeecombHook({ hooks: { SessionStart: [foreignHttp()] } }), false)
    assert.equal(hasBeecombHook({ hooks: { SessionStart: [{ hooks: [{ command: HOOK_CMD }] }] } }), true)
    assert.equal(hasBeecombHook({}), false)
  })
})

describe('readSettingsFile', () => {
  it('treats a missing or empty file as empty settings', () => {
    const dir = tmpDir()
    assert.deepEqual(readSettingsFile(path.join(dir, 'missing.json')), { ok: true, settings: {} })
    fs.writeFileSync(path.join(dir, 'empty.json'), '  \n')
    assert.deepEqual(readSettingsFile(path.join(dir, 'empty.json')), { ok: true, settings: {} })
  })

  it('reports invalid JSON and non-object values as errors', () => {
    const dir = tmpDir()
    fs.writeFileSync(path.join(dir, 'trailing-comma.json'), '{ "a": 1, }')
    fs.writeFileSync(path.join(dir, 'array.json'), '[]')
    assert.equal(readSettingsFile(path.join(dir, 'trailing-comma.json')).ok, false)
    assert.equal(readSettingsFile(path.join(dir, 'array.json')).ok, false)
  })
})

describe('writeJsonAtomic', () => {
  it('writes the file, creating parent dirs, and leaves no temp file behind', () => {
    const dir = tmpDir()
    const file = path.join(dir, 'nested', 'settings.json')
    writeJsonAtomic(file, { a: 1 })
    assert.equal(fs.readFileSync(file, 'utf-8'), '{\n  "a": 1\n}\n')
    assert.deepEqual(fs.readdirSync(path.dirname(file)), ['settings.json'])
  })
})
