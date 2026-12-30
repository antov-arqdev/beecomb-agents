// Modified from Agent Flow 0.9.7 (Apache-2.0); see NOTICE.
import { t } from './i18n'
import { CLAUDE_FAMILY_ALTERNATION } from './canvas-constants'

/** Convert a 0–1 alpha value to a two-character hex string (e.g. 0.5 → '80') */
export function alphaHex(alpha: number): string {
  return Math.floor(alpha * 255).toString(16).padStart(2, '0')
}

/** Format a token count for display (e.g. 128500 → '128k') */
export function formatTokens(tokens: number): string {
  return `${Math.floor(tokens / 1000)}k`
}

/** Truncate a file path to the last N segments (e.g. '/a/b/c/d.ts' → 'b/c/d.ts') */
export function truncatePath(path: string, segments = 3): string {
  return path.split('/').slice(-segments).join('/')
}

const PROVIDER_PREFIX = /^(?:[a-z]+\.anthropic\.|ollama\/)/i
const VERSION_SUFFIX = /-v\d+:\d+$/i
const DATE_STAMP = /-\d{8}(?=$|-)/

const CLAUDE_NEW = new RegExp(`claude-(${CLAUDE_FAMILY_ALTERNATION})-(\\d+)(?:-(\\d+))?`, 'i')
const CLAUDE_LEGACY = new RegExp(`claude-(\\d+)(?:-(\\d+))?-(${CLAUDE_FAMILY_ALTERNATION})`, 'i')
const GPT = /gpt-(\S+?)(?:-\d{4}-\d{2}-\d{2})?$/i

function claudeLabel(family: string, major: string, minor?: string): string {
  const name = family[0].toUpperCase() + family.slice(1).toLowerCase()
  return minor ? `${name} ${major}.${minor}` : `${name} ${major}`
}

/** Name of a local model without one of its own (external-agents.ts) */
const LOCAL_AGENT = 'Desarrollador local'

const EFFORTS: Record<string, string> = { low: 'bajo', medium: 'medio', high: 'alto', xhigh: 'muy alto', max: 'máximo' }

/** Title of an agent's node. */
export function agentTitle(agent: { name: string; label?: string; isMain?: boolean }): string {
  return agent.label === LOCAL_AGENT ? t(LOCAL_AGENT) : agent.label ?? (agent.isMain ? t('Orquestador') : agent.name)
}

/** Token count with one decimal, e.g. 65536 → "65.5k", 1000000 → "1M". */
export function formatTokensShort(tokens: number): string {
  const [value, unit] = tokens >= 999_950 ? [tokens / 1_000_000, 'M'] : [tokens / 1000, 'k']
  return `${Number(value.toFixed(1))}${unit}`
}

/** Lines under an agent's title, e.g. ["Sonnet 5.6", "Esfuerzo: medio"]. */
export function agentModelLines(agent: { model?: string; effort?: string }): string[] {
  if (!agent.model) return []
  return [formatModelName(agent.model), ...(agent.effort ? [`${t('Esfuerzo')}: ${t(EFFORTS[agent.effort] ?? agent.effort)}`] : [])]
}

/** Format a raw model ID for display (e.g. 'claude-opus-4-6-20250514' → 'Opus 4.6'). */
export function formatModelName(model: string): string {
  const base = model
    .replace(PROVIDER_PREFIX, '')
    .replace(VERSION_SUFFIX, '')
    .replace(DATE_STAMP, '')

  const m = base.match(CLAUDE_NEW)
  if (m) return claudeLabel(m[1], m[2], m[3])

  const legacy = base.match(CLAUDE_LEGACY)
  if (legacy) return claudeLabel(legacy[3], legacy[1], legacy[2])

  const gpt = base.match(GPT)
  if (gpt) return `GPT-${gpt[1]}`

  return base
}
