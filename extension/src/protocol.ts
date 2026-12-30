// Modified from Agent Flow 0.9.7 (Apache-2.0); see NOTICE.
/**
 * Message protocol between VS Code extension host and webview.
 *
 * Extension → Webview: agent events, state updates, connection status
 * Webview → Extension: user commands (inject, connect/disconnect)
 */

import type { AgentUsage, MessageUsage } from './usage'
import type { TaskLists } from './task-list'

// ─── Agent Event Types (from real agent sessions) ────────────────────────────

export type AgentEventType =
  | 'agent_spawn'
  | 'agent_complete'
  | 'agent_idle'
  | 'message'
  | 'context_update'
  | 'tasks_update'
  | 'model_detected'
  | 'tool_call_start'
  | 'tool_call_end'
  | 'subagent_dispatch'
  | 'subagent_return'
  | 'permission_requested'
  | 'error'

export interface AgentEvent {
  time: number
  type: AgentEventType
  /** tool_call_start / tool_call_end carry `toolUseId` (Claude tool_use id, Codex call_id)
   *  when the source has one, so the web view can match parallel calls to the same tool. */
  payload: Record<string, unknown>
  sessionId?: string
  /** When it really happened (ms since 1970); replayed events keep the original moment */
  at?: number
}

/** One entry of an agent's task list. */
export interface TaskItem {
  text: string
  status: 'pending' | 'in_progress' | 'completed'
}

/** A task of the project's own list, kept in a file such as docs/TASKS.md */
export interface ProjectTask {
  id?: string
  text: string
  status: TaskItem['status'] | 'blocked'
}

export interface ProjectTasks {
  /** Relative to the project's folder */
  file: string
  tasks: ProjectTask[]
}

export interface AgentResources {
  /** Percent of the whole machine */
  cpu: number
  memBytes: number
  /** The memory is that of the model loaded in Ollama */
  model?: boolean
}

/** In °C. What the machine does not report is left out. */
export interface Temperatures {
  chip?: number
  ssd?: number
  battery?: number
  /** How macOS rates it: from "serious" on, it slows the machine down */
  state?: 'normal' | 'fair' | 'serious' | 'critical'
}

export interface ResourceSample {
  machine: { cpu: number; memBytes: number; memTotalBytes: number; gpu?: number; temperatures?: Temperatures }
  /** By session id, then by agent name */
  sessions: Record<string, Record<string, AgentResources>>
}

export interface SessionInfo {
  id: string
  label: string
  status: 'active' | 'completed'
  startTime: number
  lastActivityTime: number
}

/** What to relaunch: a running command, a task of the project's file that nobody has, or else the agent itself */
export interface RelaunchTarget { sessionId: string; agent: string; toolUseId?: string; taskId?: string }

export interface WatchSettings {
  /** Relaunch without asking what got stuck */
  auto: boolean
  /** Without activity for this long, it is stuck */
  minutes: number
}

/** A running agent or command that is stuck or was relaunched before */
export interface WatchItem {
  sessionId: string
  agent: string
  /** For a command */
  toolUseId?: string
  /** For a command: its text */
  command?: string
  /** How many times it was relaunched already */
  attempt: number
  /** Without activity since then (ms since 1970); only if it is stuck */
  since?: number
  /** Already asked to end, but its session has not ended it yet */
  closing?: boolean
  /** Why it will not be relaunched by itself */
  asks?: 'delicate' | 'unseen' | 'failed' | 'many'
}

/** Something that was relaunched in the last 24 hours */
export interface RelaunchRecord {
  sessionId: string
  /** Name of the agent, text of the command or id of the task */
  name: string
  kind: 'agent' | 'command' | 'task'
  count: number
  at: number
  state: 'relaunched' | 'closed' | 'recovered'
  auto?: boolean
}

export interface WatchState { settings: WatchSettings; items: WatchItem[]; records: RelaunchRecord[] }

export interface RelaunchResult extends RelaunchTarget {
  ok: boolean
  /** What happened, to show it to the user */
  message: string
  attempt?: number
  /** It had been relaunched too many times, so it was closed for good */
  closed?: boolean
}

// ─── Extension → Webview Messages ────────────────────────────────────────────

export type ExtensionToWebviewMessage =
  | { type: 'connection-status'; status: 'connected' | 'disconnected' | 'watching'; source: string }
  | { type: 'agent-event'; event: AgentEvent }
  | { type: 'agent-event-batch'; events: AgentEvent[] }
  | { type: 'reset'; reason: string }
  | { type: 'config'; config: Partial<VisualizerConfig> }
  | { type: 'session-list'; sessions: SessionInfo[] }
  | { type: 'session-started'; session: SessionInfo }
  | { type: 'session-ended'; sessionId: string }
  | { type: 'session-updated'; sessionId: string; label: string }
  | { type: 'resources'; resources: ResourceSample }
  | { type: 'project-tasks'; tasks: ProjectTasks | null }
  | { type: 'relaunch-result'; result: RelaunchResult }
  | { type: 'watch'; watch: WatchState }

export type Language = 'es' | 'en'

export interface VisualizerConfig {
  mode: 'live' | 'replay'
  autoPlay: boolean
  disable1MContext: boolean
  language: Language
}

// ─── Webview → Extension Messages ────────────────────────────────────────────

export type WebviewToExtensionMessage =
  | { type: 'ready' }
  | { type: 'set-language'; language: Language }
  | { type: 'request-connect' }
  | { type: 'request-disconnect' }
  | { type: 'relaunch'; target: RelaunchTarget }
  | { type: 'set-watch'; settings: WatchSettings }
  | { type: 'open-file'; filePath: string; line?: number }
  | { type: 'log'; level: 'info' | 'warn' | 'error'; message: string }

// ─── Transcript Types (from Claude Code JSONL files) ─────────────────────────

export interface TranscriptEntry {
  sessionId: string
  type: string
  uuid?: string
  /** Reasoning effort of the turn (newer Claude Code versions). */
  effort?: string
  message: {
    id?: string
    role: string
    model?: string
    usage?: MessageUsage
    content: Array<TranscriptContentBlock> | string
  }
}

export interface ToolUseBlock {
  type: 'tool_use'
  name: string
  id: string
  input: Record<string, unknown>
}

export interface ToolResultBlock {
  type: 'tool_result'
  tool_use_id: string
  content: string | Array<{ text?: string; type?: string }>
}

export interface ThinkingBlock {
  type: 'thinking'
  thinking: string
}

export interface TextBlock {
  type: 'text'
  text: string
}

export type TranscriptContentBlock =
  | ToolUseBlock
  | ToolResultBlock
  | ThinkingBlock
  | TextBlock
  | { type: string; [key: string]: unknown }

// ─── Shared Helpers ─────────────────────────────────────────────────────────

/** Minimal emitter interface used by {@link emitSubagentSpawn}. */
export interface AgentEventEmitter {
  emit(event: AgentEvent, sessionId?: string): void
  elapsed(sessionId?: string): number
}

/**
 * Emit the paired subagent_dispatch + agent_spawn events.
 *
 * This two-event sequence is required every time a subagent is spawned and was
 * previously duplicated in SessionWatcher and TranscriptParser.
 */
export function emitSubagentSpawn(
  emitter: AgentEventEmitter,
  parent: string,
  child: string,
  task: string,
  sessionId?: string,
  agentType?: string,
  /** Call that launched it, so the view can pair both */
  parentToolUseId?: string,
): void {
  emitter.emit({
    time: emitter.elapsed(sessionId),
    type: 'subagent_dispatch',
    payload: { parent, child, task },
  }, sessionId)
  emitter.emit({
    time: emitter.elapsed(sessionId),
    type: 'agent_spawn',
    payload: { name: child, parent, task, ...(agentType ? { agentType } : {}), ...(parentToolUseId ? { parentToolUseId } : {}) },
  }, sessionId)
}

// ─── Shared Internal Types ───────────────────────────────────────────────────

/** A tool call that has started but not yet received its result */
export interface PendingToolCall {
  name: string
  args: string
  filePath?: string
  startTime: number
}

// ─── Session Types ──────────────────────────────────────────────────────────

export interface SubagentState {
  watcher: import('fs').FSWatcher | null
  fileSize: number
  /** Incomplete trailing JSONL record carried between reads. */
  fileTail: string
  agentName: string
  /** Id in its transcript's file name */
  agentId?: string
  /** Agent definition it runs (e.g. "dt-revisor"), from its meta file. */
  agentType?: string
  /** Call that launched it (from .meta.json) */
  toolUseId?: string
  pendingToolCalls: Map<string, PendingToolCall>
  seenToolUseIds: Set<string>
  permissionTimer: NodeJS.Timeout | null
  permissionEmitted: boolean
  spawnEmitted: boolean
  /** Node has been completed. Cleared if the agent is resumed. */
  completed: boolean
  completedAt?: number
  /** When its transcript last grew */
  lastWriteAt?: number
}

/** State tracked for a single watched Claude Code session */
export interface WatchedSession {
  sessionId: string
  filePath: string
  fileWatcher: import('fs').FSWatcher | null
  pollTimer: NodeJS.Timeout | null
  fileSize: number
  /** Incomplete trailing JSONL record carried between reads. */
  fileTail: string
  sessionStartTime: number
  pendingToolCalls: Map<string, PendingToolCall>
  seenToolUseIds: Set<string>
  seenMessageHashes: Set<string>
  sessionDetected: boolean
  sessionCompleted: boolean
  lastActivityTime: number
  inactivityTimer: NodeJS.Timeout | null
  subagentWatchers: Map<string, SubagentState>
  /** Names of subagents already spawned (by transcript parser or file watcher) — prevents duplicate spawns */
  spawnedSubagents: Set<string>
  /** Ids of the subagents that had finished before the session was opened here */
  finishedAgentIds?: Set<string>
  /** Subagent names currently receiving inline progress events — file watcher skips these */
  inlineProgressAgents: Set<string>
  subagentsDirWatcher: import('fs').FSWatcher | null
  subagentsDir: string | null
  label: string
  labelSet: boolean
  /** The user named the session, which wins over the name Claude gives it */
  namedByUser?: boolean
  model: string | null
  /** Maps agent names to their last emitted model ID — re-emits on model change */
  modelDetectedAgents: Map<string, string>
  /** Maps agent names to their last emitted reasoning effort */
  effortDetectedAgents?: Map<string, string>
  /** Real token usage and cost by agent name */
  usage?: Map<string, AgentUsage>
  /** Task lists by agent name */
  tasks?: TaskLists
  /** Main agent's effort, read while pre-scanning the transcript */
  effort?: string
  permissionTimer: NodeJS.Timeout | null
  permissionEmitted: boolean
  contextBreakdown: {
    systemPrompt: number
    userMessages: number
    toolResults: number
    reasoning: number
    subagentResults: number
  }
}

// ─── Claude Settings Types ──────────────────────────────────────────────────

export interface ClaudeHookDef {
  type?: string
  url?: string
  command?: string
  timeout?: number
}

export interface ClaudeHookEntry {
  hooks?: ClaudeHookDef[]
}

