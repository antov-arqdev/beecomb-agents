// Part of Beecomb Agents (Apache-2.0); see NOTICE.
import { t, useLanguage } from '@/lib/i18n'
import { useMemo, useState } from 'react'
import type { Agent } from '@/lib/agent-types'
import type { ProjectTasks, TaskItem } from '@/lib/bridge-types'
import { COLORS } from '@/lib/colors'
import { agentRows, projectRows, type TaskRow } from '@/lib/task-rows'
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
  onClose: () => void
}

/** The project's task file as a table, or the lists that the agents keep. */
export function TaskPanel({ project, tasks, agents, onClose }: TaskPanelProps) {
  const [chosen, setChosen] = useState<Source>('project')
  const language = useLanguage()
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the names of agents depend on the language
  const ofProject = useMemo(() => projectRows(project?.tasks ?? []), [project])
  const ofAgents = useMemo(() => agentRows(tasks, agents), [tasks, agents, language])
  const source: Source = ofProject.length === 0 ? 'agents' : ofAgents.length === 0 ? 'project' : chosen
  const rows = source === 'project' ? ofProject : ofAgents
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
      <div className="flex-1 min-h-0 overflow-y-auto" style={{ scrollbarGutter: 'stable' }}>
        <table className="w-full text-[11px]" style={{ tableLayout: 'fixed', borderCollapse: 'collapse' }}>
          <colgroup><col style={{ width: BOTTOM_PANEL.labelWidth }} /><col /><col style={{ width: BOTTOM_PANEL.labelWidth }} /></colgroup>
          <thead className="sticky top-0" style={{ background: COLORS.glassBg }}>
            <tr className="font-mono text-[10px] text-left" style={{ height: BOTTOM_PANEL.headerHeight, color: COLORS.textMuted }}>
              <th className={cell}>{source === 'project' ? 'Id' : t('Agente')}</th><th className={cell}>{t('Tarea')}</th><th className={cell}>{t('Estado')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ key, label, text, status }) => {
              const { label: statusLabel, mark, color } = STATUS[status]
              const isActive = status === 'in_progress'
              return (
                <tr key={key} title={`${label} · ${text}`} style={{ height: BOTTOM_PANEL.rowHeight, borderTop: `1px solid ${COLORS.holoBorder12}`, background: isActive ? COLORS.toolIndicatorBg : undefined }}>
                  <td className={`${cell} font-mono text-[10px]`} style={{ color: COLORS.textDim }}>{label}</td>
                  <td className={cell} style={{ color: status === 'completed' ? COLORS.textDim : COLORS.textPrimary, fontWeight: isActive ? 600 : 400 }}>{text}</td>
                  <td className={`${cell} font-mono text-[10px]`} style={{ color }}><span className="inline-block w-4">{mark}</span>{t(statusLabel)}</td>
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
