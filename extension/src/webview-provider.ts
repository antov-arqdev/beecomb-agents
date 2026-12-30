// Modified from Agent Flow 0.9.7 (Apache-2.0); see NOTICE.
import * as vscode from 'vscode'
import * as crypto from 'crypto'
import {
  ExtensionToWebviewMessage,
  WebviewToExtensionMessage,
  AgentEvent,
} from './protocol'
import { NONCE_LENGTH, NONCE_CHARS, WEBVIEW_BG_COLOR } from './constants'

function getNonce(): string {
  const bytes = crypto.randomBytes(NONCE_LENGTH)
  const chars = NONCE_CHARS
  let text = ''
  for (let i = 0; i < NONCE_LENGTH; i++) {
    text += chars.charAt(bytes[i] % chars.length)
  }
  return text
}

export class VisualizerPanel implements vscode.Disposable {
  public static readonly viewType = 'beecomb'
  private static instance: VisualizerPanel | undefined

  private readonly panel: vscode.WebviewPanel
  private readonly extensionUri: vscode.Uri
  private readonly disposables: vscode.Disposable[] = []
  private readonly _onCommand = new vscode.EventEmitter<WebviewToExtensionMessage>()
  private _wired = false
  private _ready = false

  readonly onCommand = this._onCommand.event

  /** Returns true if wirePanel has already been called on this instance */
  get isWired(): boolean { return this._wired }
  markWired(): void { this._wired = true }

  /** Whether the webview has signaled 'ready' and replay is complete.
   *  Live events should be gated on this to prevent duplication with replay. */
  get isReady(): boolean { return this._ready }
  markReady(): void { this._ready = true }

  private constructor(panel: vscode.WebviewPanel, extensionUri: vscode.Uri) {
    this.panel = panel
    this.extensionUri = extensionUri

    this.panel.webview.html = this.getHtml()

    // Listen for messages from the webview
    this.panel.webview.onDidReceiveMessage(
      (message: WebviewToExtensionMessage) => {
        this._onCommand.fire(message)
      },
      undefined,
      this.disposables,
    )

    // Cleanup on dispose
    this.panel.onDidDispose(
      () => {
        VisualizerPanel.instance = undefined
        this.dispose()
      },
      undefined,
      this.disposables,
    )
  }

  static create(extensionUri: vscode.Uri, column: vscode.ViewColumn): VisualizerPanel {
    if (VisualizerPanel.instance) {
      VisualizerPanel.instance.panel.reveal(column)
      return VisualizerPanel.instance
    }

    const panel = vscode.window.createWebviewPanel(
      VisualizerPanel.viewType,
      'Beecomb Agents',
      column,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [
          vscode.Uri.joinPath(extensionUri, 'dist'),
          vscode.Uri.joinPath(extensionUri, 'media'),
        ],
      },
    )

    panel.iconPath = {
      light: vscode.Uri.joinPath(extensionUri, 'media', 'icon-light.svg'),
      dark: vscode.Uri.joinPath(extensionUri, 'media', 'icon-dark.svg'),
    }

    VisualizerPanel.instance = new VisualizerPanel(panel, extensionUri)
    return VisualizerPanel.instance
  }

  static revive(panel: vscode.WebviewPanel, extensionUri: vscode.Uri): VisualizerPanel {
    VisualizerPanel.instance = new VisualizerPanel(panel, extensionUri)
    return VisualizerPanel.instance
  }

  static getCurrent(): VisualizerPanel | undefined {
    return VisualizerPanel.instance
  }

  /** Send a typed message to the webview (fails silently if panel is disposed) */
  postMessage(message: ExtensionToWebviewMessage): void {
    try {
      this.panel.webview.postMessage(message)
    } catch {
      // Panel may have been disposed between check and send — safe to ignore
    }
  }

  /** Send an agent event to the webview */
  sendEvent(event: AgentEvent): void {
    this.postMessage({ type: 'agent-event', event })
  }

  /** Update connection status display */
  setConnectionStatus(status: 'connected' | 'disconnected' | 'watching', source: string): void {
    this.postMessage({ type: 'connection-status', status, source })
  }

  private getHtml(): string {
    const webview = this.panel.webview
    const nonce = getNonce()

    const scriptUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.extensionUri, 'dist', 'webview', 'index.js'),
    )
    const styleUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.extensionUri, 'dist', 'webview', 'index.css'),
    )

    return `<!DOCTYPE html>
<html lang="es" class="dark" style="height:100%; margin:0; padding:0;">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="Content-Security-Policy"
    content="default-src 'none';
      style-src ${webview.cspSource} 'unsafe-inline';
      img-src ${webview.cspSource} data:;
      font-src ${webview.cspSource} data:;
      script-src 'nonce-${nonce}';"
  />
  <link rel="stylesheet" href="${styleUri}">
  <style>
    html, body { height: 100%; margin: 0; padding: 0; overflow: hidden; background: ${WEBVIEW_BG_COLOR}; }
    #root { height: 100%; }
  </style>
</head>
<body>
  <div id="root"></div>
  <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`
  }

  dispose(): void {
    VisualizerPanel.instance = undefined
    for (const d of this.disposables) {
      d.dispose()
    }
    this.disposables.length = 0
    this._onCommand.dispose()
  }
}
