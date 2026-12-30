// Modified from Agent Flow 0.9.7 (Apache-2.0); see NOTICE.
import { TOOL_LAYOUT } from '@/lib/tool-layout'
import { cellCentre, isInCell } from '@/lib/honeycomb'
import type { Agent, ToolCallNode, Discovery } from '@/lib/agent-types'
import { getDiscoveryCardDimensions } from '@/lib/canvas-constants'

/**
 * Find which agent (if any) is at the given canvas-space coordinates.
 * Returns the agent id, or null.
 */
export function findAgentAt(
  x: number,
  y: number,
  agents: Map<string, Agent>,
): string | null {
  for (const [id, agent] of agents) {
    if (isInCell({ x, y }, cellCentre(agent))) return id
  }
  return null
}

/**
 * Find which tool-call card (if any) is at the given canvas-space coordinates.
 * Returns the tool-call id, or null.
 */
export function findToolCallAt(
  x: number,
  y: number,
  toolCalls: Map<string, ToolCallNode>,
): string | null {
  for (const [id, tool] of toolCalls) {
    if (tool.opacity < 0.1) continue
    if (tool.view === 'cell' ? isInCell({ x, y }, tool) : tool.view === 'mini' && Math.hypot(x - tool.x, y - tool.y) <= TOOL_LAYOUT.miniRadius) return id
  }
  return null
}

/**
 * Find which discovery card (if any) is at the given canvas-space coordinates.
 * Returns the discovery id, or null.
 */
export function findDiscoveryAt(
  x: number,
  y: number,
  discoveries: Discovery[],
): string | null {
  for (const disc of discoveries) {
    if (disc.opacity < 0.1) continue
    // Match the card dimensions from drawDiscoveries
    const lines = disc.content.split('\n')
    const { cardW, cardH } = getDiscoveryCardDimensions(disc.label, lines)
    const cardX = disc.x - cardW / 2
    const cardY = disc.y - cardH / 2
    if (x >= cardX && x <= cardX + cardW && y >= cardY && y <= cardY + cardH) return disc.id
  }
  return null
}
