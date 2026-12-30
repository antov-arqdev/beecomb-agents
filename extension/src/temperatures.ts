// Part of Beecomb Agents (Apache-2.0); see NOTICE.
/**
 * Temperatures of an Apple Silicon Mac, read as any user from the sensors that
 * macOS exposes. The system's own `osascript` does the reading, so there is
 * nothing to install and no password to ask for. Apple does not document these
 * sensors: a Mac that lacks some of them just shows fewer.
 */
import type { Temperatures } from './protocol'

/** Prints {"state":0,"sensors":[["PMU tdie1",56.9],…]}. 0xff00/5 selects the
 *  temperature sensors and 15 is the temperature event. */
export const SENSOR_SCRIPT = `
ObjC.import('Foundation'); ObjC.import('IOKit')
ObjC.bindFunction('IOHIDEventSystemClientCreate', ['id', ['void *']])
ObjC.bindFunction('IOHIDEventSystemClientSetMatching', ['void', ['id', 'id']])
ObjC.bindFunction('IOHIDEventSystemClientCopyServices', ['id', ['id']])
ObjC.bindFunction('IOHIDServiceClientCopyProperty', ['id', ['id', 'id']])
ObjC.bindFunction('IOHIDServiceClientCopyEvent', ['id', ['id', 'long', 'int', 'long']])
ObjC.bindFunction('IOHIDEventGetFloatValue', ['double', ['id', 'int']])
const client = $.IOHIDEventSystemClientCreate(null)
$.IOHIDEventSystemClientSetMatching(client, $({ PrimaryUsagePage: 0xff00, PrimaryUsage: 5 }))
const services = $.IOHIDEventSystemClientCopyServices(client)
const sensors = []
for (let i = 0; i < services.count; i++) {
  const service = services.objectAtIndex(i)
  const event = $.IOHIDServiceClientCopyEvent(service, 15, 0, 0)
  if (event.isNil()) continue
  sensors.push([ObjC.unwrap($.IOHIDServiceClientCopyProperty(service, $('Product'))), $.IOHIDEventGetFloatValue(event, 15 << 16)])
}
JSON.stringify({ state: Number($.NSProcessInfo.processInfo.thermalState), sensors })`

const STATES = ['normal', 'fair', 'serious', 'critical'] as const

const SENSORS = {
  chip: /tdie|MTR Temp|SOC/i,
  ssd: /NAND/i,
  battery: /battery/i,
} as const

/** The hottest sensor of each part: it is the one that makes the Mac slow down. */
export function parseTemperatures(output: string): Temperatures | undefined {
  let read: { state?: unknown; sensors?: unknown }
  try { read = JSON.parse(output) } catch { return undefined }
  const sensors = Array.isArray(read.sensors) ? read.sensors as Array<[unknown, unknown]> : []
  const hottest = (name: RegExp) => {
    // Sensors that are off report absurd values
    const values = sensors.flatMap(([n, v]) => (typeof n === 'string' && name.test(n) && typeof v === 'number' && v > 0 && v < 150 ? [v] : []))
    return values.length > 0 ? Math.max(...values) : undefined
  }
  const temperatures: Temperatures = { state: STATES[Number(read.state)] }
  for (const part of ['chip', 'ssd', 'battery'] as const) {
    const value = hottest(SENSORS[part])
    if (value !== undefined) temperatures[part] = value
  }
  return temperatures.chip ?? temperatures.ssd ?? temperatures.battery ? temperatures : undefined
}
