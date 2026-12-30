# Beecomb Agents

**Tus agentes de Claude Code y tus modelos locales, en vivo, en un solo panal.**

[Read this in English](README.md)

![Beecomb Agents con varios agentes de ejemplo](docs/captura.jpg)

Beecomb Agents es una extensión de VS Code, y también una página local en el navegador, para ver qué hace cada agente mientras trabaja. Está pensada para un flujo en el que Claude diseña, reparte y revisa, y un modelo local (con OpenCode y Ollama) programa.

> Basado en [Agent Flow](https://github.com/patoles/agent-flow), de Simon Patole. Es un proyecto independiente, sin relación con Agent Flow ni respaldo de su autor.

## Qué muestra

- **Un hexágono por agente**, con su logo, modelo, esfuerzo, contexto, costo, RAM y CPU. Los modelos locales no muestran costo.
- **Grupos por tipo:** arquitectura, implementación, pruebas, revisión y seguridad, y diagnóstico.
- **Sus herramientas** alrededor. Con un clic en un agente, lo enfoca y aparta a los demás.
- **Equipo:** CPU, RAM, GPU y temperaturas, con la evolución de los últimos 10 minutos.
- **Avance de cada agente:** qué hace ahora, cuánto lleva, y un aviso si pasa mucho tiempo sin novedades.
- **Relanzar:** si un agente o un comando se bloquea, haz clic en él y pulsa **Relanzar**. Se cierra y la sesión de Claude que lo creó lo lanza de nuevo, hasta 3 veces.
- **Bloqueos:** detecta lo que deja de avanzar, lo marca en rojo y, si lo enciendes en el botón **Bloqueos**, lo relanza solo. Ahí también eliges el tiempo de espera.
- **Mensajes, timeline y tareas:** lo que hace cada agente y el avance de tu `TASKS.md`.
- **En español o en inglés.** El selector **ES | EN** cambia toda la interfaz.
- **Costo de toda la sesión.** Si pagas suscripción, es el equivalente por API, no un cobro.

## Bloqueos y relanzamientos

Algo está bloqueado si pasa 5 minutos (o 2, o 10) sin actividad:

| Qué | Sin actividad significa |
|---|---|
| Comando | Sus procesos no usan la CPU |
| Modelo local | No hay novedades suyas y la GPU no trabaja |
| Agente de Claude | No escribe ni tiene una herramienta en marcha |

No cuenta esperar un permiso ni cargar el modelo. Lo bloqueado se marca en rojo y lo relanzas tú. Si enciendes el relanzamiento automático, que viene apagado, se cierra lo bloqueado y se pide a su sesión que lo lance de nuevo. Un agente que solo piensa tiene el doble de tiempo.

- **Tres intentos.** Si vuelve a bloquearse, se cierra y Claude explica qué pasó. Si termina bien, la cuenta vuelve a cero.
- **Lo delicado no se repite solo:** `git push`, despliegues, migraciones, borrados o envíos. Se reconoce por el texto del comando, así que un script con otro nombre puede pasar inadvertido.
- **Tampoco** lo que ya estaba bloqueado al abrir el panel, ni más de 6 veces por hora en una sesión.
- **Tareas:** la tabla muestra qué agente tiene cada tarea si su encargo menciona el id (por ejemplo, `T012`). **Relanzar** actúa sobre ese agente o, si nadie la tiene, pide a Claude que la retome.

**Límites:** una herramienta que no sea un comando y se quede colgada no se detecta, porque se ve igual que una que espera permiso. Un comando que solo espera a la red puede parecer bloqueado.

## Requisitos

- Claude Code o Codex
- [Node.js](https://nodejs.org/) 20 o posterior: lo usan los hooks de Claude Code
- VS Code 1.85 o posterior, para la extensión
- [pnpm](https://pnpm.io/), solo para compilar desde el código
- OpenCode y Ollama, solo para ver modelos locales

El consumo del equipo se ha probado en un Mac con Apple Silicon. Las temperaturas solo existen ahí.

## Instalación

### En VS Code

1. Abre Extensiones (`Cmd+Shift+X`, o `Ctrl+Shift+X` en Windows y Linux), busca **Beecomb Agents** e instálala.
2. Abre la carpeta del proyecto donde usas Claude Code.
3. Pulsa `Cmd+Alt+A` (`Ctrl+Alt+A` en Windows y Linux).
4. Inicia una sesión nueva de Claude Code en esa carpeta: las que ya estaban abiertas podrían no enviar todos los eventos.

### Desde el código

```bash
git clone https://github.com/antov-arqdev/beecomb-agents.git
cd beecomb-agents
pnpm install
cd extension
npx @vscode/vsce package --no-dependencies -o ../beecomb-agents.vsix
code --install-extension ../beecomb-agents.vsix
```

### En el navegador

Con el código descargado y `pnpm install` hecho:

```bash
pnpm run build:app
```

Después, desde la carpeta del proyecto que quieras observar:

```bash
/ruta/a/beecomb-agents/beecomb.sh
```

### Modelos locales con OpenCode

Desde la carpeta del código, copia el plugin y reinicia el servicio de OpenCode:

```bash
mkdir -p ~/.config/opencode/plugins
cp opencode-plugin/beecomb-agents.js ~/.config/opencode/plugins/
opencode service restart
```

Cuando Claude lance `opencode run`, el modelo local aparecerá unido a su sesión.

## Teclas

| Tecla | Acción |
|---|---|
| `C` | Mensajes |
| `T` | Cronología y tareas |
| `K` | Tareas |
| `B` | Bloqueos |
| `R` | Equipo |
| `L` | Leyenda |
| `Shift+F` | Ver todo el panal |
| `Esc` | Quitar el foco |

## Ajustes de VS Code

| Ajuste | Por defecto | Para qué |
|---|---|---|
| `beecomb.runtime` | `auto` | Qué observar: `auto`, `claude` o `codex` |
| `beecomb.autoOpen` | `false` | Abrir el panel cuando empiece una sesión |
| `beecomb.eventLogPath` | vacío | Leer eventos de un archivo JSONL |

## Privacidad

- **Sin telemetría.** No envía nada a Agent Flow, a su autor ni a nadie: se eliminó del código, una prueba automática falla si aparece una dirección externa y la página tiene bloqueadas las conexiones fuera de tu equipo.
- Los datos se leen y se muestran en tu equipo, con servidores que solo escuchan en `127.0.0.1`.
- **Añade hooks a `~/.claude/settings.json`** la primera vez que abres el panel. Envían los eventos de Claude Code a Beecomb Agents, dentro de tu equipo, y entregan a la sesión el aviso cuando pulsas **Relanzar**.
- La página muestra tus mensajes y comandos sin pedir contraseña: mientras está abierta, otros programas de tu equipo podrían leerla.
- **Relanzar cierra procesos**, solo los de tus sesiones de Claude Code: cuando lo confirmas o, si el relanzamiento automático está encendido, cuando se bloquean. Otras páginas web no pueden pedirlo.

## Desarrollo

```bash
pnpm run build:app           # versión del navegador, en app/dist
pnpm run build:all           # extensión, en extension/dist
pnpm test                    # scripts, app y web
pnpm --dir extension test    # extensión
```

## Licencia

[Apache 2.0](LICENSE). Consulta [NOTICE](NOTICE) y [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

«Agent Flow» es una marca de Simon Patole. Los logos de los modelos pertenecen a sus dueños y solo sirven para identificarlos.
