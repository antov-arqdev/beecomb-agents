// Modified from Agent Flow 0.9.7 (Apache-2.0); see NOTICE.
import * as vscode from 'vscode'
import * as fs from 'fs'
import * as path from 'path'
import * as os from 'os'
import { HOOK_TIMEOUT_S } from './constants'
import {
  getHookCommand, ensureHookScript,
  addWorkspaceToManifest,
} from './discovery'
import {
  readSettingsFile, writeJsonAtomic,
  mergeBeecombHooks, hasBeecombHook,
} from './hook-entries'
import { say } from './language'
import { hookEntryFor } from './hook-control'
import { createLogger } from './logger'

const log = createLogger('Hooks')

const GLOBAL_SETTINGS_PATH = path.join(os.homedir(), '.claude', 'settings.json')

/** Read and parse Claude Code's global settings.json. Returns null on failure. */
function readGlobalSettings(): Record<string, unknown> | null {
  try {
    if (!fs.existsSync(GLOBAL_SETTINGS_PATH)) { return null }
    return JSON.parse(fs.readFileSync(GLOBAL_SETTINGS_PATH, 'utf-8'))
  } catch (err) {
    log.debug('Failed to read Claude settings:', err)
    return null
  }
}

// ─── Detection ────────────────────────────────────────────────────────────────

function hooksAlreadyConfigured(): boolean {
  if (hasBeecombHooks(GLOBAL_SETTINGS_PATH)) { return true }

  const workspaceFolder = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath
  if (workspaceFolder) {
    const projectPath = path.join(workspaceFolder, '.claude', 'settings.local.json')
    if (hasBeecombHooks(projectPath)) {
      // Backfill manifest for workspaces configured before the manifest existed
      addWorkspaceToManifest(workspaceFolder)
      return true
    }
  }

  return false
}

function hasBeecombHooks(settingsPath: string): boolean {
  const result = readSettingsFile(settingsPath)
  if (!result.ok) {
    log.debug('Failed to read hooks settings:', result.error)
    return false
  }
  return hasBeecombHook(result.settings)
}

// ─── Configure ────────────────────────────────────────────────────────────────

const HOOK_EVENTS = [
  'SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'PostToolUseFailure',
  'SubagentStart', 'SubagentStop', 'Notification', 'Stop', 'SessionEnd',
] as const

export async function configureClaudeHooks(): Promise<void> {
  ensureHookScript()

  const hookCommand = getHookCommand()

  const result = readSettingsFile(GLOBAL_SETTINGS_PATH)
  if (!result.ok) {
    // Never overwrite a settings file we couldn't parse: it holds the user's
    // permissions, env and other tools' hooks.
    log.error(`Not configuring hooks, could not parse ${GLOBAL_SETTINGS_PATH}:`, result.error)
    vscode.window.showErrorMessage(
      say(
        `Beecomb Agents no pudo leer ${GLOBAL_SETTINGS_PATH} (${result.error}). Corrige el archivo y configura de nuevo los hooks de Claude Code.`,
        `Beecomb Agents could not read ${GLOBAL_SETTINGS_PATH} (${result.error}). Fix the file and configure the Claude Code hooks again.`,
      ),
    )
    return
  }

  writeJsonAtomic(GLOBAL_SETTINGS_PATH, mergeBeecombHooks(result.settings, event => hookEntryFor(event, hookCommand, HOOK_TIMEOUT_S), HOOK_EVENTS))

  vscode.window.showInformationMessage(
    say(
      'Hooks de Claude Code configurados. Las sesiones nuevas se verán en Beecomb Agents.',
      'Claude Code hooks configured. New sessions will show up in Beecomb Agents.',
    ),
  )
}

// ─── Claude Code Environment ─────────────────────────────────────────────────

/** Check whether CLAUDE_CODE_DISABLE_1M_CONTEXT is set (via env or Claude Code settings). */
export function isDisable1MContext(): boolean {
  if (process.env.CLAUDE_CODE_DISABLE_1M_CONTEXT === '1') { return true }
  const settings = readGlobalSettings()
  return (settings?.env as Record<string, unknown>)?.CLAUDE_CODE_DISABLE_1M_CONTEXT === '1'
}

// ─── Prompt ───────────────────────────────────────────────────────────────────

export async function promptHookSetupIfNeeded(_context: vscode.ExtensionContext): Promise<void> {
  if (hooksAlreadyConfigured()) { return }
  await configureClaudeHooks()
}
