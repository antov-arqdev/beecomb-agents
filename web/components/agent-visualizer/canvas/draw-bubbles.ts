// Modified from Agent Flow 0.9.7 (Apache-2.0); see NOTICE.
import { t } from '@/lib/i18n'
import type { Agent } from '@/lib/agent-types'
import { COLORS, withAlpha } from '@/lib/colors'
import { BUBBLE_DRAW } from '@/lib/canvas-constants'
import { HONEYCOMB, type Point } from '@/lib/honeycomb'
import { speakerLabel } from '@/lib/model-brands'
import { bubbleAlpha } from './bubble-utils'
import { drawHexagon } from './draw-misc'
import { measureTextCached } from './render-cache'

/** Latest message of the expanded agent, inside its own cell. */
export function drawExpandedMessage(
  ctx: CanvasRenderingContext2D, agent: Agent | undefined, centre: Point | undefined, time: number,
) {
  if (!agent || !centre) return
  const bubble = agent.messageBubbles[agent.messageBubbles.length - 1]
  if (!bubble) return
  const alpha = bubbleAlpha(time - bubble.time, agent.opacity)
  if (alpha < 0.01) return

  const isThinking = bubble.role === 'thinking'
  const wallColor = isThinking ? COLORS.bubbleThinkingBase : COLORS.bubbleAssistantBase
  const textColor = isThinking ? COLORS.roleThinkingText : COLORS.roleAssistantText
  const { x, y } = centre

  ctx.save()
  ctx.globalAlpha = alpha
  drawHexagon(ctx, x, y, HONEYCOMB.radius)
  ctx.fillStyle = COLORS.void
  ctx.fill()
  ctx.fillStyle = withAlpha(wallColor, 0.08)
  ctx.fill()
  ctx.strokeStyle = withAlpha(wallColor, 0.35)
  ctx.lineWidth = 1.2
  ctx.stroke()

  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  ctx.font = BUBBLE_DRAW.font
  let lines = bubble._cachedWrappedLines
  if (!lines) {
    lines = wrapText(ctx, t(bubble.text), HONEYCOMB.textWidth).filter(line => line.trim())
    if (lines.length > BUBBLE_DRAW.maxLines) lines = [...lines.slice(0, BUBBLE_DRAW.maxLines - 1), '…']
    bubble._cachedWrappedLines = lines
  }
  const top = y - (BUBBLE_DRAW.headerH + lines.length * BUBBLE_DRAW.lineH) / 2

  ctx.fillStyle = textColor
  lines.forEach((line, i) => ctx.fillText(line, x, top + BUBBLE_DRAW.headerH + i * BUBBLE_DRAW.lineH))
  ctx.font = BUBBLE_DRAW.labelFont
  ctx.fillStyle = textColor + '90'
  ctx.fillText(isThinking ? t('Pensando').toUpperCase() : speakerLabel(agent), x, top)
  ctx.restore()
}

/** Word-wrap text into lines that fit within maxW pixels, preserving newlines.
 *  Force-breaks long unbroken tokens (paths, URLs) that exceed maxW. */
export function wrapText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const lines: string[] = []
  // Split on explicit newlines first to preserve line breaks
  const paragraphs = text.split('\n')
  for (const para of paragraphs) {
    if (para.trim() === '') {
      lines.push('') // preserve blank lines
      continue
    }
    // Word-wrap within each paragraph, preserving leading whitespace
    const leadingMatch = para.match(/^(\s*)/)
    const leading = leadingMatch ? leadingMatch[1] : ''
    const words = para.trimStart().split(/\s+/)
    let currentLine = leading
    for (const word of words) {
      const test = currentLine.trimStart() ? `${currentLine} ${word}` : `${currentLine}${word}`
      if (measureTextCached(ctx, test) > maxW && currentLine.trimStart()) {
        lines.push(currentLine)
        currentLine = leading + word
      } else {
        currentLine = test
      }
      // Force-break if a single token still exceeds maxW
      while (measureTextCached(ctx, currentLine) > maxW && currentLine.length > 1) {
        let breakAt = currentLine.length - 1
        while (breakAt > 1 && measureTextCached(ctx, currentLine.slice(0, breakAt)) > maxW) { breakAt-- }
        lines.push(currentLine.slice(0, breakAt))
        currentLine = leading + currentLine.slice(breakAt)
      }
    }
    if (currentLine) lines.push(currentLine)
  }
  return lines.length > 0 ? lines : ['']
}
