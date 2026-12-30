// Part of Beecomb Agents (Apache-2.0); see NOTICE.
/** What a tool call's cell says about it: what it does, for how long and whether it moves on. */
import type { Agent, ToolCallNode } from './agent-types'
import type { WatchItem } from './bridge-types'
import { plural, t } from './i18n'
import { formatTokensShort } from './utils'
import { attemptText, watchLine } from './watch'

/** Without news for this long it is worth saying. Whether it is stuck comes in `watch` */
export const QUIET_MS = 60_000

export type ProgressTone = 'text' | 'dim' | 'running' | 'done' | 'warning' | 'error'
export interface ProgressLine { text: string; tone: ProgressTone; /** Lines it may take */ max?: number }
export interface ToolProgress { title: string; lines: ProgressLine[]; status: ProgressLine }

export function isAgentCall({ toolName }: Pick<ToolCallNode, 'toolName'>): boolean {
  return toolName === 'Agent' || toolName === 'Task'
}

/** "0:42", "12:05", "1 h 04 min" */
export function formatElapsed(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  const minutes = Math.floor(seconds / 60)
  return minutes >= 60
    ? `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')} min`
    : `${minutes}:${String(seconds % 60).padStart(2, '0')}`
}

/** What an Edit or a Write changes, in lines */
function changedLines({ inputData }: ToolCallNode): string | undefined {
  const { added = 0, removed = 0 } = (inputData?.lines ?? {}) as { added?: number; removed?: number }
  if (removed) return t('+{added} −{removed} líneas', { added, removed })
  return added ? plural(added, 'línea nueva', 'líneas nuevas') : undefined
}

function status(tool: ToolCallNode, now: number): ProgressLine {
  const elapsed = tool.startedAt === undefined ? undefined : (tool.endedAt ?? now) - tool.startedAt
  if (tool.state === 'running') return { text: elapsed === undefined ? t('En curso') : t('En curso · {time}', { time: formatElapsed(elapsed) }), tone: 'running' }
  const time = elapsed !== undefined && elapsed >= 1000 ? formatElapsed(elapsed) : undefined
  return tool.state === 'error'
    ? { text: time ? t('Falló en {time}', { time }) : t('Falló'), tone: 'error' }
    : { text: time ? t('Listo en {time}', { time }) : t('Listo'), tone: 'done' }
}

/** What the agent does right now. */
function currentStep(agent: Agent, calls: Iterable<ToolCallNode>): string {
  let last: ToolCallNode | undefined
  for (const call of calls) {
    if (call.agentId === agent.id && call.state === 'running' && (!last || (call.startedAt ?? 0) >= (last.startedAt ?? 0))) last = call
  }
  if (last) return `▸ ${t(last.toolName)}: ${last.args}`
  const said = agent.messageBubbles.findLast(b => b.role === 'assistant')?.text
  return said ? `“${said.replace(/[*`#]/g, '')}”` : `▸ ${t('Pensando')}`
}

/** How long since it did something, once that is long enough to say it. */
function quiet(agent: Agent, now: number): ProgressLine | undefined {
  const idle = agent.lastActiveAt === undefined ? 0 : now - agent.lastActiveAt
  if (idle < QUIET_MS) return undefined
  return { text: t('Sin novedades hace {time}', { time: formatElapsed(idle) }), tone: 'warning' }
}

/** `child` is the agent that the call launched, while it is on view; `watch`, what is known of either if it got stuck. */
export function toolProgress(tool: ToolCallNode, child: Agent | undefined, calls: Iterable<ToolCallNode>, now: number, watch?: WatchItem): ToolProgress {
  const known = watch && tool.state === 'running' ? watchLine(watch, now) : undefined
  const stuck: ProgressLine | undefined = known?.isStuck ? { text: known.text, tone: 'error' } : undefined
  const attempt: ProgressLine[] = watch?.attempt && attemptText(watch) ? [{ text: attemptText(watch)!, tone: 'warning' }] : []
  const what: ProgressLine = { text: tool.args || '', tone: 'text', max: 2 }
  // A local model is launched with a command
  if (isAgentCall(tool) || child) {
    const type = tool.inputData?.subagent_type
    const title = (child?.label && t(child.label)) ?? (typeof type === 'string' && type ? type : t('Agente'))
    if (!child || tool.state !== 'running') return { title, lines: [what], status: status(tool, now) }
    const waiting = child.state === 'waiting_permission'
    return {
      title,
      lines: [
        what,
        { text: currentStep(child, calls), tone: 'running', max: 2 },
        { text: `${plural(child.toolCalls, 'acción', 'acciones')} · ${formatTokensShort(child.tokensUsed)} tokens`, tone: 'dim' },
        ...attempt,
      ],
      status: stuck ?? (waiting ? { text: t('Espera tu permiso'), tone: 'warning' } : quiet(child, now) ?? status(tool, now)),
    }
  }
  const lines = [what]
  const changed = changedLines(tool)
  if (changed) lines.push({ text: changed, tone: 'dim' })
  if (tool.state === 'error') lines.push({ text: tool.errorMessage || tool.result || '', tone: 'error', max: 2 })
  // The end of an output is what tells how it went
  else if (tool.toolName === 'Bash' && tool.result) lines.push({ text: tool.result.trim().split('\n').at(-1) ?? '', tone: 'dim' })
  return { title: t(tool.toolName), lines: [...lines.filter(l => l.text), ...attempt], status: stuck ?? status(tool, now) }
}
