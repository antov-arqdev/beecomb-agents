// Part of Beecomb Agents (Apache-2.0); see NOTICE.
/** Groups of agents by the kind of work they do. Each one grows in its own
 *  direction from the orchestrator. Angles in degrees, clockwise from the right. */

export type AgentRole = 'arquitectura' | 'implementacion' | 'pruebas' | 'revision' | 'diagnostico' | 'otros'

export const AGENT_ROLES: Record<AgentRole, { label: string; color: string; angle: number }> = {
  arquitectura: { label: 'Arquitectura', color: '#c653ff', angle: 210 },
  implementacion: { label: 'Implementación', color: '#ff9100', angle: 330 },
  pruebas: { label: 'Pruebas', color: '#8cff00', angle: 30 },
  revision: { label: 'Revisión y seguridad', color: '#ff4d8d', angle: 150 },
  diagnostico: { label: 'Diagnóstico', color: '#ffe600', angle: 90 },
  otros: { label: 'Otros', color: '#3d9bff', angle: 270 },
}

/** First match wins, so the most specific kinds of work go first. */
const ROLE_PATTERNS: ReadonlyArray<{ pattern: RegExp; role: AgentRole }> = [
  { pattern: /diagn[oó]s|debug|depura/, role: 'diagnostico' },
  { pattern: /segur|secur|revis|review|audit/, role: 'revision' },
  { pattern: /(?:^|[^a-z])qa(?:$|[^a-z])|test|prueba/, role: 'pruebas' },
  { pattern: /arquitect|architect|dise[ñn]|design|(?:^|[^a-z])plan/, role: 'arquitectura' },
  { pattern: /desarroll|develop|implement|(?:^|[^a-z])impl(?:$|[^a-z])|integra|program|coder|frontend|backend/, role: 'implementacion' },
]

/** Agent types that say nothing about the work: go by the description instead. */
const GENERIC_TYPES = new Set(['general-purpose', 'claude', 'fork', 'subagent'])

/** Role of an agent from its type, or else from its description. Local models
 *  launched from Claude Code are the ones that write the code. */
export function agentRole(agent: { name: string; label?: string; external?: boolean }): AgentRole {
  const isTyped = agent.label && !agent.external && !GENERIC_TYPES.has(agent.label)
  const text = isTyped ? agent.label : `${agent.label ?? ''} ${agent.name}`
  const match = ROLE_PATTERNS.find(({ pattern }) => pattern.test((text ?? '').toLowerCase()))
  if (match) return match.role
  return agent.external ? 'implementacion' : 'otros'
}
