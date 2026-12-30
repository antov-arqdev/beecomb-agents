// Part of Beecomb Agents (Apache-2.0); see NOTICE.
import { SESSION_TITLE_MAX } from './constants'

/** Session name as shown in its tab. */
export function sessionTitleLabel(title: string): string {
  const line = title.trim().split('\n')[0].trim()
  return line.length <= SESSION_TITLE_MAX ? line : line.slice(0, SESSION_TITLE_MAX - 1).trimEnd() + '…'
}
