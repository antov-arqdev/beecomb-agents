// Part of Beecomb Agents (Apache-2.0); see NOTICE.
import { t, useLanguage } from '@/lib/i18n'
import { useEffect, useMemo, useState } from 'react'
import type { Agent, ToolCallNode } from '@/lib/agent-types'
import type { ProjectTasks, RelaunchRecord, RelaunchResult, RelaunchTarget, TaskItem, WatchItem } from '@/lib/bridge-types'
import { COLORS } from '@/lib/colors'
import { forAgent } from '@/lib/relaunch'
import { taskAgents } from '@/lib/task-agents'
import { agentRows, projectRows, type TaskRow } from '@/lib/task-rows'
import { agentTitle } from '@/lib/utils'
import { attemptText, watchLine, watchOfAgent } from '@/lib/watch'
import { BottomPanel, BOTTOM_PANEL } from './bottom-panel'
import { ProgressBar } from './shared-ui'

const STATUS: Record<TaskRow['status'], { label: string; mark: string; color: string }> = {
  in_progress: { label: 'En curso', mark: '▶', color: COLORS.tool },
  pending: { label: 'Pendiente', mark: '○', color: COLORS.idle },
  blocked: { label: 'Bloqueada', mark: '■', color: COLORS.error },
  completed: { label: 'Hecha', mark: '✓', color: COLORS.complete },
}

type Source = 'project' | 'agents'

interface TaskPanelProps {
  project: ProjectTasks | null
  tasks: Map<string, TaskItem[]>
  agents: Map<string, Agent>
  toolCalls: Map<string, ToolCallNode>
  /** What is stuck or was relaunched in this session */
  watch: readonly WatchItem[]
  records: readonly RelaunchRecord[]
  onRelaunch: (target: Omit<RelaunchTarget, 'sessionId'>) => Promise<RelaunchResult>
  onClose: () => void
}

const AGENT_WIDTH = 118
const STATUS_WIDTH = 168
const ACTION_WIDTH = 74
const ANSWER_MS = 10_000

/** The project's task file as a table, or the lists that the agents keep. */
export function TaskPanel({ project, tasks, agents, toolCalls, watch, records, onRelaunch, onClose }: TaskPanelProps) {
  const [chosen, setChosen] = useState<Source>('project')
  const language = useLanguage()
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the names of agents depend on the language
  const ofProject = useMemo(() => projectRows(project?.tasks ?? []), [project])
  const ofAgents = useMemo(() => agentRows(tasks, agents), [tasks, agents, language])
  const source: Source = ofProject.length === 0 ? 'agents' : ofAgents.length === 0 ? 'project' : chosen
  const rows = source === 'project' ? ofProject : ofAgents
  const isProject = source === 'project'
  const having = isProject ? taskAgents(rows.filter(r => r.id && r.status !== 'completed').map(r => r.id!), agents, toolCalls) : new Map<string, Agent>()
  const [asking, setAsking] = useState<string>()
  const [answer, setAnswer] = useState<{ ok: boolean; message: string; attempt?: number }>()
  useEffect(() => {
    if (!answer) return
    const timer = setTimeout(() => setAnswer(undefined), ANSWER_MS)
    return () => clearTimeout(timer)
  }, [answer])
  const send = async (target: Omit<RelaunchTarget, 'sessionId'>) => {
    setAsking(undefined)
    setAnswer(await onRelaunch(target))
  }
  const done = rows.filter(r => r.status === 'completed').length
  const cell = 'truncate px-2'

  return (
    <BottomPanel
      title={t('TAREAS')} onClose={onClose}
      summary={
        <>
          <span className="shrink-0" style={{ color: COLORS.textMuted }} title={source === 'project' && project ? t('Tareas hechas según {file}', { file: project.file }) : t('Tareas hechas')}>{t('{done} de {total}', { done, total: rows.length })}</span>
          <div className="flex-1 min-w-0"><ProgressBar percent={rows.length ? (done / rows.length) * 100 : 0} color={COLORS.complete} /></div>
          {ofProject.length > 0 && ofAgents.length > 0 && (
            <div className="shrink-0 flex">
              {(['project', 'agents'] as const).map(s => (
                <button
                  key={s} type="button" onClick={() => setChosen(s)} aria-pressed={source === s} className="px-1.5 rounded cursor-pointer"
                  style={{ background: source === s ? COLORS.toggleActive : 'transparent', color: COLORS.textPrimary }}
                >
                  {t(s === 'project' ? 'Proyecto' : 'Agentes')}
                </button>
              ))}
            </div>
          )}
        </>
      }
    >
      {answer && <p role="status" className="text-[11px] px-2 pb-1" style={{ color: answer.ok ? COLORS.textPrimary : COLORS.error }}>{t(answer.message, { attempt: answer.attempt ?? '' })}</p>}
      <div className="flex-1 min-h-0 overflow-y-auto" style={{ scrollbarGutter: 'stable' }}>
        <table className="w-full text-[11px]" style={{ tableLayout: 'fixed', borderCollapse: 'collapse' }}>
          <colgroup>
            <col style={{ width: isProject ? 56 : BOTTOM_PANEL.labelWidth }} /><col />
            {isProject && <col style={{ width: AGENT_WIDTH }} />}
            <col style={{ width: isProject ? STATUS_WIDTH : BOTTOM_PANEL.labelWidth }} />
            {isProject && <col style={{ width: ACTION_WIDTH }} />}
          </colgroup>
          <thead className="sticky top-0" style={{ background: COLORS.glassBg }}>
            <tr className="font-mono text-[10px] text-left" style={{ height: BOTTOM_PANEL.headerHeight, color: COLORS.textMuted }}>
              <th className={cell}>{source === 'project' ? 'Id' : t('Agente')}</th><th className={cell}>{t('Tarea')}</th>
              {isProject && <th className={cell}>{t('Agente')}</th>}
              <th className={cell}>{t('Estado')}</th>
              {isProject && <th aria-label={t('Relanzar')} />}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ key, id, label, text, status }) => {
              const agent = id ? having.get(id) : undefined
              const known = agent && watchOfAgent(watch, agent)
              const alert = known && watchLine(known, Date.now())
              const record = id && !agent && status !== 'completed' ? records.find(r => r.kind === 'task' && r.name === id && r.state !== 'recovered') : undefined
              const attempt = record && attemptText({ attempt: record.count })
              const { label: statusLabel, mark, color } = alert?.isStuck ? { label: alert.text, mark: '!', color: COLORS.error }
                : alert || attempt ? { label: alert?.text ?? attempt!, mark: '↻', color: COLORS.tool } : STATUS[status]
              // With an agent, that is what is relaunched; without it, Claude goes on with the task
              const target = agent ? forAgent(agent, toolCalls, Date.now(), watch)?.target
                : id && (status === 'in_progress' || status === 'blocked') ? { agent: '', taskId: id } : undefined
              const isActive = status === 'in_progress'
              return (
                <tr key={key} title={`${label} · ${text}`} style={{ height: BOTTOM_PANEL.rowHeight, borderTop: `1px solid ${COLORS.holoBorder12}`, background: isActive ? COLORS.toolIndicatorBg : undefined }}>
                  <td className={`${cell} font-mono text-[10px]`} style={{ color: COLORS.textDim }}>{label}</td>
                  <td className={cell} style={{ color: status === 'completed' ? COLORS.textDim : COLORS.textPrimary, fontWeight: isActive ? 600 : 400 }}>{text}</td>
                  {isProject && <td className={cell} style={{ color: COLORS.textPrimary }}>{agent ? agentTitle(agent) : '—'}</td>}
                  <td className={`${cell} font-mono text-[10px]`} style={{ color }}><span className="inline-block w-4">{mark}</span>{t(statusLabel)}</td>
                  {isProject && (
                    <td className="px-1 text-right">
                      {target && (
                        <button
                          type="button" onClick={() => (asking === key ? void send(target) : setAsking(key))} onBlur={() => setAsking(undefined)}
                          title={t(agent ? 'Cierra a su agente y pide a Claude que lo lance de nuevo' : 'Ningún agente la tiene: pide a Claude que la retome')}
                          className="px-1.5 rounded font-mono text-[10px] cursor-pointer whitespace-nowrap"
                          style={{ border: `1px solid ${asking === key ? COLORS.error : COLORS.toggleBorder}`, color: asking === key ? COLORS.error : COLORS.tool }}
                        >
                          {t(asking === key ? '¿Seguro?' : 'Relanzar')}
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
        {rows.length === 0 && (
          <p className="px-2 py-3 text-[11px]" style={{ color: COLORS.textMuted }}>{t('No hay tareas: no encontré docs/TASKS.md en el proyecto y ningún agente tiene su lista.')}</p>
        )}
      </div>
    </BottomPanel>
  )
}
