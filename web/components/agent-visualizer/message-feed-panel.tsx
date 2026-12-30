// Modified from Agent Flow 0.9.7 (Apache-2.0); see NOTICE.
import { plural, t } from '@/lib/i18n'
import { useMemo, useRef, useState } from 'react'
import { type Agent, Z } from '@/lib/agent-types'
import { COLORS } from '@/lib/colors'
import { AGENT_ROLES, agentRole } from '@/lib/agent-roles'
import type { ActivityEntry } from '@/lib/activity'
import type { AgentSpending } from '@/hooks/simulation/spending'
import { agentTitle } from '@/lib/utils'
import { useVirtualList } from '@/hooks/use-virtual-list'
import { ModelLogo } from './model-logo'
import { PanelHeader, stopPropagationHandlers } from './shared-ui'

export const MESSAGES_WIDTH = 340
const LONG_TEXT = 260
const ENTRY_GAP = 10

interface MessageFeedPanelProps {
  isOpen: boolean
  onClose: () => void
  feed: ActivityEntry[]
  agents: Map<string, Agent>
  /** Also knows the agents whose node is gone */
  known: Map<string, AgentSpending>
  onAgentClick: (agentId: string | null) => void
  selectedAgentId: string | null
  /** Distance from the top of the view, under the top bar */
  top: number
  /** Free space to leave below, in pixels */
  bottom: number
}

interface Speaker { title: string; color: string; model?: string; family?: string; isHere: boolean }

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

/** What every agent says and does, as one feed or agent by agent. */
export function MessageFeedPanel({
  isOpen, onClose, feed, agents, known, onAgentClick, selectedAgentId, top, bottom,
}: MessageFeedPanelProps) {
  const [chosen, setChosen] = useState<string | null>(null)

  // Clicking an agent in the honeycomb shows only its messages
  const only = selectedAgentId ?? chosen
  const entries = useMemo(() => (only ? feed.filter(e => e.agentId === only) : feed), [feed, only])

  const speaker = (id: string): Speaker => {
    const agent = agents.get(id)
    const past = known.get(id)
    const title = agent ? agentTitle(agent) : past ? agentTitle(past) : id
    const isMain = agent?.isMain ?? past?.isMain
    return {
      title, isHere: !!agent, model: agent?.model ?? past?.model, family: agent?.modelFamily,
      color: isMain ? COLORS.thinking : AGENT_ROLES[agentRole(agent ?? { name: title })].color,
    }
  }

  // Latest to act first
  const speakers = useMemo(() => [...new Set(feed.map(e => e.agentId).reverse())], [feed])
  if (!isOpen) return null

  return (
    <section
      aria-label={t('Mensajes')} className="glass-card absolute flex flex-col"
      style={{ top, left: 12, bottom, zIndex: Z.sidePanel, width: MESSAGES_WIDTH, maxWidth: 'calc(100% - 24px)' }}
      {...stopPropagationHandlers}
    >
      <PanelHeader onClose={onClose}>
        <span className="text-[10px] font-mono tracking-wider" style={{ color: COLORS.textPrimary }}>{t('MENSAJES')}</span>
      </PanelHeader>
      <div className="flex gap-1.5 overflow-x-auto pb-2 shrink-0" style={{ scrollbarWidth: 'none' }}>
        <Chip isActive={!only} color={COLORS.holoBase} onClick={() => { setChosen(null); if (selectedAgentId) onAgentClick(null) }}>{t('Todos')}</Chip>
        {speakers.map(id => {
          const { title, color, isHere } = speaker(id)
          return (
            <Chip key={id} isActive={only === id} color={color} isFaded={!isHere} onClick={() => { setChosen(id); if (selectedAgentId) onAgentClick(null) }}>
              {title}
            </Chip>
          )
        })}
      </div>
      <Feed key={only ?? ''} entries={entries} speaker={speaker} showSpeaker={!only} onAgentClick={onAgentClick} />
    </section>
  )
}

function Feed({ entries, speaker, showSpeaker, onAgentClick }: {
  entries: ActivityEntry[]
  speaker: (id: string) => Speaker
  showSpeaker: boolean
  onAgentClick: (agentId: string | null) => void
}) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const { visibleItems, totalHeight, offsetTop, handleScroll, measureRef, isAtBottom, scrollToBottom } =
    useVirtualList(entries, scrollRef, { gap: ENTRY_GAP, autoScroll: true })
  const first = visibleItems.length > 0 ? entries.indexOf(visibleItems[0]) : 0

  return (
    <div className="relative flex-1 min-h-0">
      <div ref={scrollRef} onScroll={handleScroll} className="h-full overflow-y-auto pr-1.5">
        {entries.length === 0 && <p className="text-[11px] py-4" style={{ color: COLORS.textMuted }}>{t('Todavía no hay mensajes.')}</p>}
        <div style={{ height: totalHeight, position: 'relative' }}>
          <div style={{ position: 'absolute', top: offsetTop, left: 0, right: 0 }}>
            {visibleItems.map((entry, i) => {
              const isNewSpeaker = showSpeaker && entries[first + i - 1]?.agentId !== entry.agentId
              return (
                <div key={entry.id} ref={el => measureRef(entry.id, el)} style={{ marginBottom: ENTRY_GAP }}>
                  <Entry entry={entry} speaker={speaker(entry.agentId)} showSpeaker={isNewSpeaker} onAgentClick={onAgentClick} />
                </div>
              )
            })}
          </div>
        </div>
      </div>
      {!isAtBottom && entries.length > 0 && (
        <button
          type="button" onClick={scrollToBottom}
          className="absolute bottom-2 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full text-[10px] font-mono cursor-pointer"
          style={{ background: COLORS.tabSelectedBg, border: `1px solid ${COLORS.holoBase}`, color: COLORS.textPrimary }}
        >
          {t('↓ Lo más reciente')}
        </button>
      )}
    </div>
  )
}

function Entry({ entry, speaker, showSpeaker, onAgentClick }: {
  entry: ActivityEntry; speaker: Speaker; showSpeaker: boolean; onAgentClick: (agentId: string | null) => void
}) {
  const [isExpanded, setIsExpanded] = useState(false)
  const isLong = entry.text.length > LONG_TEXT
  return (
    <article>
      {showSpeaker && (
        <button
          type="button" disabled={!speaker.isHere} onClick={() => onAgentClick(entry.agentId)}
          title={t(speaker.isHere ? 'Ver este agente en el panal' : 'Este agente ya terminó')}
          className="flex items-center gap-2 w-full mb-1 font-mono text-[11px] enabled:cursor-pointer"
        >
          <ModelLogo model={speaker.model} family={speaker.family} />
          <strong className="truncate" style={{ color: speaker.color }}>{speaker.title}</strong>
        </button>
      )}
      <div className="flex gap-2 pl-2 text-[12px] leading-snug" style={{ marginLeft: 9, borderLeft: `2px solid ${speaker.color}` }}>
        {entry.kind === 'says' ? (
          <div className="flex-1 min-w-0 whitespace-pre-wrap break-words" style={{ color: COLORS.textPrimary }}>
            {isExpanded || !isLong ? entry.text : `${entry.text.slice(0, LONG_TEXT).trimEnd()}…`}
            {isLong && (
              <button type="button" onClick={() => setIsExpanded(v => !v)} className="block mt-0.5 text-[11px] cursor-pointer" style={{ color: COLORS.holoBase }}>
                {t(isExpanded ? 'Ver menos' : 'Ver más')}
              </button>
            )}
          </div>
        ) : (
          <div className="flex-1 min-w-0 flex gap-1.5 text-[11px]" style={{ color: COLORS.textDim }} title={entry.text}>
            <span className="shrink-0" style={{ color: entry.isRunning ? COLORS.tool : COLORS.complete }}>{entry.isRunning ? '▶' : '✓'}</span>
            <span className="truncate">{entry.text}</span>
            {entry.count > 1 && <span className="shrink-0 ml-auto" style={{ color: COLORS.textMuted }}>{plural(entry.count, 'acción', 'acciones')}</span>}
          </div>
        )}
        <time className="shrink-0 font-mono text-[10px]" style={{ color: COLORS.textMuted }}>{clock(entry.time)}</time>
      </div>
    </article>
  )
}

function Chip({ isActive, color, isFaded, onClick, children }: {
  isActive: boolean; color: string; isFaded?: boolean; onClick: () => void; children: string
}) {
  return (
    <button
      type="button" onClick={onClick} aria-pressed={isActive} title={children}
      className="shrink-0 px-2 py-0.5 rounded-full text-[10px] font-mono truncate cursor-pointer"
      style={{
        maxWidth: 140, border: `1px solid ${color}`, background: isActive ? color : 'transparent',
        color: isActive ? COLORS.void : COLORS.textPrimary, opacity: isFaded && !isActive ? 0.65 : 1,
      }}
    >
      {children}
    </button>
  )
}
