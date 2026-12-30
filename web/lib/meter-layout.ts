// Part of Beecomb Agents (Apache-2.0); see NOTICE.
const MAX_WIDTH = 420
const MIN_WIDTH = 210
/** Between the meter and the edges of the view or the panel beside it */
const GAP = 12
/** Least that the honeycomb keeps when the meter is beside it */
const HONEYCOMB_WIDTH = 500
/** Under this the session picker takes a row of its own */
const STACK_WIDTH = 600

export interface MeterLayout {
  width: number
  /** Beside the honeycomb, on its right, or above it */
  place: 'beside' | 'above'
  /** Narrow view: the top bar takes more rows */
  stacked: boolean
}

/** Up to double its smallest width, as far as the view allows. */
export function meterLayout(viewWidth: number, leftPanelWidth: number, hasRoomBeside: boolean): MeterLayout {
  const free = viewWidth - leftPanelWidth
  if (hasRoomBeside) {
    return { width: Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, free - HONEYCOMB_WIDTH)), place: 'beside', stacked: false }
  }
  return { width: Math.min(MAX_WIDTH, free - 2 * GAP), place: 'above', stacked: viewWidth < STACK_WIDTH }
}
