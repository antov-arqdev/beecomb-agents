// Part of Beecomb Agents (Apache-2.0); see NOTICE.
import type { ReactNode } from 'react'
import { COLORS } from '@/lib/colors'
import { CloseButton } from './shared-ui'

/** Shared by the timeline and the task table so that their rows line up. */
export const BOTTOM_PANEL = {
  /** Above the control bar, with the same gap that separates the two panels */
  bottom: 80,
  gap: 12,
  /** Never taller than this share of the window: the rest is reached by scrolling */
  heightShare: 0.2,
  rowHeight: 22,
  headerHeight: 20,
  labelWidth: 88,
} as const

/** One of the panels above the control bar. All have the same height. */
export function BottomPanel({ title, summary, onClose, children }: {
  title: string; /** Beside the title, as much as fits */ summary: ReactNode; onClose: () => void; children: ReactNode
}) {
  return (
    <div className="glass-card relative flex flex-col min-w-0 h-full overflow-hidden pointer-events-auto" style={{ padding: '6px 12px 8px' }}>
      <div className="flex items-center gap-3 h-5 mb-1 shrink-0 text-[10px] font-mono">
        <span className="shrink-0 tracking-wider" style={{ color: COLORS.textPrimary }}>{title}</span>
        {summary}
        <CloseButton onClick={onClose} />
      </div>
      {children}
    </div>
  )
}
