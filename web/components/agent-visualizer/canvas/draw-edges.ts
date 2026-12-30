// Modified from Agent Flow 0.9.7 (Apache-2.0); see NOTICE.
import { Agent, Particle, Edge, BEAM, ANIM } from '@/lib/agent-types'
import { COLORS } from '@/lib/colors'
import { alphaHex } from '@/lib/utils'
import type { EdgeRoutes, Path } from '@/lib/edge-routes'
import { MIN_VISIBLE_OPACITY } from '@/lib/canvas-constants'

function strokePath(ctx: CanvasRenderingContext2D, path: Path, width: number, color: string, alpha: number) {
  ctx.beginPath()
  ctx.moveTo(path[0].x, path[0].y)
  for (let i = 1; i < path.length - 1; i++) ctx.arcTo(path[i].x, path[i].y, path[i + 1].x, path[i + 1].y, BEAM.cornerRadius)
  ctx.lineTo(path[path.length - 1].x, path[path.length - 1].y)
  ctx.strokeStyle = color + alphaHex(alpha)
  ctx.lineWidth = width
  ctx.stroke()
}

/** Pre-compute active edge IDs from particles. Call once per frame, pass to drawEdges. */
export function getActiveEdgeIds(particles: Particle[]): Set<string> {
  const ids = new Set<string>()
  for (const p of particles) ids.add(p.edgeId)
  return ids
}

export function drawEdges(
  ctx: CanvasRenderingContext2D,
  edges: Edge[],
  agents: Map<string, Agent>,
  routes: EdgeRoutes,
  activeEdgeIds: Set<string>,
  time: number,
) {
  for (const edge of edges) {
    const opacity = Math.min(agents.get(edge.from)?.opacity ?? 0, agents.get(edge.to)?.opacity ?? 0)
    if (opacity < MIN_VISIBLE_OPACITY) continue
    // Tool calls sit on their agent's walls or right around it, so they need no line
    const path = routes.byEdge.get(edge.id)
    if (!path) continue
    const isActive = activeEdgeIds.has(edge.id)
    const alpha = opacity * (isActive ? BEAM.activeAlpha * (Math.sin(time * ANIM.pulseSpeed) * 0.1 + 0.9) : BEAM.idleAlpha)
    strokePath(ctx, path, BEAM.agentWidth, COLORS.holoBase, alpha)
    if (isActive) strokePath(ctx, path, BEAM.agentWidth + BEAM.glowWidth, COLORS.holoBase, BEAM.glowAlpha * opacity)
  }
}
