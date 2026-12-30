// Modified from Agent Flow 0.9.7 (Apache-2.0); see NOTICE.
/**
 * Shared types for the VS Code bridge protocol.
 *
 * These types mirror extension/src/protocol.ts and are kept separate
 * to avoid cross-project imports. When updating these, also update
 * the canonical definitions in extension/src/protocol.ts.
 */

export interface AgentEvent {
  time: number
  type: string
  payload: Record<string, unknown>
  sessionId?: string
  /** When it really happened (ms since 1970) */
  at?: number
}

/** See extension/src/protocol.ts */
export interface RelaunchTarget { sessionId: string; agent: string; toolUseId?: string; taskId?: string }
export interface RelaunchResult extends RelaunchTarget { ok: boolean; message: string; attempt?: number; closed?: boolean }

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

export interface SessionInfo {
  id: string
  label: string
  status: 'active' | 'completed'
  startTime: number
  lastActivityTime: number
}

export type ConnectionStatus = 'connected' | 'disconnected' | 'watching'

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
