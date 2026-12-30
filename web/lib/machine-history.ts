// Part of Beecomb Agents (Apache-2.0); see NOTICE.
import type { ResourceSample } from './bridge-types'

/** Most time that the lines of the machine meter cover. */
export const HISTORY_MS = 10 * 60_000
const MIN_SPAN_MS = 60_000

export interface MachineReading { time: number; machine: ResourceSample['machine'] }

export function addReading(history: readonly MachineReading[], machine: ResourceSample['machine'], time: number): MachineReading[] {
  return [...history.filter(r => time - r.time <= HISTORY_MS), { time, machine }]
}

/** Time that the lines cover now: it grows with the readings so that they fill the width. */
export function historySpan(history: readonly MachineReading[]): number {
  if (history.length === 0) return MIN_SPAN_MS
  return Math.max(MIN_SPAN_MS, history[history.length - 1].time - history[0].time)
}

export interface TrendPoint { time: number; percent: number; x: number; y: number }

/** Place the readings in a box of the given size: 0 to 100 % upwards, and the
 *  latest one always at the right edge. */
export function trendPoints(
  history: readonly MachineReading[], percentOf: (machine: ResourceSample['machine']) => number | undefined, width: number, height: number,
): TrendPoint[] {
  const now = history[history.length - 1]?.time ?? 0
  const span = historySpan(history)
  return history.flatMap(({ time, machine }) => {
    const percent = percentOf(machine)
    if (percent === undefined) return []
    return [{ time, percent, x: width * (1 - (now - time) / span), y: height * (1 - Math.min(100, Math.max(0, percent)) / 100) }]
  })
}
