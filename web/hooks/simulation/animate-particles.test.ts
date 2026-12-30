// Part of Beecomb Agents (Apache-2.0); see NOTICE.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Particle } from '@/lib/agent-types'
import { animateParticles } from './animate'

const passes = (type: Particle['type'], progress: number, repeats?: number) => {
  let particles: Particle[] = [{ id: 'p', edgeId: 'e', progress, repeats, type, color: '', size: 1, trailLength: 0 }]
  let count = 1
  for (let i = 0; i < 1000 && particles.length > 0; i++) {
    const before = particles[0].repeats
    particles = animateParticles(particles, 0.016, 1)
    if (particles[0] && particles[0].repeats !== before) count++
  }
  assert.equal(particles.length, 0)
  return count
}

test('handovers go along the line three times and then stop; tool calls once', () => {
  assert.equal(passes('dispatch', 0, 2), 3)
  assert.equal(passes('return', 1, 2), 3)
  assert.equal(passes('tool_call', 0), 1)
})
