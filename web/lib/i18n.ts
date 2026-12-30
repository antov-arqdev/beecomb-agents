// Part of Beecomb Agents (Apache-2.0); see NOTICE.
/** The interface in Spanish or in English, never a mix. Texts are written in
 *  Spanish where they are used, and `t` gives them in the chosen language.
 *  Outside React too: the canvas asks again on every frame. */
import { useSyncExternalStore } from 'react'
import { ENGLISH } from './english'

export const LANGUAGES = ['es', 'en'] as const
export type Language = (typeof LANGUAGES)[number]

const STORAGE_KEY = 'beecomb-language'
const listeners = new Set<() => void>()
let current: Language = 'es'

export const isLanguage = (value: unknown): value is Language => LANGUAGES.includes(value as Language)

/** `{name}` in the text takes the value of that name. */
export function t(text: string, values?: Record<string, string | number>): string {
  const translated = current === 'en' && Object.hasOwn(ENGLISH, text) ? ENGLISH[text] : text
  return values ? translated.replace(/\{(\w+)\}/g, (whole, name) => String(values[name] ?? whole)) : translated
}

/** "3 agentes", "1 agente" */
export function plural(n: number, one: string, many: string): string {
  return `${n} ${t(n === 1 ? one : many)}`
}

/** "Bash: falló": a name of ours, then a text that may be ours or not. */
export function tLabel(label: string): string {
  const [, name, rest] = label.match(/^([^:]+): ([^]*)$/) ?? []
  return name === undefined ? t(label) : `${t(name)}: ${t(rest)}`
}

export function getLanguage(): Language {
  return current
}

export function setLanguage(language: Language): void {
  if (typeof document !== 'undefined') document.documentElement.lang = language
  try { localStorage.setItem(STORAGE_KEY, language) } catch { /* kept until the page closes */ }
  if (language === current) return
  current = language
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** Every component that shows text and could skip a render needs this. */
export function useLanguage(): Language {
  return useSyncExternalStore(subscribe, getLanguage, () => 'es')
}

if (typeof window !== 'undefined') {
  let saved: string | null = null
  try { saved = localStorage.getItem(STORAGE_KEY) } catch { /* not allowed here */ }
  setLanguage(isLanguage(saved) ? saved : 'es')
}
