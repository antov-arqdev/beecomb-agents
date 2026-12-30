// Part of Beecomb Agents (Apache-2.0); see NOTICE.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CELL_STEP, HONEYCOMB, cellCentre, cellToPoint, pointToCell, placeInGroup, snapAgent, type Point } from './honeycomb'
import { AGENT_ROLES, agentRole, type AgentRole } from './agent-roles'
import { createEdgeRoutes, distanceToPath, routeBetween, updateEdgeRoutes } from './edge-routes'
import { focusTargets, ringsFor } from './focus-layout'
import { createToolLayout, layoutTools, wallSlots, TOOL_LAYOUT } from './tool-layout'
import type { Agent, Edge, ToolCallNode } from './agent-types'

const main: Point = { x: 0, y: 0 }
const cellOf = (p: Point) => JSON.stringify(pointToCell(p))

test('points map back to their own cell', () => {
  for (const cell of [{ q: 0, r: 0 }, { q: 3, r: -2 }, { q: -4, r: 1 }]) {
    const p = cellToPoint(cell)
    assert.deepEqual(pointToCell(p), cell)
    assert.deepEqual(pointToCell({ x: p.x + 40, y: p.y - 40 }), cell)
  }
})

test('groups stay on their own side and never share a cell', () => {
  const agents = [main]
  for (let i = 0; i < 5; i++) {
    for (const { angle } of Object.values(AGENT_ROLES)) {
      const p = placeInGroup(main, angle, agents)
      const diff = Math.abs(((Math.atan2(p.y, p.x) * 180) / Math.PI - angle + 540) % 360 - 180)
      assert.ok(diff < 30, `${angle}: ${diff}`)
      agents.push(p)
    }
  }
  agents.forEach((a, i) => agents.slice(i + 1).forEach(b =>
    assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > HONEYCOMB.radius * 2.9, 'there is a gap between agents')))
})

test('a dragged agent lands on a free cell', () => {
  assert.equal(cellOf(snapAgent({ x: 20, y: 10 }, [])), cellOf(main))
  assert.notEqual(cellOf(snapAgent({ x: 20, y: 10 }, [main])), cellOf(main))
})

test('agents are grouped by the work they do', () => {
  const expected: Array<[Parameters<typeof agentRole>[0], AgentRole]> = [
    [{ name: 'Diseño', label: 'dt-arquitecto' }, 'arquitectura'],
    [{ name: 'x', label: 'dt-qa' }, 'pruebas'],
    [{ name: 'x', label: 'dt-revisor' }, 'revision'],
    [{ name: 'x', label: 'dt-seguridad' }, 'revision'],
    [{ name: 'x', label: 'dt-diagnostico-opus' }, 'diagnostico'],
    [{ name: 'Desarrollador local', external: true }, 'implementacion'],
    [{ name: 'build', external: true }, 'implementacion'],
    [{ name: 'Explore' }, 'otros'],
    [{ name: 'Corregir revision de seguridad', label: 'impl-infra' }, 'implementacion'],
    [{ name: 'x', label: 'impl-dominio' }, 'implementacion'],
    [{ name: 'x', label: 'integrador' }, 'implementacion'],
    [{ name: 'x', label: 'guardian-arquitectura' }, 'arquitectura'],
    [{ name: 'x', label: 'disenador-rebanada' }, 'arquitectura'],
    [{ name: 'x', label: 'revisor-seguridad' }, 'revision'],
    [{ name: 'x', label: 'qa' }, 'pruebas'],
    [{ name: 'Leer docs de seguridad', label: 'web-fetch' }, 'otros'],
    [{ name: 'Revisar el diff', label: 'general-purpose' }, 'revision'],
  ]
  for (const [agent, role] of expected) assert.equal(agentRole(agent), role, agent.label ?? agent.name)
})

test('lines go around the agents in their way', () => {
  const agents = [main]
  for (let i = 0; i < 3; i++) for (const { angle } of Object.values(AGENT_ROLES)) agents.push(placeInGroup(main, angle, agents))
  for (const to of agents.slice(1)) {
    const obstacles = agents.filter(a => a !== main && a !== to).map(cellCentre)
    const path = routeBetween(main, to, obstacles)
    for (const o of obstacles) assert.ok(distanceToPath(o, path) > HONEYCOMB.radius * 0.95, JSON.stringify({ to, o, path }))
  }
})

test('tool calls sit on the walls, and open in free cells when their agent is expanded', () => {
  const agents = new Map([
    ['a', { id: 'a', x: 0, y: 0, parentId: null, messageBubbles: [] }],
    ['b', { id: 'b', ...placeInGroup(main, 30, [main]), parentId: 'a', messageBubbles: [{}] }],
  ]) as unknown as Map<string, Agent>
  const tools = new Map(Array.from({ length: 30 }, (_, i) =>
    [`t${i}`, { id: `t${i}`, agentId: 'b', state: 'complete', startTime: i, x: 0, y: 0 }])) as unknown as Map<string, ToolCallNode>
  const layout = createToolLayout()
  const routes = createEdgeRoutes()
  updateEdgeRoutes(routes, [{ id: 'e', from: 'a', to: 'b' }] as unknown as Edge[], agents)
  const inView = (view: string) => [...tools.values()].filter(t => t.view === view)

  layoutTools(layout, agents, tools, routes, null)
  const minis = inView('mini')
  assert.ok(minis.length >= 15)
  assert.equal(layout.overflow.get('b')?.count, 30 - minis.length)
  minis.forEach((a, i) => {
    assert.ok(distanceToPath(a, routes.byEdge.get('e')!) >= TOOL_LAYOUT.lineGap)
    minis.slice(i + 1).forEach(b => assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= TOOL_LAYOUT.miniRadius * 1.7))
  })

  const focused = focusTargets(agents, agents.get('b')!, ringsFor(TOOL_LAYOUT.maxExpanded))
  for (const [id, agent] of agents) agents.set(id, { ...agent, ...focused.get(id)! })
  layoutTools(layout, agents, tools, routes, 'b')
  assert.equal(inView('cell').length, TOOL_LAYOUT.maxExpanded)
  const cells = [...layout.slots.values()].map(({ x, y }) => cellOf({ x, y: y - HONEYCOMB.nodeOffsetY }))
  assert.equal(new Set([...cells, ...[...agents.values()].map(cellOf)]).size, cells.length + agents.size)
})

test('focusing an agent moves the others clear of its tool calls', () => {
  const agents = new Map<string, Agent>([['main', { id: 'main', ...main } as Agent]])
  for (let i = 0; i < 3; i++) for (const { angle } of Object.values(AGENT_ROLES)) {
    const id = `${angle}-${i}`
    agents.set(id, { id, ...placeInGroup(main, angle, agents.values()) } as Agent)
  }
  for (const focused of agents.values()) {
    const rings = ringsFor(TOOL_LAYOUT.maxExpanded)
    assert.equal(rings, 2)
    const spots = [...focusTargets(agents, focused, rings)].filter(([id]) => id !== focused.id).map(([, p]) => p)
    const toolArea = rings * CELL_STEP + HONEYCOMB.radius
    spots.forEach((a, i) => {
      assert.ok(Math.hypot(a.x - focused.x, a.y - focused.y) > toolArea + HONEYCOMB.radius * 0.8)
      spots.slice(i + 1).forEach(b => assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > HONEYCOMB.radius * 2.9))
    })
  }
})

test('tool nodes on two neighbouring hexagons never touch', () => {
  const slots = (q: number, r: number) => wallSlots(cellToPoint({ q, r }), [])
  for (const [q, r] of [[1, 0], [0, 1], [-1, 1]]) {
    for (const a of slots(0, 0)) for (const b of slots(q, r)) {
      assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= TOOL_LAYOUT.miniRadius * 2 + 15)
    }
  }
})
