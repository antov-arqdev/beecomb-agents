// Part of Beecomb Agents (Apache-2.0); see NOTICE.
import type { ReactNode } from 'react'
import { t, tLabel } from '@/lib/i18n'
import { Z } from '@/lib/agent-types'
import type { WatchItem, WatchSettings, WatchState } from '@/lib/bridge-types'
import { COLORS } from '@/lib/colors'
import { formatElapsed } from '@/lib/tool-progress'
import { attemptText, recordText, WATCH_MINUTES, whatNext } from '@/lib/watch'
import { PanelHeader, SlidingPanel, stopPropagationHandlers } from './shared-ui'

const STATE_COLOR = { relaunched: COLORS.tool, closed: COLORS.error, recovered: COLORS.complete }

function Title({ children }: { children: ReactNode }) {
  return <h3 className="font-mono text-[10px] tracking-wider mb-1.5 pb-1" style={{ color: COLORS.holoBase, borderBottom: `1px solid ${COLORS.glassBorder}` }}>{children}</h3>
}

interface StuckPanelProps {
  watch: WatchState | null
  sessionId: string | null
  onChange: (settings: WatchSettings) => void
  /** Focus it, where its Relaunch button is */
  onShow: (item: WatchItem) => void
  onClose: () => void
}

/** What is stuck, what was relaunched, and whether that happens by itself. */
export function StuckPanel({ watch, sessionId, onChange, onShow, onClose }: StuckPanelProps) {
  const now = Date.now()
  const stuck = watch?.items.filter(i => i.sessionId === sessionId && (i.since !== undefined || i.closing)) ?? []
  const records = watch?.records.filter(r => r.sessionId === sessionId) ?? []
  const settings = watch?.settings
  return (
    <SlidingPanel visible position={{ right: 12, top: 44, bottom: 84 }} zIndex={Z.transcriptPanel} width="min(340px, calc(100% - 24px))" {...stopPropagationHandlers}>
      <div className="glass-card relative flex flex-col" style={{ maxHeight: '100%' }}>
        <PanelHeader onClose={onClose}>
          <span className="text-[10px] font-mono tracking-wider" style={{ color: COLORS.textPrimary }}>{t('BLOQUEOS')}</span>
        </PanelHeader>
        <div className="overflow-auto flex flex-col gap-4 text-[11px] pr-1">
          {settings ? (
            <section className="flex flex-col gap-2">
              <button
                type="button" role="switch" aria-checked={settings.auto} onClick={() => onChange({ ...settings, auto: !settings.auto })}
                className="flex items-center justify-between gap-3 text-left cursor-pointer" style={{ color: COLORS.textPrimary }}
              >
                <strong>{t('Relanzar automáticamente')}</strong>
                <span className="flex items-center gap-2 font-mono text-[10px]" style={{ color: settings.auto ? COLORS.complete : COLORS.textMuted }}>
                  {t(settings.auto ? 'Encendido' : 'Apagado')}
                  <span className="relative rounded-full" style={{ width: 30, height: 16, border: `1px solid ${settings.auto ? COLORS.complete : COLORS.textMuted}` }}>
                    <span className="absolute rounded-full transition-all" style={{ width: 10, height: 10, top: 2, left: settings.auto ? 16 : 2, background: settings.auto ? COLORS.complete : COLORS.textMuted }} />
                  </span>
                </span>
              </button>
              <p style={{ color: COLORS.textDim }}>
                {t('Lo que se bloquea se cierra y Claude lo lanza de nuevo, hasta 3 veces. Un agente que solo piensa tiene el doble de tiempo. Lo delicado, como git push, migraciones o borrados, siempre te lo deja a ti.')}
              </p>
              <div role="group" aria-label={t('Bloqueado tras')} className="flex items-center gap-1.5">
                <span style={{ color: COLORS.textPrimary }}>{t('Bloqueado tras')}</span>
                {WATCH_MINUTES.map(n => (
                  <button
                    key={n} type="button" aria-pressed={settings.minutes === n} onClick={() => onChange({ ...settings, minutes: n })} className="px-1.5 py-0.5 rounded font-mono text-[10px] cursor-pointer"
                    style={{ border: `1px solid ${COLORS.toggleBorder}`, background: settings.minutes === n ? COLORS.toggleActive : COLORS.toggleInactive, color: settings.minutes === n ? COLORS.holoBright : COLORS.textMuted }}
                  >
                    {t('{n} min', { n })}
                  </button>
                ))}
                <span style={{ color: COLORS.textDim }}>{t('sin actividad')}</span>
              </div>
            </section>
          ) : <p style={{ color: COLORS.textDim }}>{t('Esperando los datos de Beecomb Agents…')}</p>}

          <section>
            <Title>{t('SIN RESPUESTA AHORA')}</Title>
            {stuck.length === 0 && <p style={{ color: COLORS.textDim }}>{t('Nada bloqueado en esta sesión.')}</p>}
            {stuck.map(item => (
              <button key={item.toolUseId ?? item.agent} type="button" onClick={() => onShow(item)} title={t('Ver en el panal')} className="block w-full text-left cursor-pointer py-1">
                <span className="flex justify-between gap-2">
                  <strong className="truncate" style={{ color: COLORS.textPrimary }}>{item.command ? `Bash: ${item.command}` : tLabel(item.agent)}</strong>
                  <span className="font-mono text-[10px] shrink-0" style={{ color: COLORS.error }}>{item.since !== undefined && formatElapsed(now - item.since)}</span>
                </span>
                <span className="block" style={{ color: COLORS.textDim }}>{[attemptText(item), whatNext(item, settings?.auto ?? false)].filter(Boolean).join(' · ')}</span>
              </button>
            ))}
          </section>

          <section>
            <Title>{t('RELANZAMIENTOS (24 HORAS)')}</Title>
            {records.length === 0 && <p style={{ color: COLORS.textDim }}>{t('Ninguno en esta sesión.')}</p>}
            {records.map(r => (
              <div key={`${r.kind}-${r.name}`} className="py-1">
                <span className="flex justify-between gap-2">
                  <span className="truncate" title={r.name} style={{ color: COLORS.textPrimary }}>{r.kind === 'command' ? `Bash: ${r.name}` : tLabel(r.name)}</span>
                  <span className="font-mono text-[10px] shrink-0" style={{ color: COLORS.textMuted }}>{new Date(r.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                </span>
                <span style={{ color: STATE_COLOR[r.state] }}>{recordText(r)}</span>
                <span style={{ color: COLORS.textDim }}> · {t(r.auto ? 'automático' : 'lo pediste tú')}</span>
              </div>
            ))}
          </section>
        </div>
      </div>
    </SlidingPanel>
  )
}
