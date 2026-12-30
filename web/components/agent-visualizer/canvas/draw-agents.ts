// Modified from Agent Flow 0.9.7 (Apache-2.0); see NOTICE.
import { plural, t } from '@/lib/i18n'
import { resourcesLine } from '@/lib/resources'
import type { AgentResources, WatchItem } from '@/lib/bridge-types'
import { attemptText, watchLine, watchOfAgent } from '@/lib/watch'
import { Agent, NODE, ANIM } from '@/lib/agent-types'
import { COLORS, getStateColor } from '@/lib/colors'
import {
  AGENT_DRAW, CONTEXT_BAR, STATS_OVERLAY,
} from '@/lib/canvas-constants'
import { alphaHex, formatTokensShort, agentTitle, agentModelLines } from '@/lib/utils'
import { cellCentre, HONEYCOMB } from '@/lib/honeycomb'
import { measureTextCached } from './render-cache'
import { costLine } from './draw-cost'
import { modelBrand } from '@/lib/model-brands'
import { MODEL_LOGOS, MODEL_LOGO_VIEWBOX } from '@/lib/model-logos'
import { AGENT_ROLES, type AgentRole } from '@/lib/agent-roles'
import { truncateText, drawHexagon } from './draw-misc'
import { getAgentGlowSprite } from './render-cache'

const logoPaths = new Map<string, Path2D>()

/** Logo of the model the agent runs, in its maker's colours. Until the model is
 *  known, falls back to the runtime's: Codex, or Claude by default. */
export function drawAgentBrand(
  ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number,
  agent: Pick<Agent, 'runtime' | 'model' | 'modelFamily'>,
) {
  const brand = modelBrand(agent.model, agent.modelFamily) ?? (agent.runtime === 'codex' ? 'openai' : agent.model ? 'ollama' : 'claude')
  const scale = (r * AGENT_DRAW.modelLogoScale) / MODEL_LOGO_VIEWBOX
  ctx.save()
  ctx.translate(cx, cy)
  ctx.scale(scale, scale)
  ctx.translate(-MODEL_LOGO_VIEWBOX / 2, -MODEL_LOGO_VIEWBOX / 2)
  const baseAlpha = ctx.globalAlpha
  for (const { d, color, opacity = 1, rule = 'evenodd', gradient } of MODEL_LOGOS[brand]) {
    let path = logoPaths.get(d)
    if (!path) { path = new Path2D(d); logoPaths.set(d, path) }
    ctx.fillStyle = color
    if (gradient) {
      const fill = ctx.createLinearGradient(...gradient.line)
      for (const [offset, stop] of gradient.stops) fill.addColorStop(offset, stop)
      ctx.fillStyle = fill
    }
    ctx.globalAlpha = baseAlpha * opacity
    ctx.fill(path, rule)
  }
  ctx.restore()
}

/** Tint and title of each group of agents. */
export function drawAgentGroups(ctx: CanvasRenderingContext2D, agents: Map<string, Agent>) {
  const groups = new Map<AgentRole, Agent[]>()
  for (const agent of agents.values()) {
    if (!agent.role) continue
    const members = groups.get(agent.role)
    if (members) members.push(agent)
    else groups.set(agent.role, [agent])
  }
  for (const [role, members] of groups) {
    const { label, color } = AGENT_ROLES[role]
    ctx.save()
    ctx.globalAlpha = Math.max(...members.map(a => a.opacity))
    for (const agent of members) {
      const cell = cellCentre(agent)
      drawHexagon(ctx, cell.x, cell.y, HONEYCOMB.radius + AGENT_DRAW.groupPadding)
      ctx.fillStyle = color + '1c'
      ctx.fill()
      ctx.strokeStyle = color
      ctx.lineWidth = 2
      ctx.stroke()
    }
    const top = members.reduce((a, b) => (b.y < a.y || (b.y === a.y && b.x < a.x) ? b : a))
    const x = top.x, y = cellCentre(top).y - HONEYCOMB.radius - AGENT_DRAW.groupTitleGap
    ctx.font = AGENT_DRAW.groupFont
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const text = t(label).toUpperCase()
    const width = measureTextCached(ctx, text) + 14
    ctx.fillStyle = COLORS.void
    ctx.strokeStyle = color
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.roundRect(x - width / 2, y - 9, width, 18, 9)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = color
    ctx.fillText(text, x, y)
    ctx.restore()
  }
}

function drawDepthShadow(ctx: CanvasRenderingContext2D, agent: Agent, r: number) {
  ctx.save()
  ctx.shadowColor = 'rgba(0, 0, 0, 0.5)'
  ctx.shadowBlur = AGENT_DRAW.shadowBlur
  ctx.shadowOffsetX = AGENT_DRAW.shadowOffsetX
  ctx.shadowOffsetY = AGENT_DRAW.shadowOffsetY
  drawHexagon(ctx, agent.x, agent.y, r * 0.9)
  ctx.fillStyle = COLORS.cardBgFaintOverlay
  ctx.fill()
  ctx.restore()
}

function drawAgentGlow(ctx: CanvasRenderingContext2D, agent: Agent, r: number, color: string, isHovered: boolean, isSelected: boolean, isWaiting: boolean) {
  const glowR = r + AGENT_DRAW.glowPadding
  const glowAlpha = isHovered || isSelected ? 0.35 : isWaiting ? 0.3 : agent.state === 'thinking' ? 0.2 : 0.1
  // Pre-rendered glow sprite instead of per-frame gradient creation
  const sprite = getAgentGlowSprite(color, Math.round(r * 0.5), Math.ceil(glowR), alphaHex(glowAlpha))
  ctx.drawImage(sprite, agent.x - Math.ceil(glowR), agent.y - Math.ceil(glowR))

  // Ambient outer hex ring
  drawHexagon(ctx, agent.x, agent.y, r + AGENT_DRAW.outerRingOffset)
  ctx.strokeStyle = color + '25'
  ctx.lineWidth = 1
  ctx.stroke()

  // Inner hex fill
  drawHexagon(ctx, agent.x, agent.y, r)
  ctx.fillStyle = COLORS.void
  ctx.fill()
}

function drawScanline(ctx: CanvasRenderingContext2D, agent: Agent, r: number, color: string, isHovered: boolean, isWaiting: boolean, time: number) {
  const scanSpeed = agent.state === 'thinking' || isHovered || isWaiting ? ANIM.scanline.thinking : ANIM.scanline.normal
  const scanY = agent.y - r + ((time * scanSpeed) % (r * 2))
  ctx.save()
  drawHexagon(ctx, agent.x, agent.y, r)
  ctx.clip()
  const scanGrad = ctx.createLinearGradient(agent.x, scanY - AGENT_DRAW.scanlineHalfH, agent.x, scanY + AGENT_DRAW.scanlineHalfH)
  const scanAlpha = isHovered ? '35' : '20'
  scanGrad.addColorStop(0, color + '00')
  scanGrad.addColorStop(0.5, color + scanAlpha)
  scanGrad.addColorStop(1, color + '00')
  ctx.fillStyle = scanGrad
  ctx.fillRect(agent.x - r, scanY - AGENT_DRAW.scanlineHalfH, r * 2, AGENT_DRAW.scanlineWidth)
  ctx.restore()
}

function drawStateRing(ctx: CanvasRenderingContext2D, agent: Agent, r: number, color: string, isHovered: boolean, isSelected: boolean, isWaiting: boolean, time: number) {
  drawHexagon(ctx, agent.x, agent.y, r)
  ctx.strokeStyle = color
  ctx.lineWidth = (isSelected || isHovered) ? 2.5 : 2
  if (agent.state === 'complete') {
    ctx.setLineDash([4, 4])
    ctx.strokeStyle = color + '60'
  } else if (isWaiting) {
    ctx.setLineDash([6, 4])
    ctx.lineDashOffset = -time * AGENT_DRAW.waitingDashSpeed
    ctx.lineWidth = 2.5
  }
  ctx.stroke()
  ctx.setLineDash([])
  ctx.lineDashOffset = 0
}

/** Lock on the corner of the node while the agent waits for a permission. */
function drawLockBadge(ctx: CanvasRenderingContext2D, x: number, y: number, color: string) {
  ctx.fillStyle = COLORS.void
  ctx.strokeStyle = color
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.arc(x, y, 8, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.roundRect(x - 3.5, y - 1, 7, 5, 1)
  ctx.fill()
  ctx.beginPath()
  ctx.arc(x, y - 1, 2.3, Math.PI, 0)
  ctx.stroke()
}

/** Logos go over the finished frame: the bloom adds light and would change
 *  the makers' colours. */
export function drawAgentLogos(ctx: CanvasRenderingContext2D, agents: Map<string, Agent>, time: number) {
  for (const agent of agents.values()) {
    const r = nodeRadius(agent, time)
    ctx.save()
    ctx.globalAlpha = agent.opacity
    drawHexagon(ctx, agent.x, agent.y, r * AGENT_DRAW.logoTileScale)
    ctx.fillStyle = COLORS.logoTile
    ctx.fill()
    drawAgentBrand(ctx, agent.x, agent.y, r, agent)
    if (agent.state === 'waiting_permission') {
      drawLockBadge(ctx, agent.x + r * 0.8, agent.y - r * 0.6, getStateColor(agent.state))
    }
    ctx.restore()
  }
}

function nodeRadius(agent: Agent, time: number): number {
  const breathe = agent.state === 'waiting_permission'
    ? Math.sin(time * AGENT_DRAW.waitingBreatheSpeed) * AGENT_DRAW.waitingBreatheAmp + 1
    : agent.state === 'thinking'
    ? Math.sin(time * ANIM.breathe.thinkingSpeed) * ANIM.breathe.thinkingAmp + 1
    : agent.state === 'idle' ? Math.sin(time * ANIM.breathe.idleSpeed) * ANIM.breathe.idleAmp + 1 : 1
  return (agent.isMain ? NODE.radiusMain : NODE.radiusSub) * breathe * agent.scale
}

function drawWaitingRipples(ctx: CanvasRenderingContext2D, agent: Agent, r: number, color: string, time: number) {
  // Radar ripples — 2 concentric rings expanding outward, staggered
  for (let i = 0; i < 2; i++) {
    const ripplePhase = ((time * 0.65 + i * 0.5) % 1.0)
    const rippleR = r + AGENT_DRAW.rippleInnerOffset + ripplePhase * AGENT_DRAW.rippleMaxExpand
    const rippleAlpha = (1 - ripplePhase) * AGENT_DRAW.rippleMaxAlpha
    ctx.beginPath()
    drawHexagon(ctx, agent.x, agent.y, rippleR)
    ctx.strokeStyle = color + alphaHex(rippleAlpha)
    ctx.lineWidth = 1.5 * (1 - ripplePhase)
    ctx.stroke()
  }
}

/** Name, model, effort, context and cost, on a plate that keeps the lines behind readable. */
function drawAgentLabel(ctx: CanvasRenderingContext2D, agent: Agent, r: number, isHovered: boolean, usage?: string, watch?: WatchItem) {
  const filled = agent.tokensUsed / agent.tokensMax
  const percent = `${Math.round(filled * 100)}%`
  const known = watch && watchLine(watch, Date.now())
  const alert = known && [known.text, known.isStuck ? attemptText(watch) : undefined].filter(Boolean).join(' · ')
  const details = [
    alert,
    ...agentModelLines(agent),
    `${t('Contexto')}: ${formatTokensShort(agent.tokensUsed)} / ${formatTokensShort(agent.tokensMax)} (${percent})`,
    usage,
    costLine(agent),
  ].filter((line): line is string => Boolean(line))

  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  const top = agent.y + r + AGENT_DRAW.labelYOffset
  const maxWidth = AGENT_DRAW.labelMaxWidth
  const height = AGENT_DRAW.modelLineYOffset + details.length * AGENT_DRAW.modelLineHeight

  ctx.font = AGENT_DRAW.detailFont
  const width = Math.min(maxWidth, Math.max(60, ...details.map(line => measureTextCached(ctx, line)))) + 10
  ctx.fillStyle = COLORS.void
  ctx.beginPath()
  ctx.roundRect(agent.x - width / 2, top - 3, width, height + 8, 4)
  ctx.fill()

  ctx.fillStyle = COLORS.textPrimary
  ctx.font = AGENT_DRAW.titleFont
  ctx.fillText(truncateText(ctx, agentTitle(agent), maxWidth), agent.x, top)

  ctx.font = AGENT_DRAW.detailFont
  details.forEach((line, i) => {
    ctx.fillStyle = i === 0 && alert ? (known.isStuck ? COLORS.error : COLORS.tool) : isHovered ? COLORS.textPrimary : COLORS.textDim
    ctx.fillText(truncateText(ctx, line, maxWidth), agent.x, top + AGENT_DRAW.modelLineYOffset + i * AGENT_DRAW.modelLineHeight)
  })

  // Context bar
  const barWidth = CONTEXT_BAR.width
  const barX = agent.x - barWidth / 2
  const barY = top + height
  ctx.fillStyle = COLORS.holoBorder06
  ctx.fillRect(barX, barY, barWidth, CONTEXT_BAR.barHeight)
  ctx.fillStyle = filled > CONTEXT_BAR.criticalThreshold ? COLORS.error : filled > CONTEXT_BAR.warningThreshold ? COLORS.tool : COLORS.holoBase
  ctx.fillRect(barX, barY, barWidth * Math.min(1, filled), CONTEXT_BAR.barHeight)
}

function drawStatsOverlay(ctx: CanvasRenderingContext2D, agent: Agent, r: number) {
  const sy = agent.y - r - STATS_OVERLAY.yOffset
  ctx.fillStyle = COLORS.cardBgDark
  ctx.beginPath()
  ctx.roundRect(agent.x - STATS_OVERLAY.boxWidth / 2, sy, STATS_OVERLAY.boxWidth, STATS_OVERLAY.boxHeight, STATS_OVERLAY.borderRadius)
  ctx.fill()
  ctx.strokeStyle = COLORS.glassBorder
  ctx.lineWidth = 0.5
  ctx.stroke()
  ctx.fillStyle = COLORS.textMuted
  ctx.font = `${STATS_OVERLAY.fontSize}px monospace`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  ctx.fillText(`${plural(agent.toolCalls, 'herramienta', 'herramientas')} \u00B7 ${agent.timeAlive.toFixed(1)}s`, agent.x, sy + STATS_OVERLAY.textPaddingY)
}

export function drawAgents(
  ctx: CanvasRenderingContext2D,
  agents: Map<string, Agent>,
  selectedAgentId: string | null,
  hoveredAgentId: string | null,
  showStats: boolean,
  time: number,
  resources?: Record<string, AgentResources>,
  watch: readonly WatchItem[] = [],
) {
  for (const [id, agent] of agents) {
    const known = watchOfAgent(watch, agent)
    const isStuck = known !== undefined && (known.since !== undefined || known.closing === true)
    const color = isStuck ? COLORS.error : getStateColor(agent.state)
    const isHovered = id === hoveredAgentId
    const isSelected = id === selectedAgentId

    const isWaiting = agent.state === 'waiting_permission'

    const r = nodeRadius(agent, time)

    ctx.save()
    ctx.globalAlpha = agent.opacity

    const cell = cellCentre(agent)
    drawHexagon(ctx, cell.x, cell.y, HONEYCOMB.radius)
    ctx.fillStyle = color + (isStuck ? '50' : isHovered || isSelected ? '1c' : '10')
    ctx.fill()

    drawDepthShadow(ctx, agent, r)
    drawAgentGlow(ctx, agent, r, color, isHovered, isSelected, isWaiting)
    drawScanline(ctx, agent, r, color, isHovered, isWaiting, time)
    drawStateRing(ctx, agent, r, color, isHovered, isSelected, isWaiting, time)

    if (isWaiting) {
      drawWaitingRipples(ctx, agent, r, color, time)
    }

    drawAgentLabel(ctx, agent, r, isHovered, resourcesLine(agent, resources?.[id], resources !== undefined), known)

    // Walls last, so the text plate never covers them
    drawHexagon(ctx, cell.x, cell.y, HONEYCOMB.radius)
    ctx.strokeStyle = color
    ctx.lineWidth = isStuck ? 4 : isSelected ? 2.5 : 1.5
    ctx.stroke()

    if (showStats && agent.state !== 'complete') {
      drawStatsOverlay(ctx, agent, r)
    }

    ctx.restore()
  }
}
