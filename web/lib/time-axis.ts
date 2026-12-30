// Part of Beecomb Agents (Apache-2.0); see NOTICE.
/** Seconds between marks that read well on a clock. */
const STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 14_400, 28_800, 86_400]

/** The smallest step whose labels do not touch each other. */
export function markerStep(timeSpan: number, width: number, minGap: number): number {
  const least = (timeSpan / Math.max(width, 1)) * minGap
  return STEPS.find(step => step >= least) ?? Math.ceil(least / 86_400) * 86_400
}

/** 45 → "0:45", 3725 → "1:02:05" */
export function clockLabel(seconds: number): string {
  const whole = Math.round(seconds)
  const two = (n: number) => String(n).padStart(2, '0')
  const h = Math.floor(whole / 3600), m = Math.floor((whole % 3600) / 60), s = whole % 60
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`
}
