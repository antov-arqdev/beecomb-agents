// Part of Beecomb Agents (Apache-2.0); see NOTICE.
/**
 * The part of hook.js through which the user can act on a session from the panel.
 * Shared by extension/src/discovery.ts and scripts/setup.js (hence plain JS).
 *
 * Everything goes through files in ~/.claude/beecomb-agents/control, which only
 * the user can write (0700), so no web page nor other machine can send orders:
 *   stopped/<agent id>       that agent gets no more tools, so it ends
 *   notes/<tool use id>      text to add to the result of that call
 *   <session id>/message     text that wakes the session
 *   <session id>/listener    pid of the hook that waits for it
 */
'use strict'

/** Events after which a session starts waiting for messages again */
const LISTEN_EVENTS = ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'Stop']
const LISTEN_TIMEOUT_S = 24 * 60 * 60

function hookEntryFor(event, command, timeout) {
  const forward = { type: 'command', command, timeout }
  const listen = { type: 'command', command: `${command} --listen`, timeout: LISTEN_TIMEOUT_S, asyncRewake: true }
  return { hooks: [
    ...(event === 'UserPromptSubmit' ? [] : [forward]),
    ...(LISTEN_EVENTS.includes(event) ? [listen] : []),
  ] }
}

const CONTROL_SNIPPET = `
const LISTEN = process.argv.includes('--listen');
const CONTROL = path.join(DIR, 'control');
const isId = v => typeof v === 'string' && /^[\\w-]+$/.test(v);

/** Tell Claude Code what the user decided about this call, if anything. */
function applyControl(event) {
  const name = event.hook_event_name;
  if (name === 'PreToolUse' && isId(event.agent_id) && fs.existsSync(path.join(CONTROL, 'stopped', event.agent_id))) {
    fs.writeSync(1, JSON.stringify({ hookSpecificOutput: {
      hookEventName: name, permissionDecision: 'deny',
      permissionDecisionReason: 'The user stopped this agent from Beecomb Agents. Use no more tools: end now and say in one or two lines what was done and what was left.',
    } }));
  } else if ((name === 'PostToolUseFailure' || name === 'PostToolUse') && isId(event.tool_use_id)) {
    const file = path.join(CONTROL, 'notes', event.tool_use_id);
    let note;
    try { note = fs.readFileSync(file, 'utf8'); fs.unlinkSync(file); } catch { return; }
    fs.writeSync(1, JSON.stringify({ hookSpecificOutput: { hookEventName: name, additionalContext: note } }));
  }
}

/** Wait for a message for this session, one hook at a time, while Beecomb Agents is open. */
function listen(event) {
  if (event.agent_id || !isId(event.session_id) || !isWatched(event.cwd)) process.exit(0);
  const box = path.join(CONTROL, event.session_id);
  const lock = path.join(box, 'listener');
  const message = path.join(box, 'message');
  const owner = () => { try { return Number(fs.readFileSync(lock, 'utf8')); } catch { return 0; } };
  fs.mkdirSync(box, { recursive: true, mode: 0o700 });
  const current = owner();
  if (current) {
    try { process.kill(current, 0); process.exit(0); } catch {}
    try { fs.unlinkSync(lock); } catch {}
  }
  try { fs.writeFileSync(lock, String(process.pid), { flag: 'wx' }); } catch { process.exit(0); }
  const leave = code => { if (owner() === process.pid) try { fs.unlinkSync(lock); } catch {} process.exit(code); };
  for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(signal, () => leave(0));
  // Left by a hook that ended before reading it: too old to act on
  try { if (Date.now() - fs.statSync(message).mtimeMs > 600000) fs.unlinkSync(message); } catch {}
  const parent = process.ppid;
  let ticks = 0;
  setInterval(() => {
    if (fs.existsSync(message)) {
      const text = fs.readFileSync(message, 'utf8');
      fs.unlinkSync(message);
      fs.writeSync(2, text);
      leave(2);
    }
    if (process.ppid !== parent || owner() !== process.pid) leave(0);
    if (++ticks % 20 === 0 && !isWatched(event.cwd)) leave(0);
  }, 500);
}

/** Whether a live Beecomb Agents shows this folder. */
function isWatched(cwd) {
  if (!cwd) return false;
  const from = normPath(cwd);
  let files = [];
  try { files = fs.readdirSync(DIR); } catch {}
  return files.some(f => {
    if (!f.endsWith('.json') || f === 'workspaces.json') return false;
    try {
      const d = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
      const ws = normPath(d.workspace);
      return d.pid && isAlive(d.pid) && (from === ws || from.startsWith(ws + path.sep));
    } catch { return false; }
  });
}
`

module.exports = { CONTROL_SNIPPET, LISTEN_EVENTS, hookEntryFor }
