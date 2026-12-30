import { useEffect, useState } from 'react'
import { advance, baseline, bounds, keys, solve, type Result, type Key, type Settings } from './model/plant'
import { infer, type Engine } from './model/ml'

export const presets: Record<string, Settings> = {
  'Balanced operation': baseline,
  'High throughput': { ...baseline, feed_th: 360, furnace_c: 364, reflux: 2.4 },
  'High recovery': { ...baseline, feed_th: 225, pressure_bar: 1.28, furnace_c: 372, reflux: 1.7 },
  'Low heat duty': { ...baseline, feed_th: 190, furnace_c: 332, pressure_bar: 1.7, inlet_c: 70, reflux: 1.2 },
}
export const fieldNames: Record<Key, string> = {
  feed_th: 'Feed rate',
  furnace_c: 'Feed temperature',
  pressure_bar: 'Column pressure',
  reflux: 'Reflux ratio',
  inlet_c: 'Inlet temperature',
  condenser_c: 'Outlet temperature',
}
export const unit = (k: Key, us: boolean) =>
  k === 'feed_th'
    ? us
      ? 'klb/h'
      : 't/h'
    : k === 'reflux'
      ? ''
      : k === 'pressure_bar'
        ? us
          ? 'psia'
          : 'bar'
        : us
          ? '°F'
          : '°C'
export const convert = (k: Key, n: number, us: boolean) =>
  !us || k === 'reflux'
    ? n
    : k === 'feed_th'
      ? n * 2.20462262
      : k === 'pressure_bar'
        ? n * 14.5037738
        : 32 + n * 1.8
export function fromDisplay(k: Key, value: number, us: boolean) {
  const zero = convert(k, 0, us),
    [lo, hi, step] = bounds[k]
  const si = (value - zero) / (convert(k, 1, us) - zero)
  return Number(Math.max(lo, Math.min(hi, lo + Math.round((si - lo) / step) * step)).toFixed(4))
}
export const precision = (k: Key, us: boolean) => (k === 'pressure_bar' ? 2 : k === 'reflux' || us ? 1 : 0)
export const heat = (kw: number, us: boolean) => (us ? kw * 0.00341214163 : kw / 1000)
export const clock = (s: number) =>
  [Math.floor(s / 3600), Math.floor(s / 60) % 60, Math.floor(s) % 60]
    .map((x) => String(x).padStart(2, '0'))
    .join(':')
export type Solver = 'physics' | Engine
export const simulate = (s: Settings, solver: Solver) => (solver === 'physics' ? solve(s) : infer(s, solver))
export function measure(r: Result, t: number) {
  // Reproducible sensor error, only on trend traces. Never fed back into balances.
  const noise = (i: number) =>
    Math.sin(0.41 * t + i) * 0.36 +
    0.35 * Math.sin(0.16 * t + 3 * i) +
    0.11 * Math.sin(0.96 * t + i) +
    0.18 * Math.sin(t * 32.61 + i * 1.6)
  return {
    time_s: t,
    pytorch: 100 * infer(r.settings, 'pytorch').recovery,
    tensorflow: 100 * infer(r.settings, 'tensorflow').recovery,
    feed_th: r.settings.feed_th * (1 + 0.003 * noise(1)),
    recovery: Math.max(0, Math.min(100, 100 * r.recovery + 0.18 * noise(2))),
    heater_mw: r.duties_kw['H-101'] / 1000 + 0.1 * noise(4),
    overhead_c: r.stages_k[3] - 273.15 + 0.23 * noise(5),
  }
}
export type Reading = ReturnType<typeof measure>
function start(initial = baseline) {
  const data = solve(initial)
  const history = Array.from({ length: 90 }, (_, i) => measure(data, i - 89))
  return { elapsed: 0, data, history }
}
export function useRun(initial = baseline, enabled = true) {
  const [target, setTarget] = useState({ ...initial })
  const [paused, setPaused] = useState(false),
    [speed, setSpeed] = useState(1)
  const [solver, setSolver] = useState<Solver>('physics')
  const [run, setRun] = useState(() => start(initial))
  const [epoch, setEpoch] = useState(0)
  const [endpoint, setEndpoint] = useState('')
  const [connection, setConnection] = useState('Local')
  const [socket, setSocket] = useState<WebSocket | null>(null)
  useEffect(() => {
    if (!endpoint) {
      setConnection('Local')
      return
    }
    setConnection('Connecting')
    let active = true
    const ws = new WebSocket(endpoint)
    const fail = () => {
      if (active) {
        setSocket(null)
        setConnection('Offline · local solver')
      }
    }
    ws.onopen = () => {
      if (active) {
        setConnection('Connected')
        setSocket(ws)
      }
    }
    ws.onclose = fail
    ws.onerror = fail
    return () => {
      active = false
      setSocket(null)
      ws.close()
    }
  }, [endpoint, epoch])
  useEffect(() => {
    if (socket?.readyState === WebSocket.OPEN) {
      socket.send(
        JSON.stringify({ initial: run.data.settings, target, speed: paused ? 0 : speed, engine: solver }),
      )
      socket.onmessage = (e) => {
        try {
          const m = JSON.parse(e.data)
          const d: Result = m.data
          if (
            !d?.streams ||
            !(m.dt_s > 0 && m.dt_s <= 5) ||
            d.streams.length !== 12 ||
            !keys.every((k) => d.settings[k] >= bounds[k][0] && d.settings[k] <= bounds[k][1])
          )
            throw Error()
          const reference = simulate(d.settings, solver)
          const equal = (a: number, b: number) => Math.abs(a - b) < 1e-5
          if (
            !equal(d.energy_error_kw, 0) ||
            !equal(d.mass_error_kgh, 0) ||
            !equal(d.recovery, reference.recovery) ||
            !reference.products_th.every((v, i) => equal(v, d.products_th[i])) ||
            !reference.stages_k.every((v, i) => equal(v, d.stages_k[i])) ||
            !reference.fractions.every((v, i) => equal(v, d.fractions[i])) ||
            !Object.entries(reference.duties_kw).every(([k, v]) =>
              equal(v, d.duties_kw[k as keyof Result['duties_kw']]),
            ) ||
            !reference.streams.every((v, i) => {
              const actual = d.streams[i]
              return (
                actual.tag === v.tag &&
                v.mole_fractions.every((n, j) => equal(n, actual.mole_fractions[j])) &&
                Object.entries(v).every(
                  ([k, x]) => typeof x !== 'number' || equal(x, actual[k as keyof typeof actual] as number),
                )
              )
            })
          )
            throw Error()
          setRun((old) => {
            const elapsed = old.elapsed + m.dt_s
            return { elapsed, data: m.data, history: [...old.history.slice(-239), measure(m.data, elapsed)] }
          })
        } catch {
          socket.close()
        }
      }
      return () => {
        socket.onmessage = null
      }
    }
    if (paused || !enabled) return
    const id = window.setInterval(() => {
      setRun((old) => {
        const dt = 0.5 * speed,
          elapsed = old.elapsed + dt
        const data = simulate(advance(old.data.settings, target, dt), solver)
        return { elapsed, data, history: [...old.history.slice(-239), measure(data, elapsed)] }
      })
    }, 500)
    return () => window.clearInterval(id)
  }, [speed, paused, target, solver, socket, epoch])
  function reset() {
    setEpoch((e) => e + 1)
    setRun(start())
    setSolver('physics')
    setTarget({ ...baseline })
    setSpeed(1)
  }
  function choose(engine: Solver) {
    setSolver(engine)
    setRun((old) => ({ ...old, data: simulate(old.data.settings, engine) }))
  }
  return {
    ...run,
    target,
    setTarget,
    paused,
    setPaused,
    speed,
    setSpeed,
    reset,
    solver,
    choose,
    endpoint,
    setEndpoint,
    connection,
  }
}
export type Run = ReturnType<typeof useRun>
export function saveFile(name: string, content: string) {
  const url = URL.createObjectURL(
    new Blob([content], {
      type: name.endsWith('.csv') ? 'text/csv' : name.endsWith('.svg') ? 'image/svg+xml' : 'application/json',
    }),
  )
  const a = document.createElement('a')
  a.download = name
  a.href = url
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
// Preserve plain text in spreadsheets, including edited service descriptions.
export function csvCell(v: unknown) {
  if (typeof v !== 'string') return String(v)
  const text = /^\s*[=+@-]/.test(v) ? "'" + v : v
  return /[,"\r\n]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text
}
export function exportData(r: Run, mode: string) {
  if (mode === 'Snapshot')
    return saveFile(
      'flux-snapshot.json',
      JSON.stringify(
        { simulation_time_s: r.elapsed, engine: r.solver, target: r.target, ...r.data },
        null,
        2,
      ),
    )
  const rows =
    mode === 'Streams'
      ? r.data.streams.map(({ mole_fractions, ...s }) => ({
          ...s,
          ...Object.fromEntries(mole_fractions.map((v, i) => ['x_' + (i + 1), v])),
        }))
      : r.history
  saveFile(
    'flux-' + mode.toLowerCase() + '.csv',
    [Object.keys(rows[0]).join(','), ...rows.map((row) => Object.values(row).map(csvCell).join(','))].join(
      '\n',
    ),
  )
}
