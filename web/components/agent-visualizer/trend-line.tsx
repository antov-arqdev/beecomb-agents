// Part of Beecomb Agents (Apache-2.0); see NOTICE.
import { useId } from 'react'
import { COLORS } from '@/lib/colors'
import type { TrendPoint } from '@/lib/machine-history'

const DOT = 4
/** Room for the value at the right of the dot */
const VALUE_WIDTH = 52
const CHAR_WIDTH = 6

const labelWidth = (value: string) => value.length * CHAR_WIDTH + 4

/** A dot with its value beside it: after it, or before when there is no room. */
function Mark({ point, value, height, color = COLORS.textPrimary, before = false }: {
  point: TrendPoint; value: string; height: number; color?: string; before?: boolean
}) {
  const y = Math.min(height - 2, Math.max(2, point.y))
  const x = before ? point.x - DOT - 1 - labelWidth(value) : point.x + DOT + 1
  return (
    <>
      {/* Over the line, so it needs its own background */}
      <rect x={x} y={y - 6} width={labelWidth(value)} height="12" rx="2" fill={COLORS.glassBg} />
      <text x={x + 2} y={y} dominantBaseline="central" fontSize="10" fontWeight="600" fill={color}>{value}</text>
      <circle cx={point.x} cy={point.y} r={DOT} fill={color} stroke={COLORS.glassBg} strokeWidth="2" />
    </>
  )
}

/** How a value has changed. The dot at the end stays on the current value; a second
 *  one follows the pointer, to compare what there was with what there is. */
export function TrendLine({ points, width, height, value, hovered, hoveredValue, onHover, label }: {
  points: TrendPoint[]; width: number; height: number; label: string
  /** Current value, short */
  value: string
  hovered: TrendPoint | null
  hoveredValue: string
  onHover: (point: TrendPoint | null) => void
}) {
  const gradient = useId()
  const last = points[points.length - 1]
  if (!last) return null
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join('')
  // Room around the box so that the dot is never cut
  const viewBox = `0 ${-DOT - 1} ${width + VALUE_WIDTH} ${height + 2 * DOT + 2}`

  return (
    <svg
      role="img" aria-label={label} width={width + VALUE_WIDTH} height={height + 2 * DOT + 2} viewBox={viewBox} className="block cursor-ew-resize" style={{ touchAction: 'none' }}
      onPointerDown={e => e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerLeave={() => onHover(null)}
      onPointerMove={e => {
        const x = e.clientX - e.currentTarget.getBoundingClientRect().left
        onHover(points.reduce((best, p) => (Math.abs(p.x - x) < Math.abs(best.x - x) ? p : best)))
      }}
    >
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={COLORS.holoBase} stopOpacity="0.35" />
          <stop offset="1" stopColor={COLORS.holoBase} stopOpacity="0.05" />
        </linearGradient>
      </defs>
      <line x1="0" x2={width} y1={height} y2={height} stroke={COLORS.glassBorder} strokeWidth="1" />
      <path d={`${line}L${last.x},${height}L${points[0].x.toFixed(1)},${height}Z`} fill={`url(#${gradient})`} />
      <path d={line} fill="none" stroke={COLORS.holoBase} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      <Mark point={last} value={value} height={height} />
      {hovered && hovered !== last && (
        <>
          <line x1={hovered.x} x2={hovered.x} y1="0" y2={height} stroke={COLORS.textMuted} strokeWidth="1" />
          <Mark point={hovered} value={hoveredValue} height={height} color={COLORS.tool} before={hovered.x + labelWidth(hoveredValue) + 2 * DOT > width} />
        </>
      )}
    </svg>
  )
}
