// Part of Beecomb Agents (Apache-2.0); see NOTICE.
/**
 * Honeycomb layout: every agent and tool card sits in the centre of a cell of
 * one hexagonal grid (pointy-top, axial coordinates).
 */

export const HONEYCOMB = {
  /** Cell centre to vertex. Fits a node and the lines of text under it. */
  radius: 104,
  /** Empty space between two neighbouring hexagons: their tool nodes fit in it
   *  side by side without touching. */
  gap: 40,
  /** A node sits above its cell's centre, leaving room for its text. */
  nodeOffsetY: 36,
  /** Widest text block that stays inside the walls. */
  textWidth: 150,
  maxRings: 10,
} as const

const SQRT3 = Math.sqrt(3)
/** Distance between the centres of two neighbouring cells */
export const CELL_STEP = HONEYCOMB.radius * SQRT3 + HONEYCOMB.gap
const ROW_STEP = (CELL_STEP * SQRT3) / 2

export interface Point { x: number; y: number }
export interface Cell { q: number; r: number }
type Offset = readonly [number, number]

/** Groups start here, leaving room for the tool calls on each line. */
const GROUP_START_RING = 2
/** Half the angle a group may fill. Under 30° keeps an empty strip between groups. */
const GROUP_HALF_ANGLE = 25

export function cellToPoint({ q, r }: Cell): Point {
  return { x: CELL_STEP * (q + r / 2), y: ROW_STEP * r }
}

export function pointToCell({ x, y }: Point): Cell {
  const r = y / ROW_STEP
  const q = x / CELL_STEP - r / 2
  let rq = Math.round(q), rr = Math.round(r)
  const rs = Math.round(-q - r)
  const dq = Math.abs(rq - q), dr = Math.abs(rr - r), ds = Math.abs(rs + q + r)
  if (dq > dr && dq > ds) rq = -rr - rs
  else if (dr > ds) rr = -rq - rs
  return { q: rq + 0, r: rr + 0 }
}

/** Centre of the cell a node belongs to. */
export function cellCentre(node: Point): Point {
  return { x: node.x, y: node.y + HONEYCOMB.nodeOffsetY }
}

/** Whether a point is inside the cell with this centre. */
export function isInCell(point: Point, centre: Point): boolean {
  const { q, r } = pointToCell({ x: point.x - centre.x, y: point.y - centre.y })
  return q === 0 && r === 0
}

export const isSameCell = (a: Cell, b: Cell) => a.q === b.q && a.r === b.r

const NEIGHBOURS: readonly Offset[] = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]]

export function cellsAround({ q, r }: Cell): Cell[] {
  return NEIGHBOURS.map(([dq, dr]) => ({ q: q + dq, r: r + dr }))
}

const keyOf = (q: number, r: number) => `${q},${r}`
const distance = ([q, r]: Offset) => (Math.abs(q) + Math.abs(r) + Math.abs(q + r)) / 2

/** Every offset within reach, nearest first. */
const ALL_OFFSETS: readonly Offset[] = (() => {
  const offsets: Offset[] = []
  const n = HONEYCOMB.maxRings
  for (let q = -n; q <= n; q++) {
    for (let r = Math.max(-n, -q - n); r <= Math.min(n, -q + n); r++) {
      if (q !== 0 || r !== 0) offsets.push([q, r])
    }
  }
  return offsets.sort((a, b) => distance(a) - distance(b))
})()

/** Cells agents take: their own and the ones around it, which stay empty so
 *  lines and tool nodes fit between any two agents. */
function reservedCells(agents: Iterable<Point>): Set<string> {
  const taken = new Set<string>()
  for (const agent of agents) {
    const cell = pointToCell(agent)
    for (const { q, r } of [cell, ...cellsAround(cell)]) taken.add(keyOf(q, r))
  }
  return taken
}

function angleBetween(offset: Offset, degrees: number): number {
  const { x, y } = cellToPoint({ q: offset[0], r: offset[1] })
  const diff = Math.abs((Math.atan2(y, x) * 180) / Math.PI - degrees) % 360
  return Math.min(diff, 360 - diff)
}

/** Position for a new agent of the group that grows from `origin` at this angle. */
export function placeInGroup(origin: Point, degrees: number, agents: Iterable<Point>): Point {
  const taken = reservedCells(agents)
  const from = pointToCell(origin)
  const wedge = ALL_OFFSETS
    .filter(o => distance(o) >= GROUP_START_RING && angleBetween(o, degrees) <= GROUP_HALF_ANGLE)
    .sort((a, b) => distance(a) - distance(b) || angleBetween(a, degrees) - angleBetween(b, degrees))
  const [dq, dr] = [...wedge, ...ALL_OFFSETS].find(([q, r]) => !taken.has(keyOf(from.q + q, from.r + r)))
    ?? [HONEYCOMB.maxRings + 1, 0]
  return cellToPoint({ q: from.q + dq, r: from.r + dr })
}

/** Cells around a node, nearest first, that no other agent takes or needs empty. */
export function* freeCellsAround(node: Point, others: Iterable<Point>): Generator<Cell, undefined> {
  const taken = reservedCells(others)
  const from = pointToCell(node)
  for (const [dq, dr] of ALL_OFFSETS) {
    const cell = { q: from.q + dq, r: from.r + dr }
    if (!taken.has(keyOf(cell.q, cell.r))) yield cell
  }
}

/** Cell a dragged agent lands on: the one under it, or the nearest with room around. */
export function snapAgent(point: Point, others: Point[]): Point {
  const under = pointToCell(point)
  if (!reservedCells(others).has(keyOf(under.q, under.r))) return cellToPoint(under)
  const free = freeCellsAround(point, others).next().value
  return free ? cellToPoint(free) : point
}

/** Cells around a node, nearest first, whatever is in them. */
export function cellsByDistance(node: Point): Cell[] {
  const { q, r } = pointToCell(node)
  return ALL_OFFSETS.map(([dq, dr]) => ({ q: q + dq, r: r + dr }))
}

/** Ring that the nth of those cells is in. */
export function ringOf(n: number): number {
  return distance(ALL_OFFSETS[Math.min(Math.max(n, 1), ALL_OFFSETS.length) - 1])
}
