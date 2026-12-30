// Part of Beecomb Agents (Apache-2.0); see NOTICE.
/**
 * Plugin de OpenCode 2: muestra en Beecomb Agents lo que hace el modelo local.
 *
 * Solo observa los eventos de OpenCode y los reenvía a las instancias de Beecomb Agents
 * abiertas en este Mac (127.0.0.1), con el mismo formato que los hooks de Claude Code.
 * El campo `external` coloca al modelo como un nodo dentro de la sesión de Claude que lo lanzó.
 * No modifica herramientas ni respuestas y no escribe archivos. Si Beecomb Agents está
 * cerrado, no hace nada.
 */
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'

const DISCOVERY_DIR = path.join(os.homedir(), '.claude', 'beecomb-agents')
const REQUEST_TIMEOUT_MS = 1000
const TARGETS_CACHE_MS = 2000
const MAX_TEXT = 2000
// La interfaz pierde los eventos que llegan justo al abrirse la pestaña de una sesión.
const NEW_SESSION_PAUSE_MS = 400
const SESSION_PREFIX = 'local-'
const WAIT_CARD = 'Esperando al modelo'
const GENERATE_CARD = 'Generando respuesta'
const DEFAULT_EFFORT = 'por defecto'
const OLLAMA_TIMEOUT_MS = 1000
const DEFAULT_VARIANT = 'default'
/** Nombre provisional de OpenCode hasta que titula la sesión. */
const PLACEHOLDER_TITLE = /^(new|child) session\b/i

const TOOL_NAMES = {
  shell: 'Bash', bash: 'Bash', read: 'Read', edit: 'Edit', write: 'Write', glob: 'Glob',
  grep: 'Grep', webfetch: 'WebFetch', websearch: 'WebSearch', skill: 'Skill',
  subagent: 'Agent', question: 'AskUserQuestion',
}

const clip = value => (typeof value === 'string' ? value.slice(0, MAX_TEXT) : value)

function realPath(dir) {
  try { return fs.realpathSync(dir) } catch { return path.resolve(dir) }
}

function isAlive(pid) {
  try { process.kill(pid, 0); return true } catch (error) { return error.code === 'EPERM' }
}

/** Instancias de Beecomb Agents que observan `directory` (gana la carpeta más específica). */
function findTargets(directory) {
  let files
  try { files = fs.readdirSync(DISCOVERY_DIR) } catch { return [] }
  const cwd = realPath(directory)
  const matches = []
  for (const file of files) {
    if (!file.endsWith('.json') || file === 'workspaces.json') continue
    try {
      const { port, pid, workspace } = JSON.parse(fs.readFileSync(path.join(DISCOVERY_DIR, file), 'utf8'))
      if (!port || !pid || !workspace || !isAlive(pid)) continue
      const root = realPath(workspace)
      if (cwd === root || cwd.startsWith(root + path.sep)) matches.push({ port, length: root.length })
    } catch { /* archivo a medio escribir */ }
  }
  const longest = Math.max(...matches.map(match => match.length))
  return matches.filter(match => match.length === longest).map(match => match.port)
}

function post(port, body) {
  return new Promise(resolve => {
    const request = http.request({
      hostname: '127.0.0.1', port, method: 'POST', timeout: REQUEST_TIMEOUT_MS,
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
    }, response => { response.resume(); response.on('end', resolve); response.on('error', resolve) })
    request.on('error', resolve)
    request.on('timeout', () => request.destroy())
    request.end(body)
  })
}

/** Traduce los nombres de campos de OpenCode a los que entiende Beecomb Agents. */
function toHookInput(input = {}) {
  const output = {}
  for (const [key, value] of Object.entries(input)) output[key] = clip(value)
  const filePath = input.path ?? input.filePath
  if (filePath !== undefined) output.file_path = filePath
  if (input.oldString !== undefined) output.old_string = clip(input.oldString)
  if (input.newString !== undefined) output.new_string = clip(input.newString)
  if (input.id !== undefined) output.skill = input.id
  return output
}

const toText = content => clip((content ?? []).map(part => part?.text ?? '').join('\n'))

/** Modelo y esfuerzo (la «variante» de OpenCode) como los muestra Beecomb Agents. */
function describeModel(model) {
  if (!model?.id) return {}
  const variant = model.variant && model.variant !== DEFAULT_VARIANT ? model.variant : undefined
  return { model: model.providerID ? `${model.providerID}/${model.id}` : model.id, effort: variant ?? DEFAULT_EFFORT }
}

/** Lo que Ollama sabe del modelo: su familia, para reconocer al fabricante aunque tenga un
 *  nombre propio, y el contexto con el que está cargado o, si no lo está, su `num_ctx`.
 *  Solo consulta al Ollama de este equipo. */
async function ollamaInfo(modelID) {
  const port = /:(\d+)\/?$/.exec(process.env.OLLAMA_HOST ?? '')?.[1] ?? '11434'
  const ask = async (path, init) => {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, { ...init, signal: AbortSignal.timeout(OLLAMA_TIMEOUT_MS) })
    return response.ok ? response.json() : undefined
  }
  try {
    const names = [modelID, `${modelID}:latest`]
    const [running, details] = await Promise.all([
      ask('/api/ps').catch(() => undefined),
      ask('/api/show', { method: 'POST', body: JSON.stringify({ model: modelID }) }).catch(() => undefined),
    ])
    const family = details?.details?.family || details?.model_info?.['general.architecture']
    const contextMax = running?.models?.find(m => names.includes(m.name))?.context_length
      || Number(/^num_ctx\s+(\d+)/m.exec(details?.parameters ?? '')?.[1])
    return { ...(family ? { family } : {}), ...(contextMax ? { contextMax } : {}) }
  } catch { return {} }
}

/** Convierte eventos de OpenCode en eventos de hook. `send` recibe funciones que crean
 *  cada payload al enviarlo; `lookup` completa los datos de una sesión nueva. */
export function createTranslator(directory, send, lookup = async () => ({})) {
  const root = realPath(directory)
  const sessions = new Map()
  const infos = new Map()
  const learn = (sessionID, info) => infos.set(sessionID, { ...infos.get(sessionID), ...info })

  const emit = (sessionID, name, extra) =>
    send(() => ({
      session_id: SESSION_PREFIX + sessionID.slice(-12), hook_event_name: name, cwd: directory,
      external: { runtime: 'opencode', ...infos.get(sessionID) }, ...extra,
    }))

  function open(sessionID) {
    let session = sessions.get(sessionID)
    if (!session) {
      session = { names: new Map(), running: new Map(), step: 0, waits: 0, waitID: '' }
      sessions.set(sessionID, session)
      send(async () => { learn(sessionID, { ...await lookup(sessionID), ...infos.get(sessionID) }) })
      emit(sessionID, 'SessionStart')
    }
    return session
  }

  function start(sessionID, id, tool, input, extra) {
    open(sessionID).running.set(id, { tool, input })
    emit(sessionID, 'PreToolUse', { tool_name: tool, tool_use_id: id, tool_input: input, ...extra })
  }

  function finish(sessionID, id, response, failed = false) {
    const session = sessions.get(sessionID)
    const call = session?.running.get(id)
    if (!call) return
    session.running.delete(id)
    emit(sessionID, failed ? 'PostToolUseFailure' : 'PostToolUse', {
      tool_name: call.tool, tool_use_id: id, tool_input: call.input, tool_response: response || '(sin salida)',
    })
  }

  /** Carga del modelo, cola de Ollama y lectura del contexto: puede durar minutos. */
  function wait(sessionID) {
    const session = open(sessionID)
    session.waits += 1
    session.waitID = `wait-${session.waits}`
    const step = session.step + 1
    start(sessionID, session.waitID, WAIT_CARD, { paso: step }, { summary: `paso ${step}`, new_step: true })
  }

  function reportUsage(sessionID, tokens) {
    if (!tokens || !sessions.has(sessionID)) return
    const prompt = (tokens.input ?? 0) + (tokens.cache?.read ?? 0) + (tokens.cache?.write ?? 0)
    const reply = (tokens.output ?? 0) + (tokens.reasoning ?? 0)
    // Al terminar un paso el modelo está cargado y Ollama ya sabe su contexto real
    send(async () => {
      const [provider, ...id] = (infos.get(sessionID)?.model ?? '').split('/')
      if (provider === 'ollama') learn(sessionID, await ollamaInfo(id.join('/')))
    })
    emit(sessionID, 'ExternalUsage', {
      tokens: prompt + reply,
      breakdown: { systemPrompt: 0, userMessages: prompt, toolResults: 0, reasoning: reply, subagentResults: 0 },
    })
  }

  function close(sessionID) {
    const session = sessions.get(sessionID)
    if (!session) return
    for (const id of [...session.running.keys()]) finish(sessionID, id, 'interrumpido', true)
    sessions.delete(sessionID)
    emit(sessionID, 'SessionEnd')
    send(() => { infos.delete(sessionID) })
  }

  return function handle(event) {
    const { type, data = {}, location } = event
    const { sessionID } = data
    if (!sessionID) return
    // OpenCode carga una copia del plugin por carpeta y todas reciben todos los eventos.
    if (location?.directory && realPath(location.directory) !== root) return
    if (!location && !sessions.has(sessionID)) return

    switch (type) {
      case 'session.renamed':
        if (!data.title?.trim()) break
        if (sessions.has(sessionID)) learn(sessionID, { title: clip(data.title) })
        // También llega con la sesión en pausa: solo cambia el nombre de su pestaña
        send(() => ({
          session_id: SESSION_PREFIX + sessionID.slice(-12), hook_event_name: 'ExternalRenamed', cwd: directory,
          external: { runtime: 'opencode', title: clip(data.title) },
        }))
        break
      case 'session.inbox.delivered':
        if (!sessions.get(sessionID)?.running.size) wait(sessionID)
        break
      case 'session.text.ended':
        if (data.text?.trim() && sessions.has(sessionID)) emit(sessionID, 'ExternalMessage', { message: clip(data.text) })
        break
      case 'session.step.ended':
        reportUsage(sessionID, data.tokens)
        if (data.finish === 'tool-calls') wait(sessionID)
        break
      case 'session.step.started': {
        // El tiempo que el modelo pasa generando se muestra como una tarjeta.
        const session = open(sessionID)
        session.step += 1
        finish(sessionID, session.waitID, 'el modelo responde')
        learn(sessionID, { ...describeModel(data.model), agent: data.agent })
        start(sessionID, `step-${data.assistantMessageID}`, GENERATE_CARD, { paso: session.step }, { summary: `paso ${session.step}` })
        break
      }
      case 'session.step.streamed':
        finish(sessionID, `step-${data.assistantMessageID}`, 'respuesta generada')
        break
      case 'session.step.failed':
        finish(sessionID, `step-${data.assistantMessageID}`, clip(data.error?.message), true)
        break
      case 'session.tool.input.started':
        open(sessionID).names.set(data.id, data.name)
        break
      case 'session.tool.called': {
        const name = open(sessionID).names.get(data.id) ?? 'herramienta'
        start(sessionID, data.id, TOOL_NAMES[name] ?? name, toHookInput(data.input))
        break
      }
      case 'session.tool.success': {
        const exit = data.metadata?.exit
        finish(sessionID, data.id, toText(data.content), typeof exit === 'number' && exit !== 0)
        break
      }
      case 'session.tool.failed':
        finish(sessionID, data.id, clip(data.error?.message) ?? toText(data.content), true)
        break
      case 'session.execution.succeeded':
      case 'session.execution.failed':
      case 'session.execution.interrupted':
        close(sessionID)
        break
      default:
        if (/^permission\..*asked$/.test(type)) {
          open(sessionID)
          emit(sessionID, 'Notification', {
            notification_type: 'permission_prompt', title: 'Permiso pendiente en OpenCode',
            message: clip([data.action, ...(data.resources ?? [])].filter(Boolean).join(' ')) || 'Permiso pendiente',
          })
        }
    }
  }
}

export default {
  id: 'beecomb-agents',
  setup(ctx) {
    const directory = ctx.location.directory
    const controller = new AbortController()
    let targets = []
    let targetsReadAt = 0
    let queue = Promise.resolve()

    // En cola para que los eventos lleguen en orden, sin frenar a OpenCode.
    const send = createPayload => {
      queue = queue.then(async () => {
        const payload = await createPayload()
        if (!payload) return
        const body = JSON.stringify(payload)
        if (Date.now() - targetsReadAt > TARGETS_CACHE_MS) {
          targets = findTargets(directory)
          targetsReadAt = Date.now()
        }
        await Promise.all(targets.map(port => post(port, body)))
        if (targets.length && payload.hook_event_name === 'SessionStart') {
          await new Promise(resolve => setTimeout(resolve, NEW_SESSION_PAUSE_MS))
        }
      }).catch(() => {})
    }

    const lookup = async sessionID => {
      const info = {}
      try {
        const session = await ctx.session.get({ sessionID })
        const { model, agent, title } = session?.data ?? session ?? {}
        Object.assign(info, describeModel(model), agent ? { agent } : {},
          title && !PLACEHOLDER_TITLE.test(title) ? { title: clip(title) } : {})
        const models = await ctx.model.list()
        const context = (models?.data ?? models)?.find(m => m.id === model?.id && m.providerID === model?.providerID)?.limit?.context
        if (context) info.contextMax = context
        if (model?.providerID === 'ollama') Object.assign(info, await ollamaInfo(model.id))
      } catch { /* sin estos datos se muestra igual, con lo que traigan los eventos */ }
      return info
    }

    const handle = createTranslator(directory, send, lookup)
    void (async () => {
      try {
        for await (const event of ctx.event.subscribe({ signal: controller.signal })) {
          try { handle(event) } catch { /* un evento inesperado no debe afectar a OpenCode */ }
        }
      } catch { /* suscripción cerrada */ }
    })()

    return async () => {
      await queue
      controller.abort()
    }
  },
}
