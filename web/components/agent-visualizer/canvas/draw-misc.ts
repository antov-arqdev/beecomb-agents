// Modified from Agent Flow 0.9.7 (Apache-2.0); see NOTICE.
import { Agent, NODE, CARD, TETHER } from '@/lib/agent-types'
import { COLORS } from '@/lib/colors'
import { measureTextCached } from './render-cache'

/** Truncate text with ellipsis to fit within maxWidth pixels */
export function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (measureTextCached(ctx, text) <= maxWidth) return text
  let lo = 0, hi = text.length
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (measureTextCached(ctx, text.slice(0, mid) + '\u2026') <= maxWidth) lo = mid
    else hi = mid - 1
  }
  return lo > 0 ? text.slice(0, lo) + '\u2026' : '\u2026'
}

export function drawTetherLine(ctx: CanvasRenderingContext2D, agent: Agent, transform: { x: number; y: number; scale: number }, canvasH: number) {
  const r = agent.isMain ? NODE.radiusMain : NODE.radiusSub

  // Match the detail card's fixed middle-left position (glass-card.tsx)
  const screenLeft = CARD.margin
  const screenTop = Math.max(100, (canvasH - CARD.detail.height) / 2)

  // Convert card position (screen space) back to world coords for the tether endpoint
  const endX = (screenLeft - transform.x) / transform.scale
  const endY = (screenTop + CARD.detail.height * 0.3 - transform.y) / transform.scale

  // Start from hex edge toward the card
  const angle = Math.atan2(endY - agent.y, endX - agent.x)
  const startX = agent.x + Math.cos(angle) * r
  const startY = agent.y + Math.sin(angle) * r

  ctx.save()
  ctx.globalAlpha = TETHER.alpha
  ctx.strokeStyle = COLORS.holoBase + TETHER.strokeAlpha
  ctx.lineWidth = TETHER.lineWidth
  ctx.setLineDash(TETHER.dash)
  ctx.beginPath()
  ctx.moveTo(startX, startY)
  const midX = (startX + endX) / 2
  const midY = Math.min(startY, endY) - TETHER.curveOffset
  ctx.quadraticCurveTo(midX, midY, endX, endY)
  ctx.stroke()
  ctx.setLineDash([])

  // Dot at the end
  ctx.beginPath()
  ctx.fillStyle = COLORS.holoBase + '90'
  ctx.arc(endX, endY, TETHER.dotRadius, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

/** Draw a regular hexagon centered at (x, y) */
export function drawHexagon(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number) {
  ctx.beginPath()
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 3) * i - Math.PI / 2
    const px = x + radius * Math.cos(angle)
    const py = y + radius * Math.sin(angle)
    if (i === 0) ctx.moveTo(px, py)
    else ctx.lineTo(px, py)
  }
  ctx.closePath()
}
