// Part of Beecomb Agents (Apache-2.0); see NOTICE.
/** English for every text of the interface. i18n.test.ts fails if one is missing. */
export const ENGLISH: Readonly<Record<string, string>> = {
  // Top bar and general
  'agente': 'agent', 'agentes': 'agents', 'Archivos': 'Files', 'Costo': 'Cost', 'Mensajes': 'Messages', 'Cronología': 'Timeline',
  'Tareas': 'Tasks', 'Equipo': 'Computer', 'Leyenda': 'Legend', '{n} nuevos': '{n} new', 'Sonido': 'Sound', 'Idioma': 'Language', 'Cerrar': 'Close',
  'EN VIVO': 'LIVE', 'CONECTADO': 'CONNECTED', 'SIN CONEXIÓN': 'OFFLINE', 'Revisar': 'Review', 'Reproducir': 'Play', 'Pausar': 'Pause', 'Reiniciar': 'Restart',
  'ESPERANDO UNA SESIÓN': 'WAITING FOR A SESSION',
  'Inicia una sesión de Claude Code para ver su actividad': 'Start a Claude Code session to see its activity',
  'Acercar': 'Zoom in', 'Alejar': 'Zoom out', 'Ver todo': 'Fit all', 'Mostrar datos': 'Toggle stats', 'Mostrar cuadrícula': 'Toggle grid',

  // Sessions
  'Sesiones': 'Sessions', 'Elige una sesión': 'Choose a session', 'ninguna': 'none', 'Sesión: {name}. {n} en total': 'Session: {name}. {n} in total',
  'con novedades': 'has news', 'activa': 'active', 'terminada': 'finished', 'Quitar de la lista': 'Remove from the list', 'Quitar {name} de la lista': 'Remove {name} from the list',

  // Agents
  'Orquestador': 'Orchestrator', 'Desarrollador local': 'Local developer', 'Agente': 'Agent', 'Contexto': 'Context', 'Esfuerzo': 'Effort',
  'bajo': 'low', 'medio': 'medium', 'alto': 'high', 'muy alto': 'very high', 'máximo': 'max', 'por defecto': 'default',
  'RAM: modelo sin cargar': 'RAM: model not loaded', 'RAM: compartida con Claude': 'RAM: shared with Claude',
  'herramienta': 'tool', 'herramientas': 'tools', '{time} s activo': 'alive {time}s',
  'Pensando': 'Thinking', 'Pensando…': 'Thinking…', 'Usando una herramienta': 'Using a tool', 'Espera tu permiso': 'Needs your permission',
  'En espera': 'Idle', 'Terminado': 'Finished', 'Falló': 'Failed', 'En pausa': 'Paused',
  'Arquitectura': 'Architecture', 'Implementación': 'Implementation', 'Pruebas': 'Testing', 'Revisión y seguridad': 'Review and security', 'Diagnóstico': 'Diagnosis', 'Otros': 'Others',

  // Tool calls
  'En curso': 'Running', 'En curso · {time}': 'Running · {time}', 'Listo': 'Done', 'Listo en {time}': 'Done in {time}', 'Falló en {time}': 'Failed in {time}',
  'Sin novedades hace {time}': 'No news for {time}',
  '+{added} −{removed} líneas': '+{added} −{removed} lines', 'línea nueva': 'new line', 'líneas nuevas': 'new lines', 'acción': 'action', 'acciones': 'actions',
  'Esperando al modelo': 'Waiting for the model', 'Generando respuesta': 'Writing the answer', '(sin salida)': '(no output)', 'Resultado:': 'Result:',
  'desde la línea {n}': 'from line {n}', '{n} líneas': '{n} lines', 'en {path}': 'in {path}',
  'ARCHIVO': 'FILE', 'PATRÓN': 'PATTERN', 'HALLAZGO': 'FINDING', 'CÓDIGO': 'CODE', 'agente: {name}': 'agent: {name}',

  // Relaunch
  '↻ Relanzar': '↻ Relaunch', 'Sí, relanzar': 'Yes, relaunch', 'No': 'No', 'Cerrando lo que estaba bloqueado…': 'Closing what was stuck…',
  'Se cerrará y Claude lo lanzará de nuevo. ¿Seguir?': 'It will be closed and Claude will launch it again. Continue?',
  'Sin conexión.': 'No connection.', 'Beecomb Agents no respondió. Recarga la página y repite.': 'Beecomb Agents did not answer. Reload the page and try again.',
  'Petición no válida.': 'Invalid request.', 'No se pudo relanzar.': 'It could not be relaunched.', 'Ese comando ya terminó.': 'That command already ended.', 'Ese agente ya terminó.': 'That agent already ended.',
  'Comando cerrado: ya se relanzó 3 veces.': 'Command closed: it was already relaunched 3 times.', 'Agente cerrado: ya se relanzó 3 veces.': 'Agent closed: it was already relaunched 3 times.',
  'Comando cerrado. Claude lo ejecutará de nuevo (intento {attempt} de 3).': 'Command closed. Claude will run it again (attempt {attempt} of 3).',
  'Agente detenido. Claude lanzará otro (intento {attempt} de 3).': 'Agent stopped. Claude will launch another one (attempt {attempt} of 3).',
  'Esta sesión todavía no puede recibir avisos. Escribe algo en ella, o ábrela de nuevo, y repite.': 'This session cannot receive notices yet. Write something in it, or open it again, and retry.',
  'No encontré el proceso de esta sesión.': 'The process of this session was not found.', 'No encontré el proceso de ese comando.': 'The process of that command was not found.',
  'Hay varios comandos iguales en marcha y no puedo distinguir cuál cerrar.': 'Several identical commands are running and there is no telling which one to close.',

  'Esa tarea ya no está pendiente en el archivo de tareas.': 'That task is no longer pending in the task file.', 'Tarea cerrada: ya se relanzó 3 veces.': 'Task closed: it was already relaunched 3 times.',
  'Claude retomará la tarea (intento {attempt} de 3).': 'Claude will take the task up again (attempt {attempt} of 3).',

  // Stuck
  'Bloqueos': 'Stuck', 'BLOQUEOS': 'STUCK', 'bloqueos': 'what is stuck', 'Sin respuesta': 'No response', 'Sin respuesta · {time}': 'No response · {time}', 'Cerrándose…': 'Closing…',
  'Intento {n} de 3': 'Attempt {n} of 3', 'Intento 1 de 3': 'Attempt 1 of 3', 'Cerrado tras 3 intentos': 'Closed after 3 attempts', 'Terminó bien en el intento {n}': 'Ended well on attempt {n}',
  'Se le pidió terminar. Si no se cierra, pulsa Esc en su sesión.': 'It was asked to end. If it does not close, press Esc in its session.',
  'Relánzalo tú: el relanzamiento automático está apagado.': 'Relaunch it yourself: automatic relaunch is off.',
  'No se relanza solo: pudo quedar a medias algo que no conviene repetir.': 'Not relaunched by itself: something unsafe to repeat may be half done.',
  'No se relanza solo: ya estaba así al abrir Beecomb Agents.': 'Not relaunched by itself: it was already like this when Beecomb Agents opened.',
  'No se relanza solo: esta sesión se bloqueó demasiadas veces en una hora.': 'Not relaunched by itself: this session got stuck too many times in one hour.',
  'No se pudo relanzar solo; se intentará de nuevo.': 'It could not be relaunched by itself; it will be tried again.', 'Se relanzará solo en breve.': 'It will be relaunched by itself shortly.',
  'Relanzar automáticamente': 'Relaunch automatically', 'Encendido': 'On', 'Apagado': 'Off', 'Bloqueado tras': 'Stuck after', '{n} min': '{n} min', 'sin actividad': 'without activity',
  'Lo que se bloquea se cierra y Claude lo lanza de nuevo, hasta 3 veces. Un agente que solo piensa tiene el doble de tiempo. Lo delicado, como git push, migraciones o borrados, siempre te lo deja a ti.':
    'What gets stuck is closed and Claude launches it again, up to 3 times. An agent that is only thinking gets twice the time. Anything delicate, such as git push, migrations or deletions, is always left to you.',
  'Esperando los datos de Beecomb Agents…': 'Waiting for the data of Beecomb Agents…', 'SIN RESPUESTA AHORA': 'NOT RESPONDING NOW', 'Nada bloqueado en esta sesión.': 'Nothing stuck in this session.', 'Ver en el panal': 'Show in the honeycomb',
  'RELANZAMIENTOS (24 HORAS)': 'RELAUNCHES (24 HOURS)', 'Ninguno en esta sesión.': 'None in this session.', 'automático': 'automatic', 'lo pediste tú': 'you asked for it',
  'un agente que no escribe ni usa herramientas, o un comando que no usa la CPU, durante los minutos que elijas': 'an agent that neither writes nor uses tools, or a command that does not use the CPU, for as many minutes as you choose',
  'No cuenta como bloqueo': 'Not counted as stuck', 'esperar tu permiso, cargar el modelo local o que la GPU siga trabajando': 'waiting for your permission, loading the local model or the GPU still working',
  'cuántas veces se relanzó; si termina bien, la cuenta vuelve a cero': 'how many times it was relaunched; if it ends well, the count goes back to zero',
  'no se lanza más y Claude te explica qué pasó': 'it is not launched again and Claude explains what happened',
  'se enciende o se apaga en el panel Bloqueos; lo delicado siempre espera tu decisión': 'turned on or off in the Stuck panel; anything delicate always waits for your decision',
  'Relanzar una tarea': 'Relaunch a task', 'en la tabla de tareas: relanza al agente que la tiene o, si nadie la tiene, pide a Claude que la retome': 'in the task table: relaunches the agent that has it or, if nobody has it, asks Claude to take it up again',
  'Cierra a su agente y pide a Claude que lo lance de nuevo': 'Closes its agent and asks Claude to launch it again', 'Ningún agente la tiene: pide a Claude que la retome': 'No agent has it: asks Claude to take it up again', '¿Seguro?': 'Sure?',

  // Messages
  'MENSAJES': 'MESSAGES', 'Todos': 'All', 'Todavía no hay mensajes.': 'No messages yet.', '↓ Lo más reciente': '↓ Latest', 'Ver menos': 'See less', 'Ver más': 'See more',
  'Ver este agente en el panal': 'Show this agent in the honeycomb', 'Este agente ya terminó': 'This agent already ended',
  'Ejecuta': 'Runs', 'Lee': 'Reads', 'Edita': 'Edits', 'Crea': 'Creates', 'Busca': 'Searches', 'Encarga': 'Delegates', 'Consulta': 'Fetches', 'Busca en la web': 'Searches the web',
  'Actualiza sus tareas': 'Updates its tasks', 'Espera al modelo': 'Waits for the model', 'Escribe su respuesta': 'Writes its answer', 'Usa {tool}': 'Uses {tool}', 'una herramienta': 'a tool',

  // Tasks
  'TAREAS': 'TASKS', 'Pendiente': 'Pending', 'Bloqueada': 'Blocked', 'Hecha': 'Done', 'Tareas hechas': 'Tasks done', 'Tareas hechas según {file}': 'Tasks done according to {file}',
  '{done} de {total}': '{done} of {total}', 'Proyecto': 'Project', 'Agentes': 'Agents', 'Tarea': 'Task', 'Estado': 'Status',
  'No hay tareas: no encontré docs/TASKS.md en el proyecto y ningún agente tiene su lista.': 'No tasks: there is no docs/TASKS.md in the project and no agent keeps a list.',

  // Timeline
  'CRONOLOGÍA': 'TIMELINE', 'Herramienta': 'Tool', 'Permiso': 'Permission', 'Todavía no hay actividad': 'No activity yet', 'Iniciando': 'Starting', 'Espera permiso': 'Needs permission', 'falló': 'failed',

  // Files and cost
  'ATENCIÓN A ARCHIVOS': 'FILE ATTENTION', 'Todavía no se abrió ningún archivo': 'No files accessed yet', 'lectura': 'read', 'lecturas': 'reads', 'edición': 'edit', 'ediciones': 'edits',
  'archivo': 'file', 'archivos': 'files', '{n} tokens en lecturas': '{n} tokens in file reads', 'POR HERRAMIENTA': 'BY TOOL',

  // Computer
  'EQUIPO': 'COMPUTER', 'Batería': 'Battery', 'Temperatura': 'Temperature', 'normal': 'normal', 'algo alta': 'somewhat high', 'alta': 'high', 'crítica': 'critical',
  '{used} de {total}': '{used} of {total}', 'últimos {n} min': 'last {n} min', 'último minuto': 'last minute', 'hace {n} s': '{n} s ago', 'hace {n} min': '{n} min ago',
  '{name}, {span}. Ahora: {value}': '{name}, {span}. Now: {value}',

  // Legend
  'LEYENDA': 'LEGEND',
  'Estado del agente (borde)': 'Agent state (border)', 'el modelo está generando su respuesta': 'the model is generating its answer', 'por ejemplo, ejecuta un comando': 'for example, runs a command',
  'lleva un candado y ondas': 'has a lock and ripples', 'todavía no ha empezado o no tiene trabajo': 'has not started yet or has no work', 'desaparece a los 10 segundos': 'goes away after 10 seconds',
  'Datos de cada agente': 'Data of each agent', 'Logo': 'Logo', 'fabricante del modelo que usa': 'maker of the model it uses', 'cuánto razona antes de responder': 'how much it reasons before answering',
  'tokens ocupados y máximo; la barra pasa a ámbar y a rojo al llenarse': 'tokens in use and maximum; the bar turns amber and red as it fills up',
  'RAM y CPU del orquestador': 'RAM and CPU of the orchestrator', 'Claude Code y los programas que lanzó': 'Claude Code and the programs it launched',
  'RAM y CPU de los demás agentes de Claude': 'RAM and CPU of the other Claude agents',
  'solo los comandos que tienen en marcha; el resto lo comparten con el orquestador': 'only the commands they have running; the rest is shared with the orchestrator',
  'RAM y CPU de un modelo local': 'RAM and CPU of a local model', 'el modelo cargado en Ollama; si lo usan varios agentes, es la misma memoria': 'the model loaded in Ollama; if several agents use it, it is the same memory',
  'CPU': 'CPU', 'porcentaje de todo el equipo; los modelos locales trabajan sobre todo con la GPU': 'percentage of the whole computer; local models work mostly on the GPU',
  'precio por API; los modelos locales no lo muestran': 'API price; local models do not show it',
  'Línea bajo RAM y GPU': 'Line under RAM and GPU',
  'cómo cambió en los últimos 10 minutos, de 0 a 100 %; el punto blanco es el valor actual. Pasa el ratón por la línea y un punto ámbar muestra el dato de cada instante, para compararlos':
    'how it changed in the last 10 minutes, from 0 to 100%; the white dot is the current value. Move the mouse along the line and an amber dot shows the value at each moment, to compare them',
  'Temperatura del equipo': 'Computer temperature', 'Chip': 'Chip', 'el punto más caliente del procesador, que incluye la GPU': 'the hottest spot of the processor, which includes the GPU',
  'SSD y Batería': 'SSD and Battery', 'el sensor más caliente de cada uno': 'the hottest sensor of each one',
  'Normal, algo alta, alta o crítica': 'Normal, somewhat high, high or critical', 'cómo la valora macOS; desde «alta», baja la velocidad del equipo': 'how macOS rates it; from “high” on, the computer slows down',
  'Herramientas (hexágonos pequeños)': 'Tools (small hexagons)', 'Terminada': 'Finished', 'Sin novedades': 'No news',
  'el agente lleva más de un minuto sin hacer nada': 'the agent has done nothing for over a minute',
  'comando': 'command', 'lee un archivo': 'reads a file', 'edita un archivo': 'edits a file', 'crea un archivo': 'creates a file', 'busca texto': 'searches text', 'busca archivos': 'searches files',
  'lanza un agente': 'launches an agent', 'consulta la web': 'fetches a web page', 'el modelo local se carga o está en cola': 'the local model is loading or queued', 'el modelo local escribe': 'the local model is writing',
  'Más herramientas': 'More tools', 'haz clic en el agente para verlas': 'click the agent to see them', 'Grupos de agentes': 'Agent groups',
  'Puntos que viajan por las líneas': 'Dots that travel along the lines', 'Encargo': 'Assignment', 'el orquestador pasa una tarea': 'the orchestrator hands over a task', 'Entrega': 'Delivery', 'el agente devuelve su resultado': 'the agent returns its result',
  'Ratón': 'Mouse', 'Clic en un agente': 'Click an agent', 'lo enfoca con sus herramientas alrededor': 'focuses it, with its tools around', 'Clic en una herramienta': 'Click a tool', 'muestra su detalle': 'shows its details',
  'Relanzar': 'Relaunch',
  'sale abajo al hacer clic en un agente o en un Bash en curso: lo cierra y pide a su sesión de Claude que lo lance de nuevo, hasta 3 veces': 'appears below when you click an agent or a running Bash: it closes it and asks its Claude session to launch it again, up to 3 times',
  'Arrastrar': 'Drag', 'mueve el agente o la vista': 'moves the agent or the view', 'Rueda o pellizco': 'Wheel or pinch', 'zoom': 'zoom',
  'Teclas': 'Keys', 'cronología y tareas': 'timeline and tasks', 'tareas': 'tasks', 'recursos del equipo': 'computer resources', 'esta leyenda': 'this legend', 'mensajes': 'messages', 'costo': 'cost',
  'Mayús + F': 'Shift + F', 'ver todo': 'fit all', 'cuadrícula': 'grid', 'Espacio': 'Space', 'pausar o seguir': 'pause or resume', 'quitar el foco': 'clear the focus',
}
