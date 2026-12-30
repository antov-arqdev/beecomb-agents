// Part of Beecomb Agents (Apache-2.0); see NOTICE.
import { t } from '@/lib/i18n'
import type { ReactNode } from 'react'
import { COLORS } from '@/lib/colors'
import { AGENT_ROLES } from '@/lib/agent-roles'
import { Z } from '@/lib/agent-types'
import { MINI_SYMBOLS } from './canvas/draw-tool-calls'
import { PanelHeader, SlidingPanel, stopPropagationHandlers } from './shared-ui'

function Hexagon({ color, children, dashed }: { color: string; children?: ReactNode; dashed?: boolean }) {
  return (
    <svg width="22" height="24" viewBox="0 0 22 24" className="shrink-0" aria-hidden>
      <polygon
        points="11,1.5 20,6.7 20,17.3 11,22.5 2,17.3 2,6.7" fill={COLORS.void} stroke={color} strokeWidth="2"
        strokeDasharray={dashed ? '3 2.5' : undefined}
      />
      <text x="11" y="15.5" textAnchor="middle" fontSize="10" fontFamily="monospace" fontWeight="bold" fill={color}>{children}</text>
    </svg>
  )
}

function Dot({ color }: { color: string }) {
  return <span className="shrink-0 rounded-full" style={{ width: 10, height: 10, margin: '0 6px', background: color, boxShadow: `0 0 6px ${color}` }} />
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="font-mono text-[10px] tracking-wider mb-1.5 pb-1" style={{ color: COLORS.holoBase, borderBottom: `1px solid ${COLORS.glassBorder}` }}>
        {t(title).toUpperCase()}
      </h3>
      <div className="flex flex-col gap-1.5">{children}</div>
    </section>
  )
}

function Row({ mark, name, children }: { mark?: ReactNode; name: string; children?: string }) {
  return (
    <div className="flex items-center gap-2 leading-snug">
      {mark}
      <span style={{ color: COLORS.textDim }}>
        <strong style={{ color: COLORS.textPrimary }}>{t(name)}</strong>{children && <> · {t(children)}</>}
      </span>
    </div>
  )
}

const STATES = [
  { color: COLORS.thinking, name: 'Pensando', text: 'el modelo está generando su respuesta' },
  { color: COLORS.tool_calling, name: 'Usando una herramienta', text: 'por ejemplo, ejecuta un comando' },
  { color: COLORS.waiting_permission, name: 'Espera tu permiso', text: 'lleva un candado y ondas', dashed: true },
  { color: COLORS.idle, name: 'En espera', text: 'todavía no ha empezado o no tiene trabajo' },
  { color: COLORS.complete, name: 'Terminado', text: 'desaparece a los 10 segundos', dashed: true },
]

const TOOL_NAMES: ReadonlyArray<[string, string]> = [
  ['Bash', 'comando'], ['Read', 'lee un archivo'], ['Edit', 'edita un archivo'], ['Write', 'crea un archivo'],
  ['Grep', 'busca texto'], ['Glob', 'busca archivos'], ['Agent', 'lanza un agente'], ['WebFetch', 'consulta la web'],
  ['Esperando al modelo', 'el modelo local se carga o está en cola'], ['Generando respuesta', 'el modelo local escribe'],
]

const SHORTCUTS: ReadonlyArray<[string, string]> = [
  ['T', 'cronología y tareas'], ['K', 'tareas'], ['R', 'recursos del equipo'], ['L', 'esta leyenda'], ['B', 'bloqueos'],
  ['F', 'archivos'], ['C', 'mensajes'], ['$', 'costo'], ['Mayús + F', 'ver todo'],
  ['G', 'cuadrícula'], ['Espacio', 'pausar o seguir'], ['Esc', 'quitar el foco'],
]

export function LegendPanel({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  if (!visible) return null
  return (
    <SlidingPanel
      visible position={{ right: 12, top: 44, bottom: 84 }} zIndex={Z.transcriptPanel}
      width="min(340px, calc(100% - 24px))" {...stopPropagationHandlers}
    >
      <div className="glass-card relative flex flex-col" style={{ maxHeight: '100%' }}>
        <PanelHeader onClose={onClose}>
          <span className="text-[10px] font-mono tracking-wider" style={{ color: COLORS.textPrimary }}>{t('LEYENDA')}</span>
        </PanelHeader>
        <div className="overflow-auto flex flex-col gap-4 text-[11px] pr-1">
          <Section title="Estado del agente (borde)">
            {STATES.map(s => <Row key={s.name} mark={<Hexagon color={s.color} dashed={s.dashed} />} name={s.name}>{s.text}</Row>)}
          </Section>
          <Section title="Datos de cada agente">
            <Row name="Logo">fabricante del modelo que usa</Row>
            <Row name="Esfuerzo">cuánto razona antes de responder</Row>
            <Row name="Contexto">tokens ocupados y máximo; la barra pasa a ámbar y a rojo al llenarse</Row>
            <Row name="RAM y CPU del orquestador">Claude Code y los programas que lanzó</Row>
            <Row name="RAM y CPU de los demás agentes de Claude">solo los comandos que tienen en marcha; el resto lo comparten con el orquestador</Row>
            <Row name="RAM y CPU de un modelo local">el modelo cargado en Ollama; si lo usan varios agentes, es la misma memoria</Row>
            <Row name="CPU">porcentaje de todo el equipo; los modelos locales trabajan sobre todo con la GPU</Row>
            <Row name="Costo">precio por API; los modelos locales no lo muestran</Row>
          </Section>
          <Section title="Equipo">
            <Row name="Línea bajo RAM y GPU">cómo cambió en los últimos 10 minutos, de 0 a 100 %; el punto blanco es el valor actual. Pasa el ratón por la línea y un punto ámbar muestra el dato de cada instante, para compararlos</Row>
          </Section>
          <Section title="Temperatura del equipo">
            <Row name="Chip">el punto más caliente del procesador, que incluye la GPU</Row>
            <Row name="SSD y Batería">el sensor más caliente de cada uno</Row>
            <Row name="Normal, algo alta, alta o crítica">cómo la valora macOS; desde «alta», baja la velocidad del equipo</Row>
          </Section>
          <Section title="Herramientas (hexágonos pequeños)">
            <Row mark={<Hexagon color={COLORS.tool} />} name="En curso" />
            <Row mark={<Hexagon color={COLORS.return} />} name="Terminada">desaparece a los 10 segundos</Row>
            <Row mark={<Hexagon color={COLORS.error} />} name="Falló" />
            <Row name="Sin novedades">el agente lleva más de un minuto sin hacer nada</Row>
            {TOOL_NAMES.map(([tool, text]) => <Row key={tool} mark={<Hexagon color={COLORS.textPrimary}>{MINI_SYMBOLS[tool]}</Hexagon>} name={tool}>{text}</Row>)}
            <Row mark={<Hexagon color={COLORS.textPrimary}>+N</Hexagon>} name="Más herramientas">haz clic en el agente para verlas</Row>
          </Section>
          <Section title="Bloqueos">
            <Row mark={<Hexagon color={COLORS.error}>!</Hexagon>} name="Sin respuesta">un agente que no escribe ni usa herramientas, o un comando que no usa la CPU, durante los minutos que elijas</Row>
            <Row name="No cuenta como bloqueo">esperar tu permiso, cargar el modelo local o que la GPU siga trabajando</Row>
            <Row name="Intento 1 de 3">cuántas veces se relanzó; si termina bien, la cuenta vuelve a cero</Row>
            <Row name="Cerrado tras 3 intentos">no se lanza más y Claude te explica qué pasó</Row>
            <Row name="Relanzar automáticamente">se enciende o se apaga en el panel Bloqueos; lo delicado siempre espera tu decisión</Row>
            <Row name="Relanzar una tarea">en la tabla de tareas: relanza al agente que la tiene o, si nadie la tiene, pide a Claude que la retome</Row>
          </Section>
          <Section title="Grupos de agentes">
            {Object.values(AGENT_ROLES).map(r => <Row key={r.label} mark={<Hexagon color={r.color} />} name={r.label} />)}
          </Section>
          <Section title="Puntos que viajan por las líneas">
            <Row mark={<Dot color={COLORS.dispatch} />} name="Encargo">el orquestador pasa una tarea</Row>
            <Row mark={<Dot color={COLORS.return} />} name="Entrega">el agente devuelve su resultado</Row>
          </Section>
          <Section title="Ratón">
            <Row name="Clic en un agente">lo enfoca con sus herramientas alrededor</Row>
            <Row name="Clic en una herramienta">muestra su detalle</Row>
            <Row name="Relanzar">sale abajo al hacer clic en un agente o en un Bash en curso: lo cierra y pide a su sesión de Claude que lo lance de nuevo, hasta 3 veces</Row>
            <Row name="Arrastrar">mueve el agente o la vista</Row>
            <Row name="Rueda o pellizco">zoom</Row>
          </Section>
          <Section title="Teclas">
            {SHORTCUTS.map(([key, text]) => (
              <Row key={key} name={key}>{text}</Row>
            ))}
          </Section>
        </div>
      </div>
    </SlidingPanel>
  )
}
