/** Steady, acyclic browser solver. All calculations use the same five synthetic cuts as the live case. */
import {
  balance,
  cuts,
  dot,
  fraction,
  hv,
  mw,
  R,
  stream,
  sum,
  tb,
  type Result,
  type Stream,
} from '../model/plant.ts'
import { definition, type Unit, output } from './catalog.ts'

export type Step = [string, string, string]
export type Stage = { temp: number; beta: number; k: number[]; vapor: Stream; liquid: Stream }
export type Evaluation = {
  inputs: Stream[]
  outputs: Stream[]
  steps: Step[]
  stages: Stage[]
  duty: number
  internal: number
  massError: number
  energyError: number
  error?: string
}
export type Results = Record<string, Evaluation>
const fmt = (n: number, places = 3) => n.toLocaleString('en-US', { maximumFractionDigits: places })
const energy = (streams: Stream[]) => sum(streams.map((v) => v.power_kw))
const mass = (streams: Stream[]) => sum(streams.map((v) => v.mass_flow_kgh))
const moles = (s: Stream) => s.mole_fractions.map((x) => x * s.molar_flow_kmolh)
const componentFeed = (ins: Stream[]) =>
  mw.map((_, i) => sum(ins.map((s) => s.molar_flow_kmolh * s.mole_fractions[i])))
const celsius = (s: Stream) => s.temp_k - 273.15
function requireValue(ok: boolean, msg: string) {
  if (!ok) throw Error(msg)
}
export function phaseSplit(n: number[], temp: number, p: number, prior?: number): Stage {
  const t = temp + 273.15
  const k = tb.map((b, i) => Math.exp((hv[i] / R) * (1 / b - 1 / t)) / p)
  const beta = prior ?? (sum(n) > 0 ? fraction(n, k) : 0)
  const v = n.map((a, i) => a * ((beta * k[i]) / (1 - beta + beta * k[i])))
  const z = sum(n) > 0 ? n.map((x) => x / sum(n)) : [1, 0, 0, 0, 0]
  const liquid = stream(
      'L',
      t,
      p,
      n.map((x, i) => x - v[i]),
      0,
      z,
    ),
    vapor = stream('V', t, p, v, 1, z)
  return { temp, k, beta, liquid, vapor }
}
// Keep the phase-specific latent heat and mixing entropy in a combined stream.
function combined(n: number[], temp: number, p: number) {
  const { liquid: l, vapor: v, beta } = phaseSplit(n, temp, p)
  const s = stream('mix', temp + 273.15, p, n, beta)
  const power_kw = energy([l, v])
  return {
    ...s,
    power_kw,
    enthalpy_kjkmol: (power_kw * 3600) / s.molar_flow_kmolh,
    entropy_kjkmolk: l.entropy_kjkmolk * (1 - beta) + v.entropy_kjkmolk * beta,
  }
}
function adiabatic(ins: Stream[], p: number) {
  const n = componentFeed(ins),
    target = energy(ins)
  let lo = -110,
    hi = 1500
  for (let i = 0; i < 62; i++) {
    const mid = (lo + hi) / 2
    if (combined(n, mid, p).power_kw < target) lo = mid
    else hi = mid
  }
  let out = combined(n, hi, p)
  // A pure fluid changes vapor fraction at constant saturation temperature.
  const active = n.filter((x) => x > 0)
  if (active.length === 1 && Math.abs(out.power_kw - target) > 1e-6) {
    const zero = stream('', hi + 273.15, p, n, 0)
    const beta = ((target - zero.power_kw) * 3600) / dot(hv, n)
    out = stream('', hi + 273.15, p, n, beta)
  }
  requireValue(Math.abs(out.power_kw - target) < 1e-5, 'Cannot close the enthalpy balance at this pressure.')
  return out
}
export function close(
  inputs: Stream[],
  outputs: Stream[],
  steps: Step[],
  stages: Stage[] = [],
  internal = 0,
  work?: number,
): Evaluation {
  const delta = energy(outputs) - energy(inputs),
    duty = work ?? delta - internal
  const massError = mass(inputs) - mass(outputs)
  const energyError = energy(inputs) + internal + duty - energy(outputs)
  requireValue(Math.abs(massError) < 1e-5 && Math.abs(energyError) < 1e-5, 'Mass or energy did not close.')
  steps.push(
    [
      'Mass closure',
      'Σṁ in − Σṁ out',
      fmt(mass(inputs)) + ' − ' + fmt(mass(outputs)) + ' = ' + fmt(massError, 6) + ' kg/h',
    ],
    [
      'External heat or work',
      'ΣḢ out − ΣḢ in − Q̇ reaction',
      fmt(energy(outputs)) +
        ' − (' +
        fmt(energy(inputs)) +
        ') − (' +
        fmt(internal) +
        ') = ' +
        fmt(duty) +
        ' kW',
    ],
  )
  return { inputs, outputs, steps, stages, duty, internal, massError, energyError }
}
function thermalSteps(a: Stream, b: Stream): Step[] {
  const sensible = (2.12 * a.mass_flow_kgh * (b.temp_k - a.temp_k)) / 3600
  return [
    [
      'Sensible duty',
      'ṁ Cp (Tout − Tin) / 3,600',
      fmt(a.mass_flow_kgh) + ' × 2.12 × ' + fmt(b.temp_k - a.temp_k) + ' / 3,600 = ' + fmt(sensible) + ' kW',
    ],
    [
      'Phase change',
      'ΔḢ − Q̇ sensible',
      fmt(b.power_kw - a.power_kw) +
        ' − (' +
        fmt(sensible) +
        ') = ' +
        fmt(b.power_kw - a.power_kw - sensible) +
        ' kW',
    ],
  ]
}
function pumpSteps(a: Stream, b: Stream, rho: number, eta: number): Step[] {
  return [
    [
      'Volumetric flow',
      'V̇ = ṁ / ρ',
      fmt(a.mass_flow_kgh) + ' / ' + rho + ' = ' + fmt(a.mass_flow_kgh / rho) + ' m³/h',
    ],
    [
      'Shaft power',
      'Ẇ = 100 V̇ ΔP / (3,600 η)',
      fmt(a.mass_flow_kgh / rho) +
        ' × 100 × ' +
        fmt(b.pressure_bar - a.pressure_bar) +
        ' / (3,600 × ' +
        eta +
        ') = ' +
        fmt(b.power_kw - a.power_kw) +
        ' kW',
    ],
  ]
}
function distill(n: number[], temps: number[], p: number, splits?: number[]) {
  return temps.map((t, i) => {
    const stage = phaseSplit(n, t, p, splits?.[i])
    n = moles(stage.vapor)
    return stage
  })
}
const flashSteps: Step[] = [
  ['Vapor equilibrium', 'Ki = exp[(ΔHvap,i / R)(1/Tb,i − 1/T)] / P', 'Reference pressure 1 bar · T in K'],
  [
    'Molar vapor split β',
    'Σ zi (Ki − 1) / [1 + β (Ki − 1)] = 0',
    'Use the phase limits for single-phase feeds. The stage table shows the actual splits.',
  ],
]
export function operate(u: Unit, ins: Stream[]): Evaluation {
  const { kind, params: f } = u,
    d = definition(kind)
  const s = ins[0]
  const steps: Step[] = []
  const finish = (outs: Stream[], stages: Stage[] = [], q = 0, w?: number) => {
    requireValue(outs.length === u.lines.length, 'Check the outlet count.')
    if (!d.rx) balance(ins, outs)
    return close(
      ins,
      outs.map((v, i) => ({ ...v, tag: u.lines[i].tag })),
      steps,
      stages,
      q,
      w,
    )
  }
  if (kind === 'tank') {
    requireValue(
      u.assay.length === 5 && u.assay.every((x) => x >= 0) && Math.abs(sum(u.assay) - 100) < 1e-6,
      'Assay must total 100%.',
    )
    const n = u.assay.map((x, i) => (10 * f.rate! * x) / mw[i])
    const feed = combined(n, f.temperature!, f.pressure!)
    const boundary = { ...feed, tag: 'Boundary' }
    steps.push(
      ['Molar feed', 'Σ (ṁ wi / MWi)', fmt(feed.mass_flow_kgh) + ' kg/h → ' + fmt(sum(n)) + ' kmol/h'],
      [
        'Feed state',
        'Ḣ = ṅ h / 3,600',
        fmt(sum(n)) + ' × ' + fmt(feed.enthalpy_kjkmol) + ' / 3,600 = ' + fmt(feed.power_kw) + ' kW',
      ],
    )
    return close(
      [boundary],
      [{ ...feed, tag: u.lines[0].tag }],
      steps,
      [phaseSplit(n, f.temperature!, f.pressure!)],
      0,
      0,
    )
  }
  requireValue(
    ins.length === d.ins.length && ins.every((v) => v.mass_flow_kgh > 1e-9),
    'Connect a nonzero feed to each inlet.',
  )
  const p = Math.min(...ins.map((x) => x.pressure_bar)),
    n = componentFeed(ins)
  if (kind === 'drum') {
    steps.push([
      'Steady holdup',
      'dM / dt = 0',
      fmt(s.mass_flow_kgh) + ' kg/h exits at ' + fmt(celsius(s)) + ' °C',
    ])
    return finish([s], [], 0, 0)
  }
  if (kind === 'splitter') {
    const a = f.ratio! / 100
    steps.push(
      [
        'Branch A',
        'ṁA = f ṁ',
        fmt(a) + ' × ' + fmt(s.mass_flow_kgh) + ' = ' + fmt(a * s.mass_flow_kgh) + ' kg/h',
      ],
      ['Branch B', 'ṁB = (1 − f) ṁ', fmt((1 - a) * s.mass_flow_kgh) + ' kg/h'],
    )
    return finish(
      [a, 1 - a].map((x) => ({
        ...s,
        molar_flow_kmolh: x * s.molar_flow_kmolh,
        mass_flow_kgh: x * s.mass_flow_kgh,
        power_kw: x * s.power_kw,
      })),
      [],
      0,
      0,
    )
  }
  if (kind === 'mixer' || kind === 'valve') {
    const pressure = f.discharge ?? p
    requireValue(kind === 'mixer' || pressure < p, 'Set the valve outlet below ' + fmt(p) + ' bar(a).')
    const b = adiabatic(ins, pressure)
    steps.push(
      ['Adiabatic balance', 'Ḣ out = Σ Ḣ in', fmt(energy(ins)) + ' kW at ' + fmt(pressure) + ' bar(a)'],
      [
        'Pressure–enthalpy flash',
        'Solve Ḣ(T, P) = Ḣ in',
        fmt(celsius(b)) + ' °C · ' + fmt(b.vapor_fraction * 100) + '% vapor',
      ],
    )
    return finish([b], [], 0, 0)
  }
  if (kind === 'shell_tube') {
    const [a, b] = ins
    requireValue(
      a.temp_k >= b.temp_k && ins.every((v) => [0, 1].includes(v.vapor_fraction)),
      'Connect single-phase feeds, hot side first.',
    )
    const [ca, cb] = ins.map((v) => (v.mass_flow_kgh * 2.12) / 3600)
    const max = Math.min(ca, cb) * (a.temp_k - b.temp_k),
      q = (max * f.effectiveness!) / 100
    steps.push(
      [
        'Maximum exchange',
        'Q̇max = min(Ch, Cc) (Th − Tc)',
        fmt(Math.min(ca, cb)) + ' × ' + fmt(a.temp_k - b.temp_k) + ' = ' + fmt(max) + ' kW',
      ],
      ['Transferred heat', 'Q̇ = ε Q̇max', f.effectiveness! + '% × ' + fmt(max) + ' = ' + fmt(q) + ' kW'],
      [
        'Outlet temperatures',
        'Th − Q̇ / Ch · Tc + Q̇ / Cc',
        fmt(celsius(a) - q / ca) + ' °C · ' + fmt(celsius(b) + q / cb) + ' °C',
      ],
    )
    return finish(
      ins.map((v, i) =>
        stream('', v.temp_k + (i ? q / cb : -q / ca), v.pressure_bar, moles(v), v.vapor_fraction),
      ),
      [],
      0,
      0,
    )
  }
  if (f.density !== undefined) {
    requireValue(
      s.vapor_fraction === 0 && f.discharge! > p,
      'Supply liquid and set discharge above ' + fmt(p) + ' bar(a).',
    )
    const w = ((f.discharge! - p) * 100 * s.mass_flow_kgh) / ((f.density * 3600 * f.efficiency!) / 100)
    const b = stream('', s.temp_k + (w * 3600) / (2.12 * s.mass_flow_kgh), f.discharge!, n, 0)
    steps.push(...pumpSteps(s, b, f.density, f.efficiency! / 100))
    return finish([b], [], 0, w)
  }
  if (kind === 'compressor' || kind === 'expander') {
    const compression = kind === 'compressor'
    requireValue(
      s.vapor_fraction === 1 && (compression ? f.discharge! > p : f.discharge! < p),
      'Use vapor with discharge ' + (compression ? 'above ' : 'below ') + fmt(p) + ' bar(a).',
    )
    const cp = dot(s.mole_fractions, mw) * 2.12
    const ts = s.temp_k * (f.discharge! / p) ** (R / cp),
      eta = f.efficiency! / 100
    const t = s.temp_k + (ts - s.temp_k) * (compression ? 1 / eta : eta)
    steps.push(
      [
        'Isentropic outlet',
        'Ts = Tin (Pout / Pin)^(R / Cp)',
        fmt(s.temp_k) + ' × ' + fmt(f.discharge! / p) + '^' + fmt(R / cp, 5) + ' = ' + fmt(ts) + ' K',
      ],
      [
        'Actual outlet',
        compression ? 'Tin + (Ts − Tin) / η' : 'Tin + η (Ts − Tin)',
        fmt(t) + ' K at ' + f.efficiency + '% efficiency',
      ],
    )
    return finish(
      [stream('', t, f.discharge!, n, 1)],
      [],
      0,
      (s.molar_flow_kmolh * cp * (t - s.temp_k)) / 3600,
    )
  }
  if (d.rx) {
    const [a, b] = d.rx,
      k = f.rateConstant! * Math.exp(1600 * (1 / 580 - 1 / (f.outlet! + 273.15)))
    const da = k * f.tau!,
      mixed = kind === 'cstr' || kind === 'regenerator'
    const x = mixed ? da / (1 + da) : 1 - Math.exp(-da)
    const converted = n[a] * mw[a] * x
    n[a] *= 1 - x
    n[b] += converted / mw[b]
    const q = (converted * f.heat!) / 3600
    steps.push(
      ['Rate at temperature', 'k = kref exp[1,600 (1/580 − 1/T)]', fmt(k, 6) + ' s⁻¹ · kτ = ' + fmt(da, 5)],
      [
        cuts[a] + ' → ' + cuts[b],
        mixed ? 'X = kτ / (1 + kτ)' : 'X = 1 − exp(−kτ)',
        fmt(x * 100) + '% · ' + fmt(converted) + ' kg/h',
      ],
      [
        'Internal reaction heat',
        'Q̇rxn = ṁconverted q / 3,600',
        fmt(converted) + ' × ' + f.heat + ' / 3,600 = ' + fmt(q) + ' kW',
      ],
    )
    return finish([combined(n, f.outlet!, p)], [phaseSplit(n, f.outlet!, p)], q)
  }
  if (f.bottoms !== undefined) {
    const temps = [f.bottoms, f.lower!, f.upper!, f.heads!]
    requireValue(
      temps.every((t, i) => !i || temps[i - 1] > t),
      'Use strictly descending temperatures from the bottom to the top.',
    )
    requireValue(
      f.pressure! <= p && (kind !== 'vdu' || f.pressure! < 1),
      'Do not exceed inlet pressure. Vacuum stages require less than 1 bar(a).',
    )
    const stages = distill(n, temps, f.pressure!)
    steps.push(...flashSteps)
    return finish([stages[3].vapor, ...stages.map((a) => a.liquid).reverse()], stages)
  }
  if (d.outs.length === 2) {
    if (d.ins.length === 2)
      requireValue(
        s.vapor_fraction === 1 && ins[1].vapor_fraction === 0,
        'Supply vapor first and liquid second.',
      )
    const st = phaseSplit(n, f.outlet!, p)
    steps.push(...flashSteps, [
      'Vapor production',
      'ṅv = β ṅin',
      fmt(st.beta, 5) + ' × ' + fmt(sum(n)) + ' = ' + fmt(st.vapor.molar_flow_kmolh) + ' kmol/h',
    ])
    return finish([st.vapor, st.liquid], [st])
  }
  const b = combined(n, f.outlet!, p)
  const heat = kind === 'reboiler' || kind === 'furnace'
  requireValue(
    heat ? b.power_kw >= s.power_kw - 1e-5 : b.power_kw <= s.power_kw + 1e-5,
    heat ? 'Raise the outlet temperature above the inlet.' : 'Set the outlet temperature below the inlet.',
  )
  steps.push(...thermalSteps(s, b))
  return finish([b], [phaseSplit(n, f.outlet!, p)])
}

export function runNetwork(units: Unit[]): Results {
  const results: Results = Object.create(null),
    byId = new Map(units.map((u) => [u.id, u]))
  const pending = new Set<string>()
  function visit(u: Unit): Evaluation {
    if (results[u.id]) return results[u.id]
    if (pending.has(u.id)) throw Error('Recycle detected. Disconnect a return line.')
    pending.add(u.id)
    const inputs: Stream[] = []
    try {
      u.inputs.forEach((port, i) => {
        if (!port)
          throw Error('Connect ' + definition(u.kind).ins[i].toLowerCase() + ' to calculate this unit.')
        const [id, index] = port.split('/'),
          source = byId.get(id)
        if (!source) throw Error('Missing upstream unit.')
        const s = visit(source).outputs[Number(index)]
        if (!s) throw Error('Resolve ' + source.tag + ' first.')
        inputs.push(s)
      })
      return (results[u.id] = operate(u, inputs))
    } catch (e) {
      return (results[u.id] = {
        inputs,
        steps: [],
        outputs: [],
        stages: [],
        duty: 0,
        internal: 0,
        massError: 0,
        energyError: 0,
        error: (e as Error).message,
      })
    } finally {
      pending.delete(u.id)
    }
  }
  units.forEach(visit)
  return results
}

/** Calculation records for the original integrated case, including the return from V-101. */
export function liveResults(r: Result, neural: boolean): Results {
  const [feed, pump, l, v, top, k, d, g, residue, overhead, cond, reflux] = r.streams
  const hot = {
    ...stream(l.tag.slice(0, -1), v.temp_k, v.pressure_bar, moles(feed), r.fractions[0]),
    power_kw: l.power_kw + v.power_kw,
    enthalpy_kjkmol: ((l.power_kw + v.power_kw) * 3600) / feed.molar_flow_kmolh,
    entropy_kjkmolk: l.entropy_kjkmolk * (1 - r.fractions[0]) + v.entropy_kjkmolk * r.fractions[0],
  }
  const stages = distill(
    moles(feed),
    r.stages_k.map((t) => t - 273.15),
    r.settings.pressure_bar,
    neural ? undefined : r.fractions,
  )
  // A projected neural split may differ from the inferred beta. Use measured phase allocations for reporting.
  if (neural) {
    let rest = moles(feed)
    ;[residue, g, d, k].forEach((liquid, i) => {
      const initial = sum(rest)
      rest = rest.map((n, j) => Math.max(0, n - moles(liquid)[j]))
      stages[i].liquid = liquid
      stages[i].vapor = stream('V', liquid.temp_k, liquid.pressure_bar, rest, 1, top.mole_fractions)
      stages[i].beta = initial ? sum(rest) / initial : 0
    })
  }
  const steps: Step[] = neural
    ? [
        [
          'Neural phase allocation',
          'vi = ni β Ki / (1 − β + β Ki)',
          'Inferred splits are projected onto component balances.',
        ],
      ]
    : [...flashSteps]
  steps.push([
    'Distillate recovery',
    '1 − ṁresidue / ṁfeed',
    '1 − ' +
      fmt(residue.mass_flow_kgh) +
      ' / ' +
      fmt(feed.mass_flow_kgh) +
      ' = ' +
      fmt(r.recovery * 100) +
      '%',
  ])
  return {
    'TK-101': close(
      [{ ...feed, tag: 'Boundary' }],
      [feed],
      [
        [
          'Feed conversion',
          'ṁ = F × 1,000',
          fmt(r.settings.feed_th) + ' × 1,000 = ' + fmt(feed.mass_flow_kgh) + ' kg/h',
        ],
        ['Total moles', 'Σ ṁ wi / MWi', fmt(feed.molar_flow_kmolh) + ' kmol/h'],
      ],
    ),
    'P-101': close([feed], [pump], pumpSteps(feed, pump, 830, 0.78), [], 0, r.duties_kw['P-101']),
    'H-101': close([pump], [hot], thermalSteps(pump, hot), [stages[0]], 0, r.duties_kw['H-101']),
    'C-101': close([hot, reflux], [overhead, k, d, g, residue], steps, stages, 0, r.duties_kw['C-101']),
    'E-101': close([overhead], [cond], thermalSteps(overhead, cond), [], 0, r.duties_kw['E-101']),
    'V-101': close(
      [cond],
      [top, reflux],
      [
        [
          'Net naphtha',
          'D = Fcond / (1 + R)',
          fmt(cond.mass_flow_kgh) +
            ' / (1 + ' +
            fmt(r.settings.reflux) +
            ') = ' +
            fmt(top.mass_flow_kgh) +
            ' kg/h',
        ],
        [
          'Liquid return',
          'L = R D',
          fmt(r.settings.reflux) +
            ' × ' +
            fmt(top.mass_flow_kgh) +
            ' = ' +
            fmt(reflux.mass_flow_kgh) +
            ' kg/h',
        ],
      ],
      [],
      0,
      0,
    ),
  }
}
export function terminalMass(units: Unit[], results: Results) {
  const used = new Set(units.flatMap((u) => u.inputs))
  return sum(
    units.flatMap((u) => results[u.id].outputs.map((v, i) => (used.has(output(u, i)) ? 0 : v.mass_flow_kgh))),
  )
}
