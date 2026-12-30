// Part of Beecomb Agents (Apache-2.0); see NOTICE.
import { t } from '@/lib/i18n'
import { useState } from 'react'
import type { ResourceSample, Temperatures } from '@/lib/bridge-types'
import { COLORS } from '@/lib/colors'
import { historySpan, trendPoints, type MachineReading, type TrendPoint } from '@/lib/machine-history'
import { formatGB } from '@/lib/resources'
import { ProgressBar } from './shared-ui'
import { TrendLine } from './trend-line'

const HIGH = 75
const CRITICAL = 90

const levelColor = (percent: number) => (percent >= CRITICAL ? COLORS.error : percent >= HIGH ? COLORS.tool : COLORS.complete)

/** In °C: from the first it runs hot, from the second it is too hot. */
const PARTS = [
  { key: 'chip', name: 'Chip', hot: 85, critical: 100 },
  { key: 'ssd', name: 'SSD', hot: 60, critical: 70 },
  { key: 'battery', name: 'Batería', hot: 40, critical: 45 },
] as const

const THERMAL_STATES = {
  normal: { text: 'normal', color: COLORS.complete },
  fair: { text: 'algo alta', color: COLORS.tool },
  serious: { text: 'alta', color: COLORS.error },
  critical: { text: 'crítica', color: COLORS.error },
} as const

function TemperatureRows({ temperatures }: { temperatures: Temperatures }) {
  const state = temperatures.state && THERMAL_STATES[temperatures.state]
  return (
    <div className="mt-2 pt-1.5" style={{ borderTop: `1px solid ${COLORS.glassBorder}` }}>
      <div className="flex justify-between mb-1">
        <span style={{ color: COLORS.textDim }}>{t('Temperatura')}</span>
        {state && <span style={{ color: state.color }}>{t(state.text)}</span>}
      </div>
      <div className="flex justify-between">
        {PARTS.map(({ key, name, hot, critical }) => {
          const value = temperatures[key]
          if (value === undefined) return null
          return (
            <div key={key}>
              <div style={{ color: COLORS.textMuted }}>{t(name)}</div>
              <div className="text-[12px] font-semibold" style={{ color: value >= critical ? COLORS.error : value >= hot ? COLORS.tool : COLORS.complete }}>
                {Math.round(value)} °C
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

type Machine = ResourceSample['machine']

const ramPercent = (m: Machine) => (m.memBytes / m.memTotalBytes) * 100
const ramText = (m: Machine) => t('{used} de {total}', { used: formatGB(m.memBytes), total: formatGB(m.memTotalBytes) })

function spanText(history: MachineReading[]): string {
  const minutes = Math.round(historySpan(history) / 60_000)
  return minutes > 1 ? t('últimos {n} min', { n: minutes }) : t('último minuto')
}

function ago(ms: number): string {
  const seconds = Math.round(ms / 1000)
  return seconds < 60 ? t('hace {n} s', { n: seconds }) : t('hace {n} min', { n: Math.round(seconds / 60) })
}

const PADDING_X = 10
const TREND_HEIGHT = 22
/** Padding of the card and room for the value at the end of the line */
const AROUND_TREND = 2 * PADDING_X + 54

function MeterRow({ name, percent, text }: { name: string; percent: number; text: string }) {
  return (
    <div>
      <div className="flex justify-between mb-0.5">
        <span style={{ color: COLORS.textDim }}>{name}</span>
        <span style={{ color: COLORS.textPrimary }}>{text}</span>
      </div>
      <ProgressBar percent={Math.min(100, percent)} color={levelColor(percent)} />
    </div>
  )
}

/** The current value, which never moves, and under it how it got there. */
function TrendRow({ name, history, percentOf, textOf, shortOf = textOf, width, onMoment }: {
  name: string; width: number; history: MachineReading[]; percentOf: (m: Machine) => number | undefined; textOf: (m: Machine) => string
  /** Shorter text for the line */
  shortOf?: (m: Machine) => string
  /** The time being looked at, if any */
  onMoment: (time: number | null) => void
}) {
  const [hoveredTime, setHoveredTime] = useState<number | null>(null)
  const points = trendPoints(history, percentOf, width, TREND_HEIGHT)
  const last = points[points.length - 1]
  if (!last) return null
  const hovered = points.find(p => p.time === hoveredTime) ?? null
  const machineAt = (point: TrendPoint) => history.find(r => r.time === point.time)!.machine
  const current = machineAt(last)
  return (
    <div>
      <MeterRow name={name} percent={last.percent} text={textOf(current)} />
      <TrendLine
        points={points} width={width} height={TREND_HEIGHT} value={shortOf(current)}
        hovered={hovered} hoveredValue={hovered ? shortOf(machineAt(hovered)) : ''}
        onHover={p => { setHoveredTime(p?.time ?? null); onMoment(p?.time ?? null) }}
        label={t('{name}, {span}. Ahora: {value}', { name, span: spanText(history), value: textOf(current) })}
      />
    </div>
  )
}

/** What the whole computer is using, by these agents or anything else. */
export function MachineMeter({ history, width }: { history: MachineReading[]; width: number }) {
  const { machine, time: now } = history[history.length - 1]
  const [moment, setMoment] = useState<number | null>(null)
  const isPast = moment !== null && moment < now
  return (
    <div className="glass-card relative font-mono text-[10px] pointer-events-auto" style={{ width, padding: `8px ${PADDING_X}px` }}>
      <div className="flex justify-between mb-1.5">
        <span className="tracking-wider" style={{ color: COLORS.textPrimary }}>{t('EQUIPO')}</span>
        <span style={{ color: isPast ? COLORS.tool : COLORS.textMuted }}>{isPast ? ago(now - moment) : spanText(history)}</span>
      </div>
      <div className="flex flex-col gap-1.5">
        <MeterRow name="CPU" percent={machine.cpu} text={`${Math.round(machine.cpu)}%`} />
        <TrendRow name="RAM" history={history} percentOf={ramPercent} textOf={ramText} shortOf={m => formatGB(m.memBytes)} width={width - AROUND_TREND} onMoment={setMoment} />
        <TrendRow name="GPU" history={history} percentOf={m => m.gpu} textOf={m => `${m.gpu}%`} width={width - AROUND_TREND} onMoment={setMoment} />
      </div>
      {machine.temperatures && <TemperatureRows temperatures={machine.temperatures} />}
    </div>
  )
}
