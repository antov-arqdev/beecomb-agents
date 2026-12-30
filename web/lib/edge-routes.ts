// Part of Beecomb Agents (Apache-2.0); see NOTICE.
/**
 * Path of each line between two agents. Straight when nothing is in the way;
 * otherwise it goes through the free cells, so it never crosses another agent.
 */

import type { Agent, Edge } from './agent-types'
import { HONEYCOMB, cellCentre, cellToPoint, cellsAround, isSameCell, pointToCell, type Cell, type Point } from './honeycomb'

export type Path = Point[]

/** Room between a line and the walls of the agents it passes by, tool nodes included. */
const CLEARANCE = HONEYCOMB.radius + 14
/** Cells explored before giving up and drawing a straight line */
const MAX_VISITED = 600

export interface EdgeRoutes {
  byEdge: Map<string, Path>
  /** Lines that reach each agent */
  byAgent: Map<string, Path[]>
  key: string
}

export function createEdgeRoutes(): EdgeRoutes {
  return { byEdge: new Map(), byAgent: new Map(), key: '' }
}

export function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x, dy = b.y - a.y
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t)
}

export function distanceToPath(p: Point, path: Path): number {
  let nearest = Infinity
  for (let i = 1; i < path.length; i++) nearest = Math.min(nearest, distanceToSegment(p, path[i - 1], path[i]))
  return nearest
}

/** Route from one node to another around the given obstacles (cell centres). */
export function routeBetween(from: Point, to: Point, obstacles: Point[]): Path {
  const isClear = (a: Point, b: Point) => obstacles.every(o => distanceToSegment(o, a, b) >= CLEARANCE)
  if (isClear(from, to)) return [from, to]

  const cells = freeCellPath(pointToCell(from), pointToCell(to), obstacles)
  if (!cells) return [from, to]
  // Skip every turn that isn't needed
  const points = [from, ...cells.map(c => cellCentre(cellToPoint(c))), to]
  const path = [from]
  for (let i = 0; i < points.length - 1;) {
    let next = points.length - 1
    while (next > i + 1 && !isClear(points[i], points[next])) next--
    path.push(points[next])
    i = next
  }
  return path
}

function freeCellPath(from: Cell, to: Cell, obstacles: Point[]): Cell[] | null {
  const keyOf = (c: Cell) => `${c.q},${c.r}`
  const blocked = new Set(obstacles.map(o => keyOf(pointToCell({ x: o.x, y: o.y - HONEYCOMB.nodeOffsetY }))))
  const cameFrom = new Map<string, Cell | null>([[keyOf(from), null]])
  const queue = [from]
  for (let i = 0; i < queue.length && i < MAX_VISITED; i++) {
    const cell = queue[i]
    if (isSameCell(cell, to)) {
      const path: Cell[] = []
      for (let c = cameFrom.get(keyOf(cell)); c && !isSameCell(c, from); c = cameFrom.get(keyOf(c))) path.unshift(c)
      return path
    }
    for (const next of cellsAround(cell)) {
      if (cameFrom.has(keyOf(next)) || blocked.has(keyOf(next))) continue
      cameFrom.set(keyOf(next), cell)
      queue.push(next)
    }
  }
  return null
}

/** Refresh the routes when an agent appears, moves or leaves. */
export function updateEdgeRoutes(routes: EdgeRoutes, edges: Edge[], agents: Map<string, Agent>): void {
  const links = edges.filter(e => agents.has(e.from) && agents.has(e.to))
  const key = [...agents.values()].map(a => `${a.id}:${Math.round(a.x)},${Math.round(a.y)}`).join('|') + '#' + links.map(e => e.id).join('|')
  if (key === routes.key) return
  routes.key = key
  routes.byEdge.clear()
  routes.byAgent.clear()
  for (const edge of links) {
    const from = agents.get(edge.from)!, to = agents.get(edge.to)!
    const obstacles = [...agents.values()].filter(a => a !== from && a !== to).map(cellCentre)
    const path = routeBetween({ x: from.x, y: from.y }, { x: to.x, y: to.y }, obstacles)
    routes.byEdge.set(edge.id, path)
    for (const id of [edge.from, edge.to]) routes.byAgent.set(id, [...(routes.byAgent.get(id) ?? []), path])
  }
}

/** Point at a share (0 to 1) of the path's length, with the direction it goes in. */
export function pointOnPath(path: Path, share: number): Point & { dx: number; dy: number } {
  const lengths = path.slice(1).map((p, i) => Math.hypot(p.x - path[i].x, p.y - path[i].y))
  let left = lengths.reduce((a, b) => a + b, 0) * Math.max(0, Math.min(1, share))
  let i = 0
  while (i < lengths.length - 1 && left > lengths[i]) left -= lengths[i++]
  const a = path[i], b = path[i + 1], length = lengths[i] || 1
  const dx = (b.x - a.x) / length, dy = (b.y - a.y) / length
  return { x: a.x + dx * left, y: a.y + dy * left, dx, dy }
}
