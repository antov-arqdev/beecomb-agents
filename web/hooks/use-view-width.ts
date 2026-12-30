// Part of Beecomb Agents (Apache-2.0); see NOTICE.
import { useEffect, useState } from 'react'

/** Current width of the view, in pixels. */
export function useViewWidth(): number {
  const [width, setWidth] = useState(1280)
  useEffect(() => {
    const update = () => setWidth(window.innerWidth)
    update()
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [])
  return width
}
