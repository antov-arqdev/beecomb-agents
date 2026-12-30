// Modified from Agent Flow 0.9.7 (Apache-2.0); see NOTICE.
/**
 * VS Code Bridge — enables the visualizer to communicate with the VS Code extension host.
 *
 * In the browser it only carries what the app's server sends.
 * When running inside a VS Code webview, it forwards messages
 * between the React app and the extension host.
 */

export type { AgentEvent, SessionInfo, ConnectionStatus } from './bridge-types'
import { isLanguage, setLanguage, type Language } from '@/lib/i18n'
import type { AgentEvent, SessionInfo, ConnectionStatus, ProjectTasks, RelaunchResult, RelaunchTarget, WatchSettings, WatchState, ResourceSample } from './bridge-types'

type InitCallback = () => void
type EventCallback = (event: AgentEvent) => void
type StatusCallback = (status: ConnectionStatus, source: string) => void
type ConfigCallback = (config: Partial<{ mode: string; autoPlay: boolean; disable1MContext: boolean }>) => void
type SessionCallback = (type: 'list' | 'started' | 'ended' | 'updated' | 'reset', data: SessionInfo[] | SessionInfo | string | { sessionId: string; label: string }) => void

class VSCodeBridge {
  private _isVSCode = false
  private _status: ConnectionStatus = 'disconnected'
  private _source = ''

  private initListeners: InitCallback[] = []
  private eventListeners: EventCallback[] = []
  private statusListeners: StatusCallback[] = []
  private configListeners: ConfigCallback[] = []
  private sessionListeners: SessionCallback[] = []
  private resourceListeners: Array<(sample: ResourceSample) => void> = []
  private relaunchListeners: Array<(result: RelaunchResult) => void> = []
  private watchListeners: Array<(watch: WatchState) => void> = []
  private projectTaskListeners: Array<(tasks: ProjectTasks | null) => void> = []

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('message', this.handleMessage)
    }
  }

  private handleMessage = (e: MessageEvent) => {
    const data = e.data
    if (!data || typeof data.type !== 'string') { return }

    switch (data.type) {
      case 'agent-event':
        for (const cb of this.eventListeners) {
          cb(data.event)
        }
        break

      case 'agent-event-batch':
        for (const event of data.events) {
          for (const cb of this.eventListeners) {
            cb(event)
          }
        }
        break

      case 'resources':
        for (const cb of this.resourceListeners) cb(data.resources)
        break

      case 'project-tasks':
        for (const cb of this.projectTaskListeners) cb(data.tasks)
        break

      case 'watch':
        for (const cb of this.watchListeners) cb(data.watch)
        break

      case 'relaunch-result':
        for (const cb of this.relaunchListeners) cb(data.result)
        break

      case 'connection-status':
        this._status = data.status
        this._source = data.source || ''
        for (const cb of this.statusListeners) {
          cb(this._status, this._source)
        }
        break

      case 'config':
        if (isLanguage(data.config.language)) setLanguage(data.config.language)
        for (const cb of this.configListeners) {
          cb(data.config)
        }
        break

      case 'reset':
        for (const cb of this.sessionListeners) {
          cb('reset', data.reason || 'panel-reopened')
        }
        break

      case 'session-list':
        for (const cb of this.sessionListeners) {
          cb('list', data.sessions)
        }
        break

      case 'session-started':
        for (const cb of this.sessionListeners) {
          cb('started', data.session)
        }
        break

      case 'session-ended':
        for (const cb of this.sessionListeners) {
          cb('ended', data.sessionId)
        }
        break

      case 'session-updated':
        for (const cb of this.sessionListeners) {
          cb('updated', { sessionId: data.sessionId, label: data.label })
        }
        break
    }
  }

  get isVSCode(): boolean {
    return this._isVSCode
  }

  // ─── Subscribe to events ─────────────────────────────────────────────────

  private subscribe<T>(listeners: T[], callback: T): () => void {
    listeners.push(callback)
    return () => {
      const idx = listeners.indexOf(callback)
      if (idx >= 0) listeners.splice(idx, 1)
    }
  }

  /** Subscribe to bridge init. If already initialized, fires synchronously. */
  onInit(callback: InitCallback): () => void {
    if (this._isVSCode) {
      callback()
      return () => {} // already fired, nothing to unsubscribe
    }
    return this.subscribe(this.initListeners, callback)
  }

  onEvent(callback: EventCallback): () => void {
    return this.subscribe(this.eventListeners, callback)
  }

  onResources(callback: (sample: ResourceSample) => void): () => void {
    return this.subscribe(this.resourceListeners, callback)
  }

  onProjectTasks(callback: (tasks: ProjectTasks | null) => void): () => void {
    return this.subscribe(this.projectTaskListeners, callback)
  }

  onWatch(callback: (watch: WatchState) => void): () => void {
    return this.subscribe(this.watchListeners, callback)
  }

  onStatus(callback: StatusCallback): () => void {
    return this.subscribe(this.statusListeners, callback)
  }

  onConfig(callback: ConfigCallback): () => void {
    return this.subscribe(this.configListeners, callback)
  }

  onSession(callback: SessionCallback): () => void {
    return this.subscribe(this.sessionListeners, callback)
  }

  // ─── Send commands to extension ──────────────────────────────────────────

  openFile(filePath: string, line?: number): void {
    this.postToExtension({ type: 'open-file', filePath, line })
  }

  /** Remember it in VS Code, which also uses it for its own notices. */
  saveLanguage(language: Language): void {
    this.postToExtension({ type: 'set-language', language })
  }

  /** Ask to close something that got stuck and have its session launch it again. */
  relaunch(target: RelaunchTarget): Promise<RelaunchResult> {
    if (!this._isVSCode) return this.relaunchOverHttp(target)
    return new Promise(resolve => {
      const stop = this.subscribe(this.relaunchListeners, result => {
        if (result.sessionId !== target.sessionId || result.agent !== target.agent || result.toolUseId !== target.toolUseId || result.taskId !== target.taskId) return
        stop()
        resolve(result)
      })
      this.postToExtension({ type: 'relaunch', target })
    })
  }

  private async relaunchOverHttp(target: RelaunchTarget): Promise<RelaunchResult> {
    try {
      const response = await this.order('relaunch', target)
      if (response.ok) return await response.json() as RelaunchResult
    } catch { /* told below */ }
    return { ...target, ok: false, message: 'Beecomb Agents no respondió. Recarga la página y repite.' }
  }

  /** Choose when something is stuck and whether it is relaunched by itself. */
  setWatch(settings: WatchSettings): void {
    if (this._isVSCode) this.postToExtension({ type: 'set-watch', settings })
    else void this.order('watch', settings).catch(() => { /* the switch stays as it was */ })
  }

  private order(name: 'relaunch' | 'watch', body: unknown): Promise<Response> {
    const token = document.querySelector<HTMLMetaElement>('meta[name="beecomb-token"]')?.content ?? ''
    return fetch(`/${name}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Beecomb-Token': token }, body: JSON.stringify(body) })
  }

  private postToExtension(message: Record<string, unknown>): void {
    if (this._isVSCode && typeof window !== 'undefined') {
      // When inside VS Code iframe, post to parent (the webview frame)
      window.parent.postMessage(message, '*')
    }
  }

  /** Configure the bridge for direct VS Code webview API (production build). */
  configureWebviewApi(postMessage: (msg: Record<string, unknown>) => void): void {
    this._isVSCode = true
    this.postToExtension = (msg: Record<string, unknown>) => {
      postMessage(msg)
    }
    for (const cb of this.initListeners) cb()
    this.initListeners = []
  }

  dispose(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('message', this.handleMessage)
    }
    this.initListeners = []
    this.eventListeners = []
    this.statusListeners = []
    this.configListeners = []
    this.sessionListeners = []
    this.resourceListeners = []
  }
}

// Singleton — safe to import from anywhere
export const vscodeBridge = typeof window !== 'undefined' ? new VSCodeBridge() : null
