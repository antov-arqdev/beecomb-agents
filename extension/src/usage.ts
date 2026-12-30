// Part of Beecomb Agents (Apache-2.0); see NOTICE.
/**
 * Real token usage and cost per agent, read from the `usage` block that Claude
 * Code stores with every response.
 *
 * USD per million tokens, from https://platform.claude.com/docs/en/about-claude/pricing
 * (checked 2026-12-28). With a subscription this is the API-equivalent cost.
 */

interface Price { input: number; output: number; cacheRead: number }

const PRICES: ReadonlyArray<{ pattern: RegExp; price: Price }> = [
  { pattern: /(?:fable|mythos)-5-2/, price: { input: 8, output: 40, cacheRead: 0.2 } },
  { pattern: /(?:fable|mythos)-5-1/, price: { input: 10, output: 50, cacheRead: 0.25 } },
  { pattern: /(?:fable|mythos)-5/, price: { input: 10, output: 50, cacheRead: 1 } },
  { pattern: /opus-5-[56]/, price: { input: 4, output: 20, cacheRead: 0.2 } },
  { pattern: /opus-(?:5|4-[5-8])(?!\d)/, price: { input: 5, output: 25, cacheRead: 0.5 } },
  { pattern: /opus-4/, price: { input: 15, output: 75, cacheRead: 1.5 } },
  { pattern: /sonnet-5-[56]/, price: { input: 2, output: 10, cacheRead: 0.1 } },
  { pattern: /sonnet-5/, price: { input: 2, output: 10, cacheRead: 0.2 } },
  { pattern: /sonnet-4/, price: { input: 3, output: 15, cacheRead: 0.3 } },
  { pattern: /haiku-4-5/, price: { input: 1, output: 5, cacheRead: 0.1 } },
]
const HAIKU_5_5 = /haiku-5-5/
const HAIKU_LONG_PROMPT = 100_000
const HAIKU_SHORT: Price = { input: 0.1, output: 0.5, cacheRead: 0.01 }
const HAIKU_LONG: Price = { input: 0.5, output: 2.5, cacheRead: 0.05 }

const CACHE_WRITE_5M = 1.25
const CACHE_WRITE_1H = 2
const FAST_MODE = 2

export interface MessageUsage {
  input_tokens?: number
  output_tokens?: number
  cache_read_input_tokens?: number
  cache_creation_input_tokens?: number
  cache_creation?: { ephemeral_1h_input_tokens?: number }
  speed?: string
}

export interface AgentUsage {
  /** Tokens in the context window after the last response. */
  contextTokens: number
  /** Undefined when a model without a known price was used. */
  costUsd: number | undefined
  /** Claude Code writes one line per content block, all with the same usage. */
  byMessage: Map<string, number | undefined>
}

function promptTokens(u: MessageUsage): number {
  return (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0)
}

function priceOf(model: string, prompt: number): Price | undefined {
  if (HAIKU_5_5.test(model)) return prompt > HAIKU_LONG_PROMPT ? HAIKU_LONG : HAIKU_SHORT
  return PRICES.find(({ pattern }) => pattern.test(model))?.price
}

export function messageCost(model: string, u: MessageUsage): number | undefined {
  const price = priceOf(model, promptTokens(u))
  if (!price) return undefined
  const writes = u.cache_creation_input_tokens ?? 0
  const writes1h = Math.min(u.cache_creation?.ephemeral_1h_input_tokens ?? 0, writes)
  const inputUnits = (u.input_tokens ?? 0) + (writes - writes1h) * CACHE_WRITE_5M + writes1h * CACHE_WRITE_1H
  const usd = (inputUnits * price.input + (u.cache_read_input_tokens ?? 0) * price.cacheRead + (u.output_tokens ?? 0) * price.output) / 1_000_000
  return u.speed === 'fast' ? usd * FAST_MODE : usd
}

/** Add one response to an agent's usage. Repeated lines of a response replace it. */
export function recordUsage(
  usages: Map<string, AgentUsage>, agentName: string,
  message: { id?: string; model?: string; usage?: MessageUsage } | undefined,
): boolean {
  if (!message?.id || !message.model || !message.usage) return false
  const total = promptTokens(message.usage) + (message.usage.output_tokens ?? 0)
  if (total === 0) return false
  const usage = usages.get(agentName) ?? { contextTokens: 0, costUsd: 0, byMessage: new Map() }
  usage.contextTokens = total
  usage.byMessage.set(message.id, messageCost(message.model, message.usage))
  const costs = [...usage.byMessage.values()]
  usage.costUsd = costs.some(c => c === undefined) ? undefined : costs.reduce<number>((sum, c) => sum + (c ?? 0), 0)
  usages.set(agentName, usage)
  return true
}

/** Payload of a context_update: real usage when known, else the estimate. */
export function contextPayload(
  agentName: string, usage: AgentUsage | undefined, estimate: Record<string, number>,
): Record<string, unknown> {
  const estimated = Object.values(estimate).reduce((a, b) => a + b, 0)
  if (!usage) return { agent: agentName, tokens: estimated, breakdown: { ...estimate } }
  const scale = estimated > 0 ? usage.contextTokens / estimated : 0
  const breakdown = Object.fromEntries(Object.entries(estimate).map(([k, v]) => [k, Math.round(v * scale)]))
  return { agent: agentName, tokens: usage.contextTokens, breakdown, ...(usage.costUsd !== undefined ? { costUsd: usage.costUsd } : {}) }
}
