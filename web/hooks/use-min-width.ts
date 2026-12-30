// Part of Beecomb Agents (Apache-2.0); see NOTICE.
import { useEffect, useState } from 'react'

/** Whether the view is at least this wide, in pixels. */
export function useMinWidth(width: number): boolean {
  const [matches, setMatches] = useState(true)
  useEffect(() => {
    const query = window.matchMedia(`(min-width: ${width}px)`)
    const update = () => setMatches(query.matches)
    update()
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [width])
  return matches
}
