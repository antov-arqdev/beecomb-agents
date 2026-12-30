// Part of Beecomb Agents (Apache-2.0); see NOTICE.
/**
 * Agents that run outside Claude Code but were launched by it, e.g. a local
 * model started with `opencode run` from a Bash tool call.
 *
 * The OpenCode plugin reports them with hook-shaped payloads that carry an
 * `external` field. This linker pairs each one with the Bash call that launched
 * it, so it renders as a child node in that Claude session's graph instead of
 * in a tab of its own. Runs nobody delegated keep their own session.
 */

import * as path from 'path'

const DELEGATION_COMMAND_RE = /\bopencode\s+(?:[^|;&\n]*\s)?run\b/
/** A background launch returns before OpenCode has started its session. */
const GRACE_AFTER_CALL_MS = 15_000
const DELEGATION_MAX_AGE_MS = 60 * 60 * 1000
const DEFAULT_NAME = 'Desarrollador local'
const DEFAULT_OPENCODE_AGENT = 'build'

export interface ExternalInfo {
  runtime?: string
  model?: string
  /** Family its local server reports, e.g. "qwen35moe" */
  family?: string
  effort?: string
  agent?: string
  /** Name of its session */
  title?: string
  contextMax?: number
}

export interface ExternalLink {
  /** Session whose graph shows the agent. */
  sessionId: string
  name: string
  /** Bash call that launched it; undefined when nobody delegated the run. */
  toolUseId?: string
}

interface Delegation {
  sessionId: string
  toolUseId: string
  cwd: string
  expiresAt: number
  running: boolean
  claims: number
}

function related(a: string, b: string): boolean {
  const from = path.resolve(a)
  const to = path.resolve(b)
  return from === to || from.startsWith(to + path.sep) || to.startsWith(from + path.sep)
}

export class ExternalAgentLinker {
  private delegations: Delegation[] = []
  private links = new Map<string, ExternalLink>()

  constructor(private readonly now: () => number = Date.now) {}

  /** Remember a Claude Bash call that launches OpenCode. */
  callStarted(sessionId: string, toolUseId: string | undefined, command: unknown, cwd: string | undefined): void {
    if (!toolUseId || !cwd || typeof command !== 'string' || !DELEGATION_COMMAND_RE.test(command)) return
    this.delegations.push({
      sessionId, toolUseId, cwd, running: true, claims: 0,
      expiresAt: this.now() + DELEGATION_MAX_AGE_MS,
    })
  }

  callEnded(toolUseId: string | undefined): void {
    const delegation = this.delegations.find(d => d.toolUseId === toolUseId)
    if (!delegation) return
    delegation.running = false
    delegation.expiresAt = this.now() + GRACE_AFTER_CALL_MS
  }

  get(externalId: string): ExternalLink | undefined {
    return this.links.get(externalId)
  }

  open(externalId: string, cwd: string | undefined, info: ExternalInfo): ExternalLink {
    const known = this.links.get(externalId)
    if (known) return known
    const delegation = this.claim(cwd)
    const sessionId = delegation?.sessionId ?? externalId
    const link: ExternalLink = { sessionId, name: this.freeName(sessionId, info), toolUseId: delegation?.toolUseId }
    this.links.set(externalId, link)
    return link
  }

  close(externalId: string): void {
    this.links.delete(externalId)
  }

  /** Oldest call still without an agent; otherwise the latest one still running
   *  (one Bash call may launch OpenCode several times). */
  private claim(cwd: string | undefined): Delegation | undefined {
    this.delegations = this.delegations.filter(d => d.expiresAt > this.now())
    if (!cwd) return undefined
    const candidates = this.delegations.filter(d => related(d.cwd, cwd))
    const match = candidates.find(d => d.claims === 0) ?? candidates.filter(d => d.running).pop()
    if (match) match.claims += 1
    return match
  }

  private freeName(sessionId: string, info: ExternalInfo): string {
    const base = info.agent && info.agent !== DEFAULT_OPENCODE_AGENT ? info.agent : DEFAULT_NAME
    const used = new Set([...this.links.values()].filter(l => l.sessionId === sessionId).map(l => l.name))
    let name = base
    for (let i = 2; used.has(name); i++) name = `${base} ${i}`
    return name
  }
}
