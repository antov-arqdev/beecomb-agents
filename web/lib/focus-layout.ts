// Part of Beecomb Agents (Apache-2.0); see NOTICE.
/**
 * Focus on one agent: its tool calls surround it, and every other agent moves
 * away and fades. Works on copies, so closing it brings everyone back.
 */

import type { Agent } from './agent-types'
import { CELL_STEP, HONEYCOMB, cellCentre, cellToPoint, freeCellsAround, ringOf, type Point } from './honeycomb'

const FOCUS = {
  fadedOpacity: 0.22,
  /** Share of the way to its place an agent moves per frame */
  glide: 0.14,
  /** Space between the tool calls and the agents that moved away */
  gap: 100,
} as const

interface Shown extends Point { fade: number }

export interface FocusView {
  /** Agents as they are drawn */
  agents: Map<string, Agent>
  /** Area taken by the focused agent and its tool calls */
  area: (Point & { radius: number }) | null
  shown: Map<string, Shown>
}

export function createFocusView(): FocusView {
  return { agents: new Map(), area: null, shown: new Map() }
}

/** Rings of cells needed around the focused agent for this many calls and its message. */
export function ringsFor(calls: number): number {
  return ringOf(calls + 1)
}

/** Where everyone goes when an agent is focused. */
export function focusTargets(agents: Map<string, Agent>, focused: Agent, rings: number): Map<string, Point> {
  const targets = new Map<string, Point>([[focused.id, { x: focused.x, y: focused.y }]])
  const push = rings * CELL_STEP + FOCUS.gap
  const away = [...agents.values()]
    .filter(a => a !== focused)
    .map(agent => ({ agent, distance: Math.hypot(agent.x - focused.x, agent.y - focused.y) }))
    .sort((a, b) => a.distance - b.distance)
  for (const { agent, distance } of away) {
    const k = distance > 1 ? (distance + push) / distance : 1
    const point = { x: focused.x + (agent.x - focused.x) * k, y: focused.y + (agent.y - focused.y) * k }
    const cell = freeCellsAround(point, targets.values()).next().value
    targets.set(agent.id, cell ? cellToPoint(cell) : point)
  }
  return targets
}

/** Advance the view one frame. */
export function updateFocusView(view: FocusView, agents: Map<string, Agent>, focusedId: string | null, calls: number): void {
  const focused = focusedId ? agents.get(focusedId) : undefined
  const rings = ringsFor(calls)
  view.area = focused ? { ...cellCentre(focused), radius: rings * CELL_STEP + HONEYCOMB.radius } : null
  for (const id of view.shown.keys()) if (!agents.has(id)) view.shown.delete(id)
  if (!focused && view.shown.size === 0) { view.agents = agents; return }

  const targets = focused ? focusTargets(agents, focused, rings) : undefined
  const next = new Map<string, Agent>()
  let settled = !focused
  for (const [id, agent] of agents) {
    const target = targets?.get(id) ?? agent
    const fade = focused && agent !== focused ? FOCUS.fadedOpacity : 1
    const from = view.shown.get(id) ?? { x: agent.x, y: agent.y, fade: 1 }
    const shown = {
      x: from.x + (target.x - from.x) * FOCUS.glide,
      y: from.y + (target.y - from.y) * FOCUS.glide,
      fade: from.fade + (fade - from.fade) * FOCUS.glide,
    }
    if (Math.hypot(target.x - shown.x, target.y - shown.y) < 0.5 && Math.abs(fade - shown.fade) < 0.01) {
      shown.x = target.x; shown.y = target.y; shown.fade = fade
    } else settled = false
    view.shown.set(id, shown)
    next.set(id, { ...agent, x: shown.x, y: shown.y, // A finished agent is dimmed, but not while it is the one in focus
      opacity: agent === focused ? 1 : agent.opacity * shown.fade })
  }
  // Back in place: draw the real agents again
  if (settled) { view.shown.clear(); view.agents = agents } else view.agents = next
}
