// Modified from Agent Flow 0.9.7 (Apache-2.0); see NOTICE.
import type { Agent, ToolCallNode } from '@/lib/agent-types'
import { TOOL_LAYOUT, type ToolLayout } from '@/lib/tool-layout'
import { COLORS } from '@/lib/colors'
import { TOOL_DRAW } from '@/lib/canvas-constants'
import { HONEYCOMB } from '@/lib/honeycomb'
import { toolProgress, type ProgressTone } from '@/lib/tool-progress'
import type { WatchItem } from '@/lib/bridge-types'
import { alphaHex } from '@/lib/utils'
import { watchOfAgent, watchOfCall } from '@/lib/watch'
import { truncateText, drawHexagon } from './draw-misc'
import { wrapText } from './draw-bubbles'

const wrappedByText = new Map<string, string[]>()
const WRAP_CACHE_MAX = 200

function wrapCached(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const key = `${max}\n${text}`
  let lines = wrappedByText.get(key)
  if (!lines) {
    lines = wrapText(ctx, text, HONEYCOMB.textWidth).filter(line => line.trim())
    if (lines.length > max) lines = [...lines.slice(0, max - 1), truncateText(ctx, `${lines[max - 1]} ${lines[max]}`, HONEYCOMB.textWidth)]
    if (wrappedByText.size >= WRAP_CACHE_MAX) wrappedByText.clear()
    wrappedByText.set(key, lines)
  }
  return lines
}

const TONES: Record<ProgressTone, string> = {
  text: COLORS.textPrimary, dim: COLORS.textDim, running: COLORS.tool, done: COLORS.return, warning: COLORS.tool, error: COLORS.error,
}

export const MINI_SYMBOLS: Record<string, string> = {
  Bash: '$', Read: 'R', Edit: 'E', Write: 'W', Grep: '?', Glob: '*', Agent: 'A', Task: 'A',
  WebFetch: '@', WebSearch: '@', 'Esperando al modelo': '…', 'Generando respuesta': '✎',
}

function toolColor(tool: ToolCallNode, watch?: WatchItem): string {
  const isStuck = tool.state === 'running' && watch !== undefined && (watch.since !== undefined || watch.closing)
  return tool.state === 'error' || isStuck ? COLORS.error : tool.state === 'running' ? COLORS.tool : COLORS.return
}

/** Collapsed calls: small nodes on their agent's line, plus how many more there are. */
export function drawMiniTools(
  ctx: CanvasRenderingContext2D, agents: Map<string, Agent>, toolCalls: Map<string, ToolCallNode>, layout: ToolLayout, time: number,
  watch: readonly WatchItem[] = [],
) {
  ctx.save()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = TOOL_DRAW.miniFont
  for (const tool of toolCalls.values()) {
    if (tool.view !== 'mini') continue
    const color = toolColor(tool, watchOfCall(watch, tool))
    const pulse = tool.state === 'running' ? 1 + Math.sin(time * 5) * 0.12 : 1
    ctx.globalAlpha = tool.opacity * (agents.get(tool.agentId)?.opacity ?? 0)
    drawHexagon(ctx, tool.x, tool.y, TOOL_LAYOUT.miniRadius * pulse)
    ctx.fillStyle = COLORS.void
    ctx.fill()
    ctx.fillStyle = color + '30'
    ctx.fill()
    ctx.strokeStyle = color
    ctx.lineWidth = 1.2
    ctx.stroke()
    ctx.fillStyle = color
    ctx.fillText(MINI_SYMBOLS[tool.toolName] ?? tool.toolName.charAt(0).toUpperCase(), tool.x, tool.y + 0.5)
  }
  for (const [agentId, { x, y, count }] of layout.overflow) {
    ctx.globalAlpha = agents.get(agentId)?.opacity ?? 0
    ctx.fillStyle = COLORS.void
    ctx.beginPath()
    ctx.roundRect(x - 13, y - 8, 26, 16, 8)
    ctx.fill()
    ctx.fillStyle = COLORS.textPrimary
    ctx.fillText(`+${count}`, x, y)
  }
  ctx.restore()
}

/** Calls of the expanded agent, each filling a cell: what it works on, for how long and how it goes. */
export function drawToolCalls(
  ctx: CanvasRenderingContext2D,
  agents: Map<string, Agent>,
  toolCalls: Map<string, ToolCallNode>,
  time: number,
  selectedToolCallId?: string | null,
  watch: readonly WatchItem[] = [],
) {
  const now = Date.now()
  const launched = new Map([...agents.values()].flatMap(a => (a.launchedBy ? [[a.launchedBy, a] as [string | undefined, Agent]] : [])))
  for (const [id, tool] of toolCalls) {
    if (tool.view !== 'cell') continue
    const isRunning = tool.state === 'running'
    const isError = tool.state === 'error'
    const child = launched.get(tool.toolUseId)
    const known = child ? watchOfAgent(watch, child) : watchOfCall(watch, tool)
    const color = toolColor(tool, known)
    const wallAlpha = isRunning ? 0.6 + Math.sin(time * 4) * 0.25 : isError ? 0.7 : 0.35

    ctx.save()
    ctx.globalAlpha = tool.opacity
    drawHexagon(ctx, tool.x, tool.y, HONEYCOMB.radius)
    // Opaque: lines pass behind it
    ctx.fillStyle = COLORS.void
    ctx.fill()
    ctx.fillStyle = color + alphaHex(id === selectedToolCallId ? 0.12 : 0.05)
    ctx.fill()
    ctx.strokeStyle = color + alphaHex(id === selectedToolCallId ? 1 : wallAlpha)
    ctx.lineWidth = isRunning ? 1.8 : 1.2
    ctx.stroke()

    const { title, lines, status } = toolProgress(tool, child, toolCalls.values(), now, known)
    ctx.font = TOOL_DRAW.font
    const rows = [...lines, status].flatMap(({ text, tone, max = 1 }) => wrapCached(ctx, text, max).map(row => ({ row, tone })))
    const height = TOOL_DRAW.titleH + rows.length * TOOL_DRAW.lineH
    const top = tool.y - height / 2

    // Plate that keeps the line behind from crossing the text
    ctx.fillStyle = COLORS.void
    ctx.beginPath()
    ctx.roundRect(tool.x - HONEYCOMB.textWidth / 2 - 5, top - 5, HONEYCOMB.textWidth + 10, height + 10, 4)
    ctx.fill()

    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    rows.forEach(({ row, tone }, i) => {
      ctx.fillStyle = TONES[tone]
      ctx.fillText(row, tool.x, top + TOOL_DRAW.titleH + i * TOOL_DRAW.lineH)
    })
    ctx.fillStyle = color
    ctx.font = TOOL_DRAW.titleFont
    ctx.fillText(truncateText(ctx, title, HONEYCOMB.textWidth), tool.x, top)
    ctx.restore()
  }
}
