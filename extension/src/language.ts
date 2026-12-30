// Part of Beecomb Agents (Apache-2.0); see NOTICE.
/** The language chosen in the panel, also for the notices that VS Code shows. */
import type * as vscode from 'vscode'
import type { Language } from './protocol'

const KEY = 'language'
let store: vscode.Memento | undefined

export function initLanguage(context: vscode.ExtensionContext): void {
  store = context.globalState
}

export function getLanguage(): Language {
  return store?.get<Language>(KEY) === 'en' ? 'en' : 'es'
}

export function saveLanguage(language: Language): void {
  void store?.update(KEY, language === 'en' ? 'en' : 'es')
}

export const say = (es: string, en: string) => (getLanguage() === 'en' ? en : es)
