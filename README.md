# Beecomb Agents

**Your Claude Code agents and your local models, live, in one honeycomb.**

[Léelo en español](README.es.md)

![Beecomb Agents with several example agents](docs/screenshot.jpg)

Beecomb Agents is a VS Code extension, and also a local page in the browser, to see what each agent does while it works. It is made for a workflow where Claude designs, hands out and reviews the work, and a local model (with OpenCode and Ollama) writes the code.

> Based on [Agent Flow](https://github.com/patoles/agent-flow), by Simon Patole. This is an independent project, not affiliated with Agent Flow nor endorsed by its author.

## What it shows

- **One hexagon per agent**, with its logo, model, effort, context, cost, RAM and CPU. Local models show no cost.
- **Groups by role:** architecture, implementation, testing, review and security, and diagnosis.
- **Its tools** around it. Click an agent to focus on it and move the others away.
- **Computer:** CPU, RAM, GPU and temperatures, with the last 10 minutes of RAM and GPU.
- **Progress of each agent:** what it is doing, for how long, and a warning when nothing has happened for a while.
- **Relaunch:** if an agent or a command gets stuck, click it and press **Relaunch**. It is closed, and the Claude session that created it launches it again, up to 3 times.
- **Stuck:** finds what stopped making progress, marks it in red and, if you turn that on with the **Stuck** button, relaunches it by itself. You also choose the waiting time there.
- **Messages, timeline and tasks:** what each agent does and the progress of your `TASKS.md`.
- **In English or Spanish.** The **ES | EN** switch changes the whole interface.
- **Cost of the whole session.** If you pay for a subscription, it is the API equivalent, not a charge.

## Stuck work and relaunches

Something is stuck after 5 minutes (or 2, or 10) without activity:

| What | Without activity means |
|---|---|
| Command | Its processes use no CPU |
| Local model | There is no news from it and the GPU is not working |
| Claude agent | It neither writes nor has a tool running |

Waiting for a permission or for the model to load does not count. What is stuck is marked in red, and you relaunch it. If you turn on the automatic relaunch, which is off by default, what is stuck is closed and its session is asked to launch it again. An agent that is only thinking gets twice the time.

- **Three attempts.** If it gets stuck again, it is closed and Claude explains what happened. If it ends well, the count goes back to zero.
- **Delicate work is not repeated by itself:** `git push`, deployments, migrations, deletions or anything that gets sent. It is recognized by the text of the command, so a script with another name can go unnoticed.
- **Neither is** what was already stuck when you opened the panel, nor anything beyond 6 relaunches per hour in a session.
- **Tasks:** the table shows which agent has each task if its assignment mentions the id (for example, `T012`). **Relaunch** acts on that agent or, if nobody has the task, asks Claude to take it up.

**Limits:** a tool that hangs and is not a command is not detected, because it looks the same as one waiting for a permission. A command that only waits for the network can look stuck.

## Requirements

- Claude Code or Codex
- [Node.js](https://nodejs.org/) 20 or later: the Claude Code hooks use it
- VS Code 1.85 or later, for the extension
- [pnpm](https://pnpm.io/), only to build from source
- OpenCode and Ollama, only to see local models

The computer usage has been tested on a Mac with Apple Silicon. Temperatures only exist there.

## Installation

### In VS Code

1. Open Extensions (`Cmd+Shift+X`, or `Ctrl+Shift+X` on Windows and Linux), search for **Beecomb Agents** and install it.
2. Open the folder of the project where you use Claude Code.
3. Press `Cmd+Alt+A` (`Ctrl+Alt+A` on Windows and Linux).
4. Start a new Claude Code session in that folder: the ones that were already open may not send every event.

### From source

```bash
git clone https://github.com/antov-arqdev/beecomb-agents.git
cd beecomb-agents
pnpm install
cd extension
npx @vscode/vsce package --no-dependencies -o ../beecomb-agents.vsix
code --install-extension ../beecomb-agents.vsix
```

### In the browser

With the source downloaded and `pnpm install` done:

```bash
pnpm run build:app
```

Then, from the folder of the project that you want to watch:

```bash
/path/to/beecomb-agents/beecomb.sh
```

### Local models with OpenCode

From the source folder, copy the plugin and restart the OpenCode service:

```bash
mkdir -p ~/.config/opencode/plugins
cp opencode-plugin/beecomb-agents.js ~/.config/opencode/plugins/
opencode service restart
```

When Claude launches `opencode run`, the local model appears joined to its session.

## Keys

| Key | Action |
|---|---|
| `C` | Messages |
| `T` | Timeline and tasks |
| `K` | Tasks |
| `B` | Stuck |
| `R` | Computer |
| `L` | Legend |
| `Shift+F` | See the whole honeycomb |
| `Esc` | Leave the focus |

## VS Code settings

| Setting | Default | What for |
|---|---|---|
| `beecomb.runtime` | `auto` | What to watch: `auto`, `claude` or `codex` |
| `beecomb.autoOpen` | `false` | Open the panel when a session starts |
| `beecomb.eventLogPath` | empty | Read events from a JSONL file |

## Privacy

- **No telemetry.** It sends nothing to Agent Flow, to its author or to anyone: it was removed from the code, an automatic test fails if an outside address appears, and the page has connections outside your computer blocked.
- The data is read and shown on your computer, with servers that only listen on `127.0.0.1`.
- **It adds hooks to `~/.claude/settings.json`** the first time you open the panel. They send the Claude Code events to Beecomb Agents, inside your computer, and hand the notice to the session when you press **Relaunch**.
- The page shows your messages and commands without asking for a password: while it is open, other programs on your computer could read it.
- **Relaunching closes processes**, only those of your Claude Code sessions: when you confirm it or, if the automatic relaunch is on, when they get stuck. Other web pages cannot ask for it.

## Development

```bash
pnpm run build:app           # browser version, in app/dist
pnpm run build:all           # extension, in extension/dist
pnpm test                    # scripts, app and web
pnpm --dir extension test    # extension
```

## License

[Apache 2.0](LICENSE). See [NOTICE](NOTICE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

"Agent Flow" is a trademark of Simon Patole. The model logos belong to their owners and are only used to identify them.
