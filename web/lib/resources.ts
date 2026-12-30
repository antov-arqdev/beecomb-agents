// Part of Beecomb Agents (Apache-2.0); see NOTICE.
import type { Agent } from './agent-types'
import type { AgentResources } from './bridge-types'
import { t } from './i18n'
import { isLocalModel } from './model-brands'

/** "0.4 GB", "21.1 GB", "48 GB" */
export function formatGB(bytes: number): string {
  return `${Number((bytes / 1024 ** 3).toFixed(1))} GB`
}

/** Line with what an agent uses. Claude's agents share the main one's process,
 *  so only the commands they have running can be told apart. */
export function resourcesLine(
  agent: Pick<Agent, 'isMain' | 'model' | 'state'>, own: AgentResources | undefined, isMeasured: boolean,
): string | undefined {
  if (own) return `RAM: ${formatGB(own.memBytes)} · CPU: ${Number(own.cpu.toFixed(1))}%`
  if (!isMeasured || agent.state === 'complete') return undefined
  if (agent.model && isLocalModel(agent.model)) return t('RAM: modelo sin cargar')
  return agent.isMain ? undefined : t('RAM: compartida con Claude')
}
