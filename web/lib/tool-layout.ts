// Part of Beecomb Agents (Apache-2.0); see NOTICE.
/**
 * Where each tool call is drawn. By default an agent's calls are small nodes on
 * the walls of its hexagon. In the expanded agent they open up, each one in a
 * free cell around it.
 */

import type { Agent, ToolCallNode } from './agent-types'
import { distanceToPath, type EdgeRoutes, type Path } from './edge-routes'
import { HONEYCOMB, cellCentre, cellToPoint, cellsByDistance, isSameCell, pointToCell, type Cell, type Point } from './honeycomb'

export const TOOL_LAYOUT = {
  miniRadius: 10,
  /** Small nodes per wall, and the distance between them */
  perWall: 4,
  miniSpacing: 22,
  /** Gap kept between a small node and the lines that reach the agent */
  lineGap: 15,
  /** Calls opened around the expanded agent: two rings, with its message */
  maxExpanded: 17,
  /** Share of the way to its place a node moves per frame */
  glide: 0.18,
} as const

export interface ToolLayout {
  /** Calls not shown per agent, with the point where the count goes */
  overflow: Map<string, Point & { count: number }>
  /** Cell for the expanded agent's latest message */
  messageCentre?: Point
  /** Cells taken in the expanded view, kept so they don't move as calls arrive */
  slots: Map<string, Point>
  expandedAgentId: string | null
  /** Cell of the expanded agent, to follow it if it moves */
  cell?: Cell
}

export function createToolLayout(): ToolLayout {
  return { overflow: new Map(), slots: new Map(), expandedAgentId: null }
}

/** Places for small nodes on an agent's walls, clockwise from the top, leaving
 *  out those where a line comes in. */
export function wallSlots(agent: Point, lines: Path[]): Point[] {
  const centre = cellCentre(agent)
  const corner = (i: number): Point => {
    const angle = (Math.PI / 3) * i - Math.PI / 2
    return { x: centre.x + HONEYCOMB.radius * Math.cos(angle), y: centre.y + HONEYCOMB.radius * Math.sin(angle) }
  }
  const slots: Point[] = []
  for (let wall = 0; wall < 6; wall++) {
    const a = corner(wall), b = corner(wall + 1)
    for (let i = 0; i < TOOL_LAYOUT.perWall; i++) {
      const t = 0.5 + ((i - (TOOL_LAYOUT.perWall - 1) / 2) * TOOL_LAYOUT.miniSpacing) / HONEYCOMB.radius
      const slot = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
      if (lines.every(line => distanceToPath(slot, line) >= TOOL_LAYOUT.lineGap)) slots.push(slot)
    }
  }
  return slots
}

function moveTo(tool: ToolCallNode, target: Point): void {
  if (!tool.placed) { tool.x = target.x; tool.y = target.y; tool.placed = true; return }
  tool.x += (target.x - tool.x) * TOOL_LAYOUT.glide
  tool.y += (target.y - tool.y) * TOOL_LAYOUT.glide
}

/** Position every tool call. Runs once per frame and writes on the nodes. */
export function layoutTools(
  layout: ToolLayout, agents: Map<string, Agent>, toolCalls: Map<string, ToolCallNode>, routes: EdgeRoutes,
  expandedAgentId: string | null,
): void {
  const expanded = expandedAgentId ? agents.get(expandedAgentId) : undefined
  const cell = expanded && pointToCell(expanded)
  if (layout.expandedAgentId !== expandedAgentId || (cell && layout.cell && !isSameCell(cell, layout.cell))) {
    layout.expandedAgentId = expandedAgentId
    layout.slots.clear()
  }
  layout.cell = cell
  layout.overflow.clear()
  layout.messageCentre = undefined

  const byAgent = new Map<string, ToolCallNode[]>()
  for (const tool of toolCalls.values()) {
    const list = byAgent.get(tool.agentId)
    if (list) list.push(tool)
    else byAgent.set(tool.agentId, [tool])
  }

  for (const [agentId, tools] of byAgent) {
    const agent = agents.get(agentId)
    if (!agent) continue
    // Running calls first, then the most recent ones
    tools.sort((a, b) => Number(b.state === 'running') - Number(a.state === 'running') || b.startTime - a.startTime)
    if (agentId === expandedAgentId) expand(layout, agent, tools)
    else lineUp(layout, agent, routes.byAgent.get(agentId) ?? [], tools)
  }
  if (expanded && !layout.messageCentre && !byAgent.has(expanded.id)) layout.messageCentre = takeSlots(layout, expanded, ['message']).get('message')
}

function lineUp(layout: ToolLayout, agent: Agent, lines: Path[], tools: ToolCallNode[]): void {
  const slots = wallSlots(agent, lines)
  // The last place shows how many are left out
  const room = tools.length > slots.length ? Math.max(0, slots.length - 1) : slots.length
  const shown = tools.slice(0, room).sort((a, b) => a.startTime - b.startTime)
  shown.forEach((tool, i) => {
    tool.view = 'mini'
    moveTo(tool, slots[i])
  })
  for (const tool of tools.slice(room)) {
    tool.view = 'hidden'
    moveTo(tool, slots[0] ?? agent)
  }
  if (tools.length > room && slots.length > 0) {
    layout.overflow.set(agent.id, { ...slots[slots.length - 1], count: tools.length - room })
  }
}

function expand(layout: ToolLayout, agent: Agent, tools: ToolCallNode[]): void {
  const shown = tools.slice(0, TOOL_LAYOUT.maxExpanded)
  // A cell for the message only while there is one
  const cells = takeSlots(layout, agent, [...(agent.messageBubbles.length > 0 ? ['message'] : []), ...shown.map(t => t.id)])
  layout.messageCentre = cells.get('message')
  for (const tool of tools) {
    const cell = cells.get(tool.id)
    tool.view = cell ? 'cell' : 'hidden'
    moveTo(tool, cell ?? agent)
  }
}

function takeSlots(layout: ToolLayout, agent: Agent, ids: string[]): Map<string, Point> {
  const wanted = new Set(ids)
  for (const id of layout.slots.keys()) if (!wanted.has(id)) layout.slots.delete(id)
  const taken = [...layout.slots.values()].map(({ x, y }) => pointToCell({ x, y: y - HONEYCOMB.nodeOffsetY }))
  const free = cellsByDistance(agent).filter(cell => !taken.some(t => isSameCell(t, cell)))
  for (const id of ids) {
    if (layout.slots.has(id)) continue
    const cell = free.shift()
    if (cell) layout.slots.set(id, cellCentre(cellToPoint(cell)))
  }
  return layout.slots
}
