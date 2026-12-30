// Part of Beecomb Agents (Apache-2.0); see NOTICE.
export const CONTROL_SNIPPET: string
export const LISTEN_EVENTS: readonly string[]
export function hookEntryFor(event: string, command: string, timeout: number): {
  hooks: Array<{ type: string; command: string; timeout: number; asyncRewake?: boolean }>
}
