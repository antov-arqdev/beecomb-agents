// Part of Beecomb Agents (Apache-2.0); see NOTICE.
/** What each agent is doing, in plain words: what it says and, summed up, the
 *  tools it uses. Prompts, reasoning and tool output are left out. */
import { t } from './i18n'
import type { ConversationMessage } from '@/hooks/simulation/types'

export interface ActivityEntry {
  id: string
  agentId: string
  kind: 'says' | 'does'
  /** What it says, or its latest action */
  text: string
  time: number
  /** Actions summed up in this entry */
  count: number
  isRunning: boolean
}

const VERBS: Record<string, string> = {
  Bash: 'Ejecuta', Read: 'Lee', Edit: 'Edita', MultiEdit: 'Edita', NotebookEdit: 'Edita', Write: 'Crea', Grep: 'Busca', Glob: 'Busca',
  Agent: 'Encarga', Task: 'Encarga', WebFetch: 'Consulta', WebSearch: 'Busca en la web', TodoWrite: 'Actualiza sus tareas',
  'Esperando al modelo': 'Espera al modelo', 'Generando respuesta': 'Escribe su respuesta',
}
/** These say it all by themselves */
const COMPLETE = new Set(['TodoWrite', 'Esperando al modelo', 'Generando respuesta'])

export function actionText({ toolName = '', content, inputData }: Pick<ConversationMessage, 'toolName' | 'content' | 'inputData'>): string {
  const verb = VERBS[toolName] ? t(VERBS[toolName]) : t('Usa {tool}', { tool: toolName.split('__').pop()?.replace(/_/g, ' ') || t('una herramienta') })
  if (COMPLETE.has(toolName)) return verb
  const described = inputData?.description
  const detail = typeof described === 'string' && described ? described : content.replace(`> ${toolName}`, '').trim()
  return detail ? `${verb}: ${detail.replace(/\s+/g, ' ')}` : verb
}

function agentActivity(agentId: string, messages: readonly ConversationMessage[]): ActivityEntry[] {
  const entries: ActivityEntry[] = []
  let running = 0
  for (const message of messages) {
    const last = entries[entries.length - 1]
    if (message.type === 'assistant') {
      const text = message.content.replace(/\*\*|`/g, '').trim()
      if (!text || (last?.kind === 'says' && last.text === text)) continue
      entries.push({ id: message.id, agentId, kind: 'says', text, time: message.timestamp, count: 0, isRunning: false })
    } else if (message.type === 'tool_call') {
      running++
      const text = actionText(message)
      if (last?.kind === 'does') Object.assign(last, { text, time: message.timestamp, count: last.count + 1 })
      else entries.push({ id: message.id, agentId, kind: 'does', text, time: message.timestamp, count: 1, isRunning: false })
    } else if (message.type === 'tool_result') {
      running = Math.max(0, running - 1)
    }
  }
  const latest = entries.findLast(e => e.kind === 'does')
  if (latest) latest.isRunning = running > 0
  return entries
}

/** Entries of every agent, or of one, oldest first. */
export function activityFeed(conversations: ReadonlyMap<string, readonly ConversationMessage[]>, only?: string): ActivityEntry[] {
  return [...conversations]
    .filter(([id]) => !only || id === only)
    .flatMap(([id, messages]) => agentActivity(id, messages))
    .sort((a, b) => a.time - b.time)
}
