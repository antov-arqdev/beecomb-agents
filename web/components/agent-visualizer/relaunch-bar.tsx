// Part of Beecomb Agents (Apache-2.0); see NOTICE.
import { t } from '@/lib/i18n'
import { useEffect, useState } from 'react'
import { Z } from '@/lib/agent-types'
import type { RelaunchResult } from '@/lib/bridge-types'
import { COLORS } from '@/lib/colors'
import type { Relaunchable } from '@/lib/relaunch'
import { attemptText, whatNext } from '@/lib/watch'
import { stopPropagationHandlers } from './shared-ui'

const ANSWER_MS = 10_000
const TONE = { text: COLORS.textPrimary, dim: COLORS.textDim, running: COLORS.tool, done: COLORS.return, warning: COLORS.tool, error: COLORS.error }

function BarButton({ color, onClick, children }: { color: string; onClick: () => void; children: string }) {
  return (
    <button type="button" onClick={onClick} className="px-2.5 py-1 rounded text-[11px] font-mono cursor-pointer whitespace-nowrap"
      style={{ border: `1px solid ${color}`, color, background: COLORS.cardBgDark }}>
      {children}
    </button>
  )
}

interface RelaunchBarProps {
  item: Relaunchable | undefined
  /** What gets stuck is relaunched by itself */
  isAuto: boolean
  bottom: number
  left: number
  right: number
  onRelaunch: (target: Relaunchable['target']) => Promise<RelaunchResult>
}

/** How the agent or command in focus goes, and the button to relaunch it. */
export function RelaunchBar({ item, isAuto, bottom, left, right, onRelaunch }: RelaunchBarProps) {
  const key = item && `${item.target.agent}|${item.target.toolUseId ?? ''}`
  const [asking, setAsking] = useState<string>()
  const [answer, setAnswer] = useState<{ ok: boolean; message: string; attempt?: number }>()
  useEffect(() => {
    if (!answer) return
    const timer = setTimeout(() => setAnswer(undefined), ANSWER_MS)
    return () => clearTimeout(timer)
  }, [answer])

  if (!item && !answer) return null
  const send = async (target: Relaunchable['target']) => {
    setAsking(undefined)
    setAnswer({ ok: true, message: 'Cerrando lo que estaba bloqueado…' })
    setAnswer(await onRelaunch(target))
  }

  return (
    <div className="absolute flex justify-center pointer-events-none" style={{ bottom, left: left + 60, right: right + 12, zIndex: Z.sidePanel }}>
      <div className="glass-card pointer-events-auto flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] font-mono" role="status"
        style={{ padding: '8px 12px', maxWidth: 640 }} {...stopPropagationHandlers}>
        {answer ? <span style={{ color: answer.ok ? COLORS.textPrimary : COLORS.error }}>{t(answer.message, { attempt: answer.attempt ?? '' })}</span> : item && (
          <>
            <span className="truncate" style={{ color: COLORS.textPrimary, maxWidth: 260 }} title={item.name}>{item.name}</span>
            {asking === key ? (
              <>
                <span style={{ color: COLORS.textPrimary }}>{t('Se cerrará y Claude lo lanzará de nuevo. ¿Seguir?')}</span>
                <BarButton color={COLORS.error} onClick={() => void send(item.target)}>{t('Sí, relanzar')}</BarButton>
                <BarButton color={COLORS.textDim} onClick={() => setAsking(undefined)}>{t('No')}</BarButton>
              </>
            ) : (
              <>
                <span style={{ color: TONE[item.status.tone] }}>{item.status.text}</span>
                {item.watch && attemptText(item.watch) && <span style={{ color: COLORS.tool }}>{attemptText(item.watch)}</span>}
                <BarButton color={COLORS.tool} onClick={() => setAsking(key)}>{t('↻ Relanzar')}</BarButton>
                {item.watch && whatNext(item.watch, isAuto) && <span className="basis-full" style={{ color: COLORS.textDim }}>{whatNext(item.watch, isAuto)}</span>}
              </>
            )}
          </>
        )}
      </div>
    </div>
  )
}
