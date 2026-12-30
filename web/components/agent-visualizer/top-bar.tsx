// Modified from Agent Flow 0.9.7 (Apache-2.0); see NOTICE.
import { LANGUAGES, plural, t, useLanguage, type Language } from '@/lib/i18n'
import { memo } from "react"
import { COLORS } from "@/lib/colors"
import { formatTokens } from "@/lib/utils"
import { SessionPicker } from "./session-picker"
import type { SessionInfo, ConnectionStatus } from "@/lib/bridge-types"

// ─── Mute/Unmute SVG Icons ───────────────────────────────────────────────────

function MutedIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
      <line x1="23" y1="9" x2="17" y2="15" />
      <line x1="17" y1="9" x2="23" y2="15" />
    </svg>
  )
}

function UnmutedIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
      <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
      <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
    </svg>
  )
}

// ─── Toggle Button ──────────────────────────────────────────────────────────

function ToggleButton({ active, onClick, children, style, activeColor, label }: {
  /** For buttons without text */
  label?: string
  active: boolean
  onClick: () => void
  children: React.ReactNode
  style?: React.CSSProperties
  activeColor?: { bg: string; text: string }
}) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      aria-label={label}
      title={label}
      className="px-1.5 py-0.5 rounded transition-all"
      style={{
        background: active ? (activeColor?.bg ?? COLORS.toggleActive) : COLORS.toggleInactive,
        border: `1px solid ${COLORS.toggleBorder}`,
        color: active ? (activeColor?.text ?? COLORS.holoBright) : COLORS.textMuted,
        ...style,
      }}
    >
      {children}
    </button>
  )
}

/** The whole interface in one language or the other. */
function LanguageSwitch({ language, onChange }: { language: Language; onChange: (language: Language) => void }) {
  return (
    <div role="group" aria-label={t('Idioma')} className="flex rounded overflow-hidden" style={{ border: `1px solid ${COLORS.toggleBorder}` }}>
      {LANGUAGES.map(l => (
        <button
          key={l} type="button" lang={l} onClick={() => onChange(l)} aria-pressed={l === language} title={{ es: 'Español', en: 'English' }[l]} className="px-1.5 py-0.5"
          style={{ background: l === language ? COLORS.toggleActive : COLORS.toggleInactive, color: l === language ? COLORS.holoBright : COLORS.textMuted }}
        >
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  )
}

// ─── Connection Status Indicator ────────────────────────────────────────────

function ConnectionIndicator({ status }: { status: ConnectionStatus }) {
  const color = status === 'watching' ? COLORS.complete
    : status === 'connected' ? COLORS.idle : COLORS.error
  const label = status === 'watching' ? 'EN VIVO'
    : status === 'connected' ? 'CONECTADO' : 'SIN CONEXIÓN'

  return (
    <span className="flex items-center gap-1.5">
      <span
        className="w-1.5 h-1.5 rounded-full"
        style={{ background: color, boxShadow: `0 0 4px ${color}` }}
      />
      {t(label)}
    </span>
  )
}

// ─── Top Bar ────────────────────────────────────────────────────────────────

export interface TopBarProps {
  /** Narrow view: the session picker takes a whole row */
  stacked: boolean
  // Sessions
  sessions: SessionInfo[]
  selectedSessionId: string | null
  sessionsWithActivity: Set<string>
  onSelectSession: (id: string) => void
  onCloseSession: (id: string) => void
  // Connection
  isVSCode: boolean
  connectionStatus: ConnectionStatus
  // Stats
  agentCount: number
  totalTokens: number
  totalCost: number
  // Panel toggles
  showFileAttention: boolean
  showCostOverlay: boolean
  showMessages: boolean
  unreadMessages: number
  showTimeline: boolean
  showTasks: boolean
  showMachine: boolean
  showLegend: boolean
  isMuted: boolean
  showStuck: boolean
  /** How many things got stuck in this session */
  stuckCount: number
  onTogglePanel: (panel: 'files' | 'cost' | 'legend' | 'stuck') => void
  onToggleMessages: () => void
  onToggleTimeline: () => void
  onToggleTasks: () => void
  onToggleMachine: () => void
  onToggleMute: () => void
  onChangeLanguage: (language: Language) => void
}

export const TopBar = memo(function TopBar({
  stacked, sessions, selectedSessionId, sessionsWithActivity,
  onSelectSession, onCloseSession,
  isVSCode, connectionStatus,
  agentCount, totalTokens, totalCost,
  showFileAttention, showCostOverlay, showMessages, unreadMessages, showTimeline, showTasks, showMachine, showLegend, showStuck, stuckCount, isMuted,
  onTogglePanel, onToggleMessages, onToggleTimeline, onToggleTasks, onToggleMachine, onToggleMute, onChangeLanguage,
}: TopBarProps) {
  const language = useLanguage()
  return (
    <div className={`flex items-start font-mono text-[10px] ${stacked ? 'flex-wrap gap-y-1' : 'gap-4'}`}>
      {/* The session in view; on a narrow view it has a row of its own */}
      {sessions.length > 0 && (
        <div style={{ flex: stacked ? '1 0 100%' : '0 1 260px', minWidth: 120 }}>
          <SessionPicker
            sessions={sessions}
            selectedSessionId={selectedSessionId}
            sessionsWithActivity={sessionsWithActivity}
            onSelectSession={onSelectSession}
            onCloseSession={onCloseSession}
          />
        </div>
      )}

      {/* Spacer pushes info to the right */}
      <div className="flex-1" />

      {/* Right-side info/controls */}
      <div className="flex flex-wrap justify-end items-center gap-x-3 gap-y-1" style={{ color: COLORS.textMuted }}>
        {isVSCode && <ConnectionIndicator status={connectionStatus} />}
        <span>{plural(agentCount, 'agente', 'agentes')}</span>
        <span>
          {formatTokens(totalTokens)} tokens
          <span style={{ color: COLORS.complete, marginLeft: 4 }}>
            ${totalCost.toFixed(2)}
          </span>
        </span>

        {/* Mutually exclusive panel group */}
        <div className="flex items-center gap-1 px-1 py-0.5 rounded" style={{
          background: COLORS.holoBg03,
          border: `1px solid ${COLORS.holoBorder06}`,
        }}>
          <ToggleButton active={showFileAttention} onClick={() => onTogglePanel('files')} style={{ background: showFileAttention ? undefined : 'transparent', border: 'none' }}>{t('Archivos')}</ToggleButton>
          <ToggleButton
            active={showCostOverlay}
            onClick={() => onTogglePanel('cost')}
            activeColor={{ bg: COLORS.costActiveBg, text: COLORS.complete }}
            style={{ background: showCostOverlay ? undefined : 'transparent', border: 'none' }}
          >
            {t('Costo')}
          </ToggleButton>
        </div>

        {/* Independent toggles */}
        <ToggleButton active={showMessages} onClick={onToggleMessages}>
          {t('Mensajes')}
          {unreadMessages > 0 && (
            <span className="ml-1 px-1 rounded-full" title={t('{n} nuevos', { n: unreadMessages })} style={{ background: COLORS.tool, color: COLORS.void }}>
              {unreadMessages > 99 ? '99+' : unreadMessages}
            </span>
          )}
        </ToggleButton>
        <ToggleButton active={showTimeline} onClick={onToggleTimeline}>{t('Cronología')}</ToggleButton>
        <ToggleButton active={showTasks} onClick={onToggleTasks}>{t('Tareas')}</ToggleButton>
        <ToggleButton active={showMachine} onClick={onToggleMachine}>{t('Equipo')}</ToggleButton>
        <ToggleButton active={showStuck} onClick={() => onTogglePanel('stuck')}>
          {t('Bloqueos')}
          {stuckCount > 0 && <span className="ml-1 px-1 rounded-full" style={{ background: COLORS.error, color: COLORS.void }}>{stuckCount}</span>}
        </ToggleButton>
        <ToggleButton active={showLegend} onClick={() => onTogglePanel('legend')}>{t('Leyenda')}</ToggleButton>
        <LanguageSwitch language={language} onChange={onChangeLanguage} />
        <ToggleButton label={t('Sonido')} active={!isMuted} onClick={onToggleMute} style={{ border: `1px solid ${COLORS.toggleBorder}` }}>
          {isMuted ? <MutedIcon /> : <UnmutedIcon />}
        </ToggleButton>
      </div>
    </div>
  )
})
