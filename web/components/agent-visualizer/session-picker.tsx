// Part of Beecomb Agents (Apache-2.0); see NOTICE.
import { t } from '@/lib/i18n'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { COLORS } from '@/lib/colors'
import type { SessionInfo } from '@/lib/bridge-types'

const LIST_WIDTH = 340
/** Between the list and the edges of the view */
const MARGIN = 12

interface SessionPickerProps {
  sessions: SessionInfo[]
  selectedSessionId: string | null
  sessionsWithActivity: Set<string>
  onSelectSession: (id: string) => void
  onCloseSession: (id: string) => void
}

function StatusDot({ color, pulse }: { color: string; pulse?: boolean }) {
  return (
    <span
      className="inline-block w-1.5 h-1.5 rounded-full flex-shrink-0"
      style={{ background: color, boxShadow: `0 0 4px ${color}`, animation: pulse ? 'pulse 1.5s infinite' : 'none' }}
    />
  )
}

/** Name of the session in view; its list holds all of them, however narrow the view is. */
export function SessionPicker({ sessions, selectedSessionId, sessionsWithActivity, onSelectSession, onCloseSession }: SessionPickerProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [place, setPlace] = useState({ left: MARGIN, top: 0 })
  const buttonRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const selected = sessions.find(s => s.id === selectedSessionId)
  const hasNews = sessions.some(s => s.id !== selectedSessionId && sessionsWithActivity.has(s.id))

  const close = useCallback((returnFocus: boolean) => {
    setIsOpen(false)
    if (returnFocus) buttonRef.current?.focus()
  }, [])

  // Place the list under the button, inside the view
  useLayoutEffect(() => {
    if (!isOpen) return
    const update = () => {
      const r = buttonRef.current?.getBoundingClientRect()
      if (!r) return
      const width = Math.min(LIST_WIDTH, window.innerWidth - 2 * MARGIN)
      setPlace({ left: Math.max(MARGIN, Math.min(r.left, window.innerWidth - width - MARGIN)), top: r.bottom + 4 })
    }
    update()
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [isOpen])

  useEffect(() => {
    if (!isOpen) return
    listRef.current?.querySelector<HTMLElement>('[aria-current="true"]')?.focus()
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node
      if (!listRef.current?.contains(target) && !buttonRef.current?.contains(target)) setIsOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    return () => document.removeEventListener('pointerdown', onPointerDown, true)
  }, [isOpen])

  // The keys that work on the list must not reach the shortcuts of the view
  const onKeyDown = (e: React.KeyboardEvent) => {
    e.stopPropagation()
    if (e.key === 'Escape') return close(true)
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const rows = [...(listRef.current?.querySelectorAll<HTMLElement>('[data-session]') ?? [])]
    if (rows.length === 0) return
    const step = e.key === 'ArrowDown' ? 1 : -1
    const at = rows.indexOf(document.activeElement as HTMLElement)
    rows[at < 0 ? 0 : (at + step + rows.length) % rows.length].focus()
  }

  return (
    <>
      <button
        ref={buttonRef}
        onClick={() => setIsOpen(prev => !prev)}
        onKeyDown={e => { if (e.key === ' ' || e.key === 'Enter' || isOpen) e.stopPropagation() }}
        aria-haspopup="true"
        aria-expanded={isOpen}
        aria-label={t('Sesión: {name}. {n} en total', { name: selected?.label ?? t('ninguna'), n: sessions.length })}
        title={selected?.label}
        className="w-full px-2 py-0.5 rounded flex items-center gap-1.5"
        style={{ background: COLORS.tabSelectedBg, border: `1px solid ${COLORS.tabSelectedBorder}`, color: COLORS.holoBright }}
      >
        <StatusDot color={selected?.status === 'active' ? COLORS.complete : COLORS.textMuted} />
        <span className="truncate flex-1 text-left">{selected?.label ?? t('Elige una sesión')}</span>
        {hasNews && <StatusDot color={COLORS.tool} pulse />}
        {sessions.length > 1 && <span className="flex-shrink-0" style={{ color: COLORS.textPrimary }}>{sessions.length}</span>}
        <span className="flex-shrink-0" aria-hidden>{isOpen ? '▴' : '▾'}</span>
      </button>
      {isOpen && createPortal(
        <div
          ref={listRef}
          role="group"
          aria-label={t('Sesiones')}
          onKeyDown={onKeyDown}
          className="fixed rounded font-mono text-[11px] overflow-y-auto"
          style={{
            ...place, zIndex: 1000, width: LIST_WIDTH, maxWidth: `calc(100vw - ${2 * MARGIN}px)`,
            maxHeight: `min(60vh, calc(100vh - ${place.top + MARGIN}px))`, padding: 4,
            background: COLORS.panelBg, border: `1px solid ${COLORS.tabSelectedBorder}`,
          }}
        >
          {sessions.map(session => {
            const isSelected = session.id === selectedSessionId
            const isNews = !isSelected && sessionsWithActivity.has(session.id)
            const isActive = session.status === 'active'
            const color = isNews ? COLORS.tool : isActive ? COLORS.complete : COLORS.textMuted
            return (
              <div key={session.id} className="flex items-center rounded" style={{ background: isSelected ? COLORS.tabSelectedBg : 'transparent' }}>
                <button
                  data-session={session.id}
                  aria-current={isSelected}
                  title={session.label}
                  onClick={() => { onSelectSession(session.id); close(true) }}
                  className="flex-1 min-w-0 flex items-center gap-2 px-2 py-1.5 text-left"
                  style={{ color: isSelected ? COLORS.holoBright : COLORS.textPrimary }}
                >
                  <StatusDot color={color} pulse={isNews} />
                  <span className="truncate flex-1">{session.label}</span>
                  <span className="flex-shrink-0 text-[10px]" style={{ color }}>
                    {t(isNews ? 'con novedades' : isActive ? 'activa' : 'terminada')}
                  </span>
                </button>
                {sessions.length > 1 && (
                  <button
                    onClick={() => onCloseSession(session.id)}
                    aria-label={t('Quitar {name} de la lista', { name: session.label })}
                    title={t('Quitar de la lista')}
                    className="flex-shrink-0 px-2 py-1.5"
                    style={{ color: COLORS.tabClose }}
                  >
                    ✕
                  </button>
                )}
              </div>
            )
          })}
        </div>,
        document.body,
      )}
    </>
  )
}
