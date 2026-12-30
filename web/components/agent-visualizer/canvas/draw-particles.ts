// Modified from Agent Flow 0.9.7 (Apache-2.0); see NOTICE.
import { Agent, Particle, Edge, BEAM, FX } from '@/lib/agent-types'
import { COLORS } from '@/lib/colors'
import { PARTICLE_DRAW } from '@/lib/canvas-constants'
import { alphaHex } from '@/lib/utils'
import { pointOnPath, type EdgeRoutes } from '@/lib/edge-routes'
import { getGlowSprite } from './render-cache'

/** Pre-build edge lookup map. Call once per frame, pass to drawParticles. */
export function buildEdgeMap(edges: Edge[]): Map<string, Edge> {
  const map = new Map<string, Edge>()
  for (const e of edges) map.set(e.id, e)
  return map
}

export function drawParticles(
  ctx: CanvasRenderingContext2D,
  particles: Particle[],
  edgeMap: Map<string, Edge>,
  agents: Map<string, Agent>,
  routes: EdgeRoutes,
  time: number,
) {
  for (const particle of particles) {
    const edge = edgeMap.get(particle.edgeId)
    if (!edge) continue

    const path = routes.byEdge.get(edge.id)
    if (!path) continue

    const t = particle.progress
    // Phase offset from the particle id
    const phase = (particle.id.charCodeAt(5) || 0) * 0.7
    /** Position at a share of the path, swaying to both sides of it */
    const at = (share: number) => {
      const p = pointOnPath(path, share)
      const sway = Math.sin(share * BEAM.wobble.freq + time * BEAM.wobble.timeFreq + phase) * BEAM.wobble.amp * Math.sin(share * Math.PI)
      return { x: p.x - p.dy * sway, y: p.y + p.dx * sway }
    }
    const { x: px, y: py } = at(t)

    ctx.save()
    ctx.globalAlpha = Math.min(agents.get(edge.from)?.opacity ?? 0, agents.get(edge.to)?.opacity ?? 1)

    // Comet trail — flip direction for return particles (progress goes 1→0)
    const isReturn = particle.type === 'return' || particle.type === 'tool_return'
    for (let i = FX.trailSegments; i >= 0; i--) {
      const offset = (i / FX.trailSegments) * BEAM.wobble.trailOffset
      const tt = isReturn
        ? Math.min(1, t + offset)
        : Math.max(0, t - offset)
      const { x: tx, y: ty } = at(tt)
      const alpha = ((FX.trailSegments - i) / FX.trailSegments) * 0.6
      ctx.beginPath()
      ctx.fillStyle = particle.color + alphaHex(alpha)
      ctx.arc(tx, ty, particle.size * ((FX.trailSegments - i) / FX.trailSegments), 0, Math.PI * 2)
      ctx.fill()
    }

    // Glow (pre-rendered sprite instead of per-frame gradient)
    const glowR = PARTICLE_DRAW.glowRadius
    const glowSprite = getGlowSprite(particle.color, glowR, '60', '00')
    ctx.drawImage(glowSprite, px - glowR, py - glowR)

    // Particle core
    ctx.beginPath()
    ctx.fillStyle = particle.color
    ctx.arc(px, py, particle.size, 0, Math.PI * 2)
    ctx.fill()
    ctx.beginPath()
    ctx.fillStyle = COLORS.holoHot + '80'
    ctx.arc(px, py, particle.size * PARTICLE_DRAW.coreHighlightScale, 0, Math.PI * 2)
    ctx.fill()

    ctx.restore()
  }
}
