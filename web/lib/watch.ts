// Part of Beecomb Agents (Apache-2.0); see NOTICE.
/** What is stuck or was relaunched, as the panel tells it. */
import type { Agent, ToolCallNode } from './agent-types'
import type { RelaunchRecord, WatchItem } from './bridge-types'
import { t } from './i18n'
import { formatElapsed } from './tool-progress'

export const MAX_ATTEMPTS = 3
export const WATCH_MINUTES = [2, 5, 10]

export function watchOfCall(items: readonly WatchItem[], call: Pick<ToolCallNode, 'toolUseId'> | undefined): WatchItem | undefined {
  return call?.toolUseId ? items.find(i => i.toolUseId === call.toolUseId) : undefined
}

/** A local model is watched through the command that launched it. */
export function watchOfAgent(items: readonly WatchItem[], agent: Agent): WatchItem | undefined {
  if (agent.isMain || agent.state === 'complete') return undefined
  return items.find(i => !i.toolUseId && i.agent === agent.id) ?? watchOfCall(items, { toolUseId: agent.launchedBy })
}

export function attemptText(item: Pick<WatchItem, 'attempt'>): string | undefined {
  if (!item.attempt) return undefined
  return item.attempt > MAX_ATTEMPTS ? t('Cerrado tras 3 intentos') : t('Intento {n} de 3', { n: item.attempt })
}

/** The short line for its hexagon. */
export function watchLine(item: WatchItem, now: number): { text: string; isStuck: boolean } | undefined {
  if (item.closing) return { text: t('Cerrándose…'), isStuck: true }
  const attempt = attemptText(item)
  if (item.since === undefined) return attempt ? { text: attempt, isStuck: false } : undefined
  return { text: t('Sin respuesta · {time}', { time: formatElapsed(now - item.since) }), isStuck: true }
}

/** What happens next with something stuck. */
export function whatNext(item: WatchItem, isAuto: boolean): string | undefined {
  if (item.closing) return t('Se le pidió terminar. Si no se cierra, pulsa Esc en su sesión.')
  if (item.since === undefined) return undefined
  if (!isAuto) return t('Relánzalo tú: el relanzamiento automático está apagado.')
  switch (item.asks) {
    case 'delicate': return t('No se relanza solo: pudo quedar a medias algo que no conviene repetir.')
    case 'unseen': return t('No se relanza solo: ya estaba así al abrir Beecomb Agents.')
    case 'many': return t('No se relanza solo: esta sesión se bloqueó demasiadas veces en una hora.')
    case 'failed': return t('No se pudo relanzar solo; se intentará de nuevo.')
    default: return t('Se relanzará solo en breve.')
  }
}

export function recordText({ state, count }: Pick<RelaunchRecord, 'state' | 'count'>): string {
  if (state === 'closed') return t('Cerrado tras 3 intentos')
  return state === 'recovered' ? t('Terminó bien en el intento {n}', { n: count }) : t('Intento {n} de 3', { n: count })
}
