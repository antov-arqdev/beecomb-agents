// Modified from Agent Flow 0.9.7 (Apache-2.0); see NOTICE.
import { agentTitle } from '@/lib/utils'
import { t, tLabel, useLanguage } from '@/lib/i18n'
import { useRef, useEffect, useMemo, useCallback, useState } from 'react'
import type { AgentSpending } from '@/hooks/simulation/spending'
import { TimelineEntry } from '@/lib/agent-types'
import { COLORS } from '@/lib/colors'
import { formatTimelineModels } from '@/lib/timeline-models'
import { clockLabel, markerStep } from '@/lib/time-axis'
import { BottomPanel, BOTTOM_PANEL } from './bottom-panel'

interface TimelinePanelProps {
  visible: boolean
  timelineEntries: Map<string, TimelineEntry>
  currentTime: number
  /** Names of the agents, also of those that are gone */
  known: Map<string, AgentSpending>
  onClose: () => void
}

// ─── Layout constants ────────────────────────────────────────────────────────

const { rowHeight: ROW_HEIGHT, headerHeight: HEADER_HEIGHT, labelWidth: LABEL_WIDTH } = BOTTOM_PANEL
/** Pixels between time labels */
const MIN_MARKER_GAP = 55
const FONT = 'bold 9px monospace'
const MODEL_FONT = '8px monospace'

// ─── Legend (static DOM — no perf cost) ─────────────────────────────────────

const LEGEND_ITEMS = [
  { color: COLORS.idle, label: 'En espera' },
  { color: COLORS.thinking, label: 'Pensando' },
  { color: COLORS.tool, label: 'Herramienta' },
  { color: COLORS.waiting_permission, label: 'Permiso' },
  { color: COLORS.complete, label: 'Terminado' },
]

// ─── Canvas-based timeline rendering ────────────────────────────────────────

/** Truncate text with '..' so it fits in maxWidth at the current font. */
function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text
  let end = text.length
  while (end > 1 && ctx.measureText(text.slice(0, end) + '..').width > maxWidth) end--
  return text.slice(0, end) + '..'
}

/** Hover text for a row: the full agent name and every model it used. */
function rowTooltip(entry: TimelineEntry): string {
  const models = formatTimelineModels(entry.models)
  return models ? `${entry.agentName}\n${models}` : entry.agentName
}

function drawTimeline(
  ctx: CanvasRenderingContext2D,
  entries: TimelineEntry[],
  currentTime: number,
  width: number,
  height: number,
  dpr: number,
  scrollTop: number,
) {
  ctx.clearRect(0, 0, width * dpr, height * dpr)
  ctx.save()
  ctx.scale(dpr, dpr)

  if (entries.length === 0) {
    ctx.font = FONT
    ctx.fillStyle = COLORS.textMuted
    ctx.textAlign = 'center'
    ctx.fillText(t('Todavía no hay actividad'), width / 2, height / 2)
    ctx.restore()
    return
  }

  // Compute time range
  let minTime = entries[0].startTime
  let maxTime = currentTime
  for (const e of entries) {
    if (e.startTime < minTime) minTime = e.startTime
    const end = e.endTime ?? currentTime
    if (end > maxTime) maxTime = end
  }
  const timeSpan = Math.max(maxTime - minTime, 1)
  const barWidth = width - LABEL_WIDTH

  // Time markers
  const markerInterval = markerStep(timeSpan, barWidth, MIN_MARKER_GAP)
  const markers: number[] = []
  for (let t = Math.ceil(minTime / markerInterval) * markerInterval; t <= maxTime; t += markerInterval) {
    markers.push(t)
  }

  ctx.font = FONT

  // ── Agent rows ──
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i]
    const y = HEADER_HEIGHT + i * ROW_HEIGHT

    // Agent label, with its models underneath when known
    ctx.textAlign = 'right'
    ctx.fillStyle = COLORS.textDim
    const name = fitText(ctx, entry.agentName, LABEL_WIDTH - 8)
    const models = formatTimelineModels(entry.models)
    if (models) {
      ctx.fillText(name, LABEL_WIDTH - 6, y + ROW_HEIGHT / 2 - 1)
      ctx.font = MODEL_FONT
      ctx.fillStyle = COLORS.textMuted
      ctx.fillText(fitText(ctx, models, LABEL_WIDTH - 8), LABEL_WIDTH - 6, y + ROW_HEIGHT / 2 + 8)
      ctx.font = FONT
    } else {
      ctx.fillText(name, LABEL_WIDTH - 6, y + ROW_HEIGHT / 2 + 3)
    }

    // Background track
    const trackY = y + 4
    const trackH = ROW_HEIGHT - 8
    ctx.fillStyle = COLORS.holoBg03
    ctx.fillRect(LABEL_WIDTH, trackY, barWidth, trackH)

    // Vertical marker lines
    ctx.fillStyle = COLORS.panelSeparator
    for (const t of markers) {
      const x = LABEL_WIDTH + ((t - minTime) / timeSpan) * barWidth
      ctx.fillRect(x, trackY, 1, trackH)
    }

    // Blocks
    for (const block of entry.blocks) {
      const blockStart = ((block.startTime - minTime) / timeSpan) * barWidth
      const blockEndTime = block.endTime ?? currentTime
      const blockEnd = ((blockEndTime - minTime) / timeSpan) * barWidth
      const blockW = Math.max(blockEnd - blockStart, 1)
      const x = LABEL_WIDTH + blockStart

      // Block fill
      ctx.fillStyle = block.color
      ctx.fillRect(x, trackY + 1, blockW, trackH - 2)

      // Label inside block if wide enough
      if (blockW > 40) {
        ctx.save()
        ctx.beginPath()
        ctx.rect(x, trackY, blockW, trackH)
        ctx.clip()
        ctx.fillStyle = COLORS.void
        ctx.textAlign = 'left'
        ctx.fillText(tLabel(block.label), x + 4, trackY + trackH / 2 + 3)
        ctx.restore()
      }
    }

    // Playhead
    const playheadX = LABEL_WIDTH + ((currentTime - minTime) / timeSpan) * barWidth
    ctx.fillStyle = COLORS.holoHot
    ctx.fillRect(playheadX, trackY, 2, trackH)
  }

  // ── Time labels: stay in view while the rows scroll under them ──
  ctx.fillStyle = COLORS.glassBg
  ctx.fillRect(0, scrollTop, width, HEADER_HEIGHT)
  ctx.textAlign = 'center'
  ctx.fillStyle = COLORS.textMuted
  for (const t of markers) {
    const x = LABEL_WIDTH + ((t - minTime) / timeSpan) * barWidth
    ctx.fillText(clockLabel(t), x, scrollTop + HEADER_HEIGHT - 6)
  }

  ctx.restore()
}

// ─── Component ──────────────────────────────────────────────────────────────

export function TimelinePanel({ visible, timelineEntries, currentTime, known, onClose }: TimelinePanelProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const language = useLanguage()
  const [scrollTop, setScrollTop] = useState(0)

  const sortedEntries = useMemo(() => {
    if (!visible) return []
    return Array.from(timelineEntries.values(), e => ({ ...e, agentName: known.has(e.agentId) ? agentTitle(known.get(e.agentId)!) : e.agentName }))
      .sort((a, b) => a.startTime - b.startTime)
  }, [visible, timelineEntries, known, language])

  const canvasHeight = HEADER_HEIGHT + sortedEntries.length * ROW_HEIGHT

  // Labels are truncated to fit; show the full name and models on hover
  const handleMouseMove = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const row = Math.floor((e.nativeEvent.offsetY - HEADER_HEIGHT) / ROW_HEIGHT)
    const entry = row >= 0 ? sortedEntries[row] : undefined
    const title = entry ? rowTooltip(entry) : ''
    if (e.currentTarget.title !== title) e.currentTarget.title = title
  }, [sortedEntries])

  useEffect(() => {
    if (!visible) return
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    // Use the scroll container's clientWidth (excludes scrollbar) for a snug fit
    const scrollContainer = canvas.parentElement
    const width = scrollContainer?.clientWidth ?? canvas.clientWidth
    const dpr = window.devicePixelRatio || 1
    canvas.width = width * dpr
    canvas.height = canvasHeight * dpr
    canvas.style.width = `${width}px`
    canvas.style.height = `${canvasHeight}px`

    drawTimeline(ctx, sortedEntries, currentTime, width, canvasHeight, dpr, scrollTop)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- redraw on every prop change (component only re-renders on data/time updates)
  }, [visible, sortedEntries, currentTime, canvasHeight, scrollTop, language])

  if (!visible) return null

  return (
    <BottomPanel
      title={t('CRONOLOGÍA')} onClose={onClose}
      summary={
        <div className="flex-1 h-4 flex flex-wrap justify-end gap-x-3 overflow-hidden">
          {LEGEND_ITEMS.map(item => (
            <span key={item.label} className="h-4 flex items-center gap-1" style={{ color: COLORS.textMuted }}>
              <span className="w-2 h-2 rounded-sm" style={{ background: item.color }} />{t(item.label)}
            </span>
          ))}
        </div>
      }
    >
      <div
        onScroll={e => setScrollTop(e.currentTarget.scrollTop)}
        className="flex-1 min-h-0 overflow-x-hidden overflow-y-auto" style={{ scrollbarGutter: 'stable' }}
      >
        <canvas ref={canvasRef} style={{ display: 'block' }} onMouseMove={handleMouseMove} />
      </div>
    </BottomPanel>
  )
}
