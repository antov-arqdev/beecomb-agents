// Modified from Agent Flow 0.9.7 (Apache-2.0); see NOTICE.
/**
 * Subagent file watching logic extracted from SessionWatcher.
 *
 * Manages per-session subagent JSONL file discovery, tailing, and event emission.
 *
 * When inline progress events are active for a subagent (tracked via
 * session.inlineProgressAgents), the file watcher still tracks file position
 * but skips event emission to avoid duplicates. This allows seamless fallback
 * to file-based watching on reconnection when inline progress is no longer flowing.
 */

import * as fs from 'fs'
import * as path from 'path'
import { SubagentState, WatchedSession, emitSubagentSpawn } from './protocol'
import { SESSION_ID_DISPLAY, ORCHESTRATOR_NAME, SUBAGENT_ID_SUFFIX_LENGTH, generateSubagentFallbackName, resolveSubagentChildName } from './constants'
import { readNewFileLines } from './fs-utils'
import { recordUsage, type MessageUsage } from './usage'
import { TranscriptParser } from './transcript-parser'
import { handlePermissionDetection, PermissionDetectionDelegate } from './permission-detection'
import { createLogger } from './logger'

const log = createLogger('SubagentWatcher')

export interface SubagentWatcherDelegate extends PermissionDetectionDelegate {
  getSession(sessionId: string): WatchedSession | undefined
  resetInactivityTimer(sessionId: string): void
  emitContextUpdate(agentName: string, session: WatchedSession, sessionId?: string): void
}

/**
 * Read the .meta.json sidecar file to resolve the subagent's name.
 * Falls back to generateSubagentFallbackName if the meta file is missing or unreadable.
 *
 * For agents that carry no descriptive name in their meta (e.g. Workflow
 * subagents, whose meta is just `{"agentType":"workflow-subagent"}`), we derive
 * a stable name from the transcript file's own id (agent-<hash>.jsonl) so each
 * one renders as a distinct node instead of colliding on a generic label.
 */
function resolveNameFromMeta(jsonlPath: string, fallbackIndex: number): string {
  const metaPath = jsonlPath.replace(/\.jsonl$/, '.meta.json')
  // Stable id from the filename, e.g. "agent-a0fb14872db487d5b" → "a0fb14872db487d5b"
  const fileId = path.basename(jsonlPath, '.jsonl')
  const agentId = fileId.replace(/^agent-/, '')
  try {
    const raw = fs.readFileSync(metaPath, 'utf-8')
    const meta = JSON.parse(raw) as Record<string, unknown>
    const name = resolveSubagentChildName(meta)
    if (name && name !== 'subagent') return name
    // No descriptive name (e.g. Workflow subagents: {"agentType":"workflow-subagent"}).
    // Use the same `<agentType>-<id suffix>` convention as the SubagentStop hook
    // (hook-server.ts) so hook-emitted completion events resolve to this node.
    if (typeof meta.agentType === 'string' && meta.agentType) {
      return `${meta.agentType}-${agentId.slice(-SUBAGENT_ID_SUFFIX_LENGTH)}`
    }
  } catch { /* meta file may not exist for older Claude Code versions */ }
  return generateSubagentFallbackName(agentId, fallbackIndex)
}

/** Lines read this soon after an agent finished belong to that same run. */
const LATE_LINES_MS = 3000
/** An agent this long without writing, and with no tool running, is taken as
 *  finished: its notice may never come, e.g. if it was interrupted. It comes
 *  back if it writes again. */
const SILENT_AGENT_MS = 30 * 60 * 1000

/** The agent of that name still at work, the latest one if several share it. */
export function workingAgent(session: WatchedSession | undefined, name: string): { agentId: string; agentType?: string } | undefined {
  const agent = [...(session?.subagentWatchers.values() ?? [])].reverse().find(s => s.agentName === name && !s.completed)
  return agent?.agentId ? { agentId: agent.agentId, agentType: agent.agentType } : undefined
}

/** Agent type and the call that launched it, from the .meta.json sidecar. */
function readLaunch(jsonlPath: string): { agentType?: string; toolUseId?: string } {
  try {
    const meta = JSON.parse(fs.readFileSync(jsonlPath.replace(/\.jsonl$/, '.meta.json'), 'utf-8')) as Record<string, unknown>
    return {
      agentType: typeof meta.agentType === 'string' ? meta.agentType : undefined,
      toolUseId: typeof meta.toolUseId === 'string' ? meta.toolUseId : undefined,
    }
  } catch { return {} }
}

/** Recursively collect every agent-*.jsonl transcript under a subagents directory.
 *  Newer Claude Code nests Workflow subagents under
 *  `subagents/workflows/wf_<id>/agent-*.jsonl`, so a flat readdir misses them.
 *  Other .jsonl files in the tree (e.g. the workflow `journal.jsonl`) are not
 *  agent transcripts and would otherwise render as bogus subagent nodes. */
export function collectSubagentJsonlFiles(dir: string): string[] {
  const found: string[] = []
  let entries: fs.Dirent[]
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true })
  } catch { return found }
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      found.push(...collectSubagentJsonlFiles(full))
    } else if (entry.isFile() && entry.name.startsWith('agent-') && entry.name.endsWith('.jsonl')) {
      found.push(full)
    }
  }
  return found
}

/** Newest mtime (ms) across every *.jsonl under a subagents directory, recursively.
 *  Used for session-liveness checks: a session whose main transcript is stale may
 *  still be running Workflow subagents that only write under
 *  `subagents/workflows/wf_<id>/`. Deliberately includes non-agent files like the
 *  workflow `journal.jsonl` — during a run it is often the most recently written
 *  file, and any write under the tree means the session is alive.
 *  Returns 0 if the directory is missing or has no .jsonl files. */
export function newestSubagentMtime(dir: string): number {
  let newest = 0
  let entries: fs.Dirent[]
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true })
  } catch { return newest }
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      const sub = newestSubagentMtime(full)
      if (sub > newest) newest = sub
    } else if (entry.isFile() && entry.name.endsWith('.jsonl')) {
      try {
        const mt = fs.statSync(full).mtimeMs
        if (mt > newest) newest = mt
      } catch { /* file may vanish mid-scan */ }
    }
  }
  return newest
}

/** Scan the subagents directory for new JSONL files and start tailing them */
export function scanSubagentsDir(
  delegate: SubagentWatcherDelegate,
  parser: TranscriptParser,
  sessionId: string,
): void {
  const session = delegate.getSession(sessionId)
  if (!session || !session.subagentsDir) return

  // Start watching the directory tree once it exists. Try a recursive watch
  // first (supported on Windows/macOS) so nested workflow subagent files are
  // detected promptly; fall back to a flat watch on platforms without recursive
  // support (Linux). Either way the POLL_FALLBACK_MS poll re-scans recursively.
  if (!session.subagentsDirWatcher && fs.existsSync(session.subagentsDir)) {
    const onChange = () => scanSubagentsDir(delegate, parser, sessionId)
    try {
      session.subagentsDirWatcher = fs.watch(session.subagentsDir, { recursive: true }, onChange)
    } catch {
      try {
        session.subagentsDirWatcher = fs.watch(session.subagentsDir, onChange)
      } catch (err) { log.debug('Subagent dir watch failed:', err) }
    }
  }

  const subDir = session.subagentsDir
  if (!fs.existsSync(subDir)) return

  try {
    // Recurse — Workflow subagents live under subagents/workflows/wf_<id>/.
    for (const filePath of collectSubagentJsonlFiles(subDir)) {
      if (session.subagentWatchers.has(filePath)) continue
      startWatchingSubagentFile(delegate, parser, filePath, sessionId)
    }
  } catch (err) { log.debug('Subagent dir scan failed:', err) }

  for (const state of session.subagentWatchers.values()) {
    if (state.completed || !state.spawnEmitted || state.pendingToolCalls.size > 0) continue
    if (Date.now() - (state.lastWriteAt ?? Date.now()) < SILENT_AGENT_MS) continue
    parser.emitSubagentFinished(state.agentName, ORCHESTRATOR_NAME, '', sessionId, state)
  }
}

/**
 * Watch agent transcripts in subagent folders other than `session.subagentsDir`.
 * Older Claude Code versions kept a session's transcript in place after it
 * entered a worktree but wrote its subagents under the worktree's project folder.
 */
export function scanExtraSubagentDirs(
  delegate: SubagentWatcherDelegate,
  parser: TranscriptParser,
  sessionId: string,
  dirs: readonly string[],
): void {
  const session = delegate.getSession(sessionId)
  if (!session) return
  for (const dir of dirs) {
    for (const filePath of collectSubagentJsonlFiles(dir)) {
      if (session.subagentWatchers.has(filePath)) continue
      startWatchingSubagentFile(delegate, parser, filePath, sessionId)
    }
  }
}

/**
 * Re-key subagent watchers after their folder moved from `fromDir` to `toDir`,
 * keeping each one's read offset so nothing is skipped or replayed.
 */
export function moveSubagentWatchers(
  delegate: SubagentWatcherDelegate,
  parser: TranscriptParser,
  sessionId: string,
  fromDir: string,
  toDir: string,
): void {
  const session = delegate.getSession(sessionId)
  if (!session) return
  for (const [oldPath, state] of [...session.subagentWatchers]) {
    const rel = path.relative(fromDir, oldPath)
    if (rel.startsWith('..') || path.isAbsolute(rel)) continue
    const newPath = path.join(toDir, rel)
    state.watcher?.close()
    state.watcher = null
    session.subagentWatchers.delete(oldPath)
    // Already picked up at its new path by a scan that ran mid-move
    if (session.subagentWatchers.has(newPath)) continue
    session.subagentWatchers.set(newPath, state)
    try {
      state.watcher = fs.watch(newPath, () => {
        readSubagentNewLines(delegate, parser, newPath, sessionId)
      })
    } catch (err) { log.debug('Subagent file watch failed:', err) }
  }
}

/** The line that Claude Code writes when the user interrupts an agent. */
export function isInterruption(line: string): boolean {
  if (!line.includes('[Request interrupted by user')) return false
  try {
    const { type, message } = JSON.parse(line) as { type?: string; message?: { content?: unknown } }
    const blocks = typeof message?.content === 'string' ? [{ type: 'text', text: message.content }] : message?.content
    return type === 'user' && Array.isArray(blocks) && blocks.some(b => b?.type === 'text' && String(b.text).startsWith('[Request interrupted by user'))
  } catch { return false }
}

function startWatchingSubagentFile(
  delegate: SubagentWatcherDelegate,
  parser: TranscriptParser,
  filePath: string,
  sessionId: string,
): void {
  const session = delegate.getSession(sessionId)
  if (!session) return

  // Resolve name from the meta file (deterministic, no queue race)
  const agentName = resolveNameFromMeta(filePath, session.subagentWatchers.size + 1)
  log.info(`Tailing subagent: ${path.basename(filePath)} as "${agentName}" (session ${sessionId.slice(0, SESSION_ID_DISPLAY)})`)

  const state: SubagentState = {
    watcher: null,
    fileSize: 0,
    fileTail: '',
    agentName,
    agentId: path.basename(filePath, '.jsonl').replace(/^agent-/, ''),
    ...readLaunch(filePath),
    pendingToolCalls: new Map(),
    seenToolUseIds: new Set(),
    permissionTimer: null,
    permissionEmitted: false,
    spawnEmitted: false,
    completed: false,
  }
  session.subagentWatchers.set(filePath, state)

  // Pre-scan existing content for dedup IDs and determine if the subagent
  // is still active (has unmatched tool_use blocks = pending work).
  const pendingToolUseIds = new Set<string>()
  const lineOfCall = new Map<string, string>()
  let model: unknown
  let effort: string | undefined
  try {
    const stat = fs.statSync(filePath)
    if (stat.size > 0) {
      const content = fs.readFileSync(filePath, 'utf-8')
      for (const line of content.split(/\r?\n/)) {
        if (!line.trim()) continue
        try {
          const raw: unknown = JSON.parse(line.trim())
          const entry = raw as { type?: string; effort?: string; message?: { id?: string; model?: string; usage?: MessageUsage; content?: Array<{ type: string; id?: string; tool_use_id?: string }> } }
          if (raw && typeof raw === 'object' && entry.type === 'assistant') {
            model = entry.message?.model ?? model
            effort = entry.effort ?? effort
            recordUsage(session.usage ??= new Map(), agentName, entry.message)
          }
          if (raw && typeof raw === 'object' && entry.message && Array.isArray(entry.message.content)) {
            for (const block of entry.message.content) {
              if (block.type === 'tool_use' && block.id) {
                state.seenToolUseIds.add(block.id)
                pendingToolUseIds.add(block.id)
                lineOfCall.set(block.id, line)
              } else if (block.type === 'tool_result' && block.tool_use_id) {
                pendingToolUseIds.delete(block.tool_use_id)
              }
            }
          }
        } catch { /* skip unparseable subagent transcript lines */ }
      }
      state.fileSize = stat.size
    }
    state.lastWriteAt = stat.mtimeMs
  } catch (err) { log.debug('Subagent initial read failed:', err) }

  // Finished before this session was opened here: nothing to show unless it resumes
  if (session.finishedAgentIds?.has(state.agentId ?? '') || Date.now() - (state.lastWriteAt ?? Date.now()) > SILENT_AGENT_MS) {
    state.completed = true
    state.spawnEmitted = true
  }

  // Only emit spawn for subagents that are still active (have pending work)
  // AND haven't already been spawned by the transcript parser.
  if (!state.completed) {
    const alreadySpawned = session.spawnedSubagents.has(agentName)
    state.spawnEmitted = pendingToolUseIds.size > 0 || alreadySpawned
    if (pendingToolUseIds.size > 0 && !alreadySpawned) {
      session.spawnedSubagents.add(agentName)
      emitSubagentSpawn(delegate, ORCHESTRATOR_NAME, agentName, agentName, sessionId, state.agentType, state.toolUseId)
    }

    // The tail starts after this content, so report the model it already named
    if (state.spawnEmitted) {
      session.modelDetectedAgents.delete(agentName) // an earlier agent may share the name
      parser.reportModel(agentName, model, effort, sessionId)
      if (session.usage?.has(agentName)) { delegate.emitContextUpdate(agentName, session, sessionId) }
      // Calls that started before the file was found and are still running
      for (const id of pendingToolUseIds) state.seenToolUseIds.delete(id)
      for (const line of new Set([...pendingToolUseIds].map(id => lineOfCall.get(id)!))) {
        parser.processTranscriptLine(line, agentName, state.pendingToolCalls, state.seenToolUseIds, sessionId)
      }
    }
  } else {
    // No node, but what it used still counts
    parser.reportModel(agentName, model, effort, sessionId)
    if (session.usage?.has(agentName)) { delegate.emitContextUpdate(agentName, session, sessionId) }
  }

  // Watch for new content
  try {
    state.watcher = fs.watch(filePath, () => {
      readSubagentNewLines(delegate, parser, filePath, sessionId)
    })
  } catch (err) { log.debug('Subagent file watch failed:', err) }
}

export function readSubagentNewLines(
  delegate: SubagentWatcherDelegate,
  parser: TranscriptParser,
  filePath: string,
  sessionId: string,
): void {
  const session = delegate.getSession(sessionId)
  if (!session) return
  const state = session.subagentWatchers.get(filePath)
  if (!state) return

  const result = readNewFileLines(filePath, state.fileSize, state.fileTail)
  if (!result) return
  state.fileSize = result.newSize
  state.fileTail = result.tail
  state.lastWriteAt = Date.now()

  // If inline progress events are handling this subagent, skip event emission
  // from the file watcher to avoid duplicates. We still advance fileSize above
  // so that if inline progress stops (e.g. reconnection), we resume from the
  // correct position without re-emitting old events.
  if (session.inlineProgressAgents.has(state.agentName)) {
    // Still keep the session alive — the subagent is working
    delegate.resetInactivityTimer(sessionId)
    return
  }

  // Lazily emit spawn on first new content if not already emitted
  if (!state.spawnEmitted) {
    state.spawnEmitted = true
    if (!session.spawnedSubagents.has(state.agentName)) {
      session.spawnedSubagents.add(state.agentName)
      emitSubagentSpawn(delegate, ORCHESTRATOR_NAME, state.agentName, state.agentName, sessionId, state.agentType, state.toolUseId)
    }
  }

  // Node was completed but the transcript is being written again — a resumed
  // run, unless it is just the last lines of the finished one arriving late.
  // Revive it, mirroring how the orchestrator node is resurrected in
  // resetInactivityTimer. Its old node may be gone, so report the model again.
  if (state.completed && Date.now() - (state.completedAt ?? 0) > LATE_LINES_MS) {
    state.completed = false
    session.spawnedSubagents.add(state.agentName)
    emitSubagentSpawn(delegate, ORCHESTRATOR_NAME, state.agentName, state.agentName, sessionId, state.agentType, state.toolUseId)
    const model = session.modelDetectedAgents.get(state.agentName)
    session.modelDetectedAgents.delete(state.agentName)
    parser.reportModel(state.agentName, model, session.effortDetectedAgents?.get(state.agentName), sessionId)
  }

  for (const line of result.lines) {
    parser.processTranscriptLine(line, state.agentName, state.pendingToolCalls, state.seenToolUseIds, sessionId)
  }

  // The user stopped it with Esc: no notice of its end will come
  if (!state.completed && result.lines.some(isInterruption)) {
    parser.emitSubagentFinished(state.agentName, ORCHESTRATOR_NAME, '', sessionId, state)
  }

  // Permission detection for subagent tools
  handlePermissionDetection(delegate, state.agentName, state.pendingToolCalls, state, sessionId)

  // Keep main session alive while subagents are working
  delegate.resetInactivityTimer(sessionId)
}
