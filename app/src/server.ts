// Modified from Agent Flow 0.9.7 (Apache-2.0); see NOTICE.
/**
 * Combined HTTP server: serves the visualizer UI and streams events via SSE.
 * Reuses the extension's hook server, transcript parser, and session watcher.
 */
import * as http from 'http'
import { exec, execFile } from 'child_process'

import { createRelay, type Relay } from '../../scripts/relay'
import { PAGE_TOKEN, serveStatic } from './static'
import { isLoopbackHost, isOwnPageRequest } from '../../extension/src/request-guard'

interface ServerOptions {
  port: number
  openBrowser: boolean
  workspace: string
  verbose?: boolean
}

export async function startServer(options: ServerOptions) {
  const { port, openBrowser, workspace } = options

  const relay = await createRelay({ workspace, verbose: options.verbose })

  const server = http.createServer((req, res) => {
    // Reject DNS-rebinding requests, which reach 127.0.0.1 under a foreign Host.
    if (!isLoopbackHost(req.headers.host)) {
      res.writeHead(403, { 'Content-Type': 'text/plain' })
      res.end('Forbidden')
      return
    }

    // SSE endpoint
    if (req.url === '/events') {
      return relay.handleSSE(req, res)
    }

    if (req.method === 'POST' && req.url === '/relaunch') {
      return handleRelaunch(req, res, relay)
    }

    // Static files (UI)
    if (req.method === 'GET') {
      return serveStatic(req, res)
    }

    res.writeHead(404)
    res.end('Not found')
  })

  server.listen(port, '127.0.0.1', () => {
    const url = `http://127.0.0.1:${port}`
    console.log(`Server running at ${url}`)
    console.log('Waiting for agent events...\n')

    if (openBrowser) {
      openURL(url)
    }
  })

  // Cleanup on exit. Idempotent: the same signal can arrive more than once.
  let shuttingDown = false
  function cleanup() {
    if (shuttingDown) return
    shuttingDown = true
    server.close()
    relay.dispose()
    process.exit(0)
  }
  process.on('SIGINT', cleanup)
  process.on('SIGTERM', cleanup)
  // SIGHUP fires when the controlling terminal closes (SSH session drops, tmux pane killed).
  process.on('SIGHUP', cleanup)
}

const MAX_ORDER_BYTES = 10_000

/** The page asks to relaunch something that got stuck. */
function handleRelaunch(req: http.IncomingMessage, res: http.ServerResponse, relay: Relay) {
  const answer = (status: number, body: unknown) => {
    res.writeHead(status, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(body))
  }
  if (!isOwnPageRequest(req.headers, PAGE_TOKEN)) return answer(403, {})
  let body = ''
  req.setEncoding('utf8')
  req.on('data', chunk => {
    body += chunk
    if (body.length > MAX_ORDER_BYTES) req.destroy()
  })
  req.on('end', async () => {
    let target
    try { target = JSON.parse(body) } catch { return answer(400, {}) }
    answer(200, await relay.relaunch({ sessionId: target?.sessionId, agent: target?.agent, toolUseId: target?.toolUseId }))
  })
}

function openURL(url: string) {
  if (process.platform === 'win32') {
    // 'start' is a shell builtin on Windows — must use exec, not execFile
    exec(`start "" "${url}"`)
  } else {
    const cmd = process.platform === 'darwin' ? 'open' : 'xdg-open'
    execFile(cmd, [url], () => {})
  }
}
