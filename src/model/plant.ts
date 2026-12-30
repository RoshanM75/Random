/** SI core. The Python reference and browser implementation share golden tests. */
export const bounds = {
  feed_th: [100, 400, 1],
  furnace_c: [320, 390, 1],
  pressure_bar: [1.1, 2.1, 0.01],
  reflux: [0.5, 4, 0.1],
  inlet_c: [25, 80, 1],
  condenser_c: [25, 70, 1],
}
export type Key = keyof typeof bounds
export type Settings = Record<Key, number>
export const baseline: Settings = {
  feed_th: 280,
  furnace_c: 350,
  pressure_bar: 1.5,
  reflux: 1.6,
  inlet_c: 45,
  condenser_c: 40,
}
export const keys = Object.keys(bounds) as Key[]
const tau = [5, 12, 6, 10, 8, 6]
export function advance(state: Settings, target: Settings, dt: number) {
  if (!(dt >= 0 && dt <= 3600)) throw Error('Invalid time interval')
  const next = { ...state }
  keys.forEach((k, i) => (next[k] = target[k] + (state[k] - target[k]) * Math.exp(-dt / tau[i])))
  return next
}
export const cuts = ['Naphtha', 'Kerosene', 'Diesel', 'Gas oil', 'Residue']
export const mw = [99, 155, 210, 292, 452]
export const tb = [373.15, 463.15, 533.15, 610.15, 765.15]
export const hv = tb.map((t) => 94 * t)
const assay = [0.22, 0.14, 0.22, 0.16, 0.26]
export const R = 8.314462618
export const sum = (a: number[]) => a.reduce((s, x) => s + x, 0)
export const dot = (a: number[], b: number[]) => sum(a.map((v, i) => v * b[i]))
export function stream(
  tag: string,
  temp_k: number,
  pressure_bar: number,
  n: number[],
  vapor_fraction: number,
  fallback: number[] = [],
) {
  const molar_flow_kmolh = sum(n)
  const z = molar_flow_kmolh ? n.map((x) => x / molar_flow_kmolh) : fallback
  if (!(
    temp_k > 0 &&
    pressure_bar > 0 &&
    molar_flow_kmolh >= 0 &&
    Math.abs(sum(z) - 1) < 1e-9 &&
    z.every((x) => x >= 0 && x <= 1) &&
    vapor_fraction >= 0 &&
    vapor_fraction <= 1
  ))
    throw Error('Invalid stream')
  const cp = 2.12 * dot(mw, z)
  const enthalpy_kjkmol = cp * (temp_k - 298.15) + vapor_fraction * dot(hv, z)
  const entropy_kjkmolk =
    cp * Math.log(temp_k / 298.15) -
    R * sum(z.map((x) => (x ? x * Math.log(x) : 0))) +
    vapor_fraction *
      (dot(
        z,
        hv.map((h, i) => h / tb[i]),
      ) -
        R * Math.log(pressure_bar))
  return {
    tag,
    temp_k,
    pressure_bar,
    molar_flow_kmolh,
    mass_flow_kgh: dot(mw, n),
    mole_fractions: z,
    vapor_fraction,
    enthalpy_kjkmol,
    entropy_kjkmolk,
    power_kw: (enthalpy_kjkmol * molar_flow_kmolh) / 3600,
  }
}
export type Stream = ReturnType<typeof stream>
export function fraction(n: number[], K: number[]) {
  const residual = (b: number) => sum(n.map((v, i) => (v * (K[i] - 1)) / (1 - b + b * K[i])))
  if (residual(0) <= 0) return 0
  if (residual(1) >= 0) return 1
  let lo = 0,
    hi = 1
  for (let j = 0; j < 42; j++) {
    const b = (lo + hi) / 2
    if (residual(b) > 0) lo = b
    else hi = b
  }
  return (lo + hi) / 2
}
export function balance(ins: Stream[], outs: Stream[]) {
  for (let i = 0; i < mw.length; i++) {
    const part = (s: Stream) => s.mole_fractions[i] * s.molar_flow_kmolh
    if (!(Math.abs(sum(ins.map(part)) - sum(outs.map(part))) < 1e-7)) throw Error('Component imbalance')
  }
  return sum(outs.map((s) => s.power_kw)) - sum(ins.map((s) => s.power_kw))
}

export function solve(s: Settings, splits?: number[]) {
  keys.forEach((k) => {
    if (!(s[k] >= bounds[k][0] && s[k] <= bounds[k][1])) throw Error('Invalid ' + k)
  })
  if (splits && (splits.length !== 4 || !splits.every((x) => x >= 0 && x <= 1))) throw Error('Invalid split')
  const p = s.pressure_bar,
    d = s.furnace_c - 355,
    r = s.reflux - 2,
    dp = p - 1.5
  const stages_k = [
    s.furnace_c,
    282 + 0.55 * d - 3 * r + 20 * dp,
    214 + 0.35 * d - 5 * r + 21 * dp,
    145 + 0.2 * d - 7 * r + 19 * dp,
  ].map((t) => t + 273.15)
  let n = assay.map((w, i) => (s.feed_th * 1000 * w) / mw[i])
  const feed = stream('S-01', s.inlet_c + 273.15, 1, n, 0)
  const pump = stream('S-02', feed.temp_k + ((p - 1) * 100) / (830 * 0.78 * 2.12), p, n, 0)
  const liquids: Stream[] = [],
    fractions: number[] = [],
    hot: Stream[] = []
  for (const [i, t] of stages_k.entries()) {
    const K = tb.map((v, j) => Math.exp((hv[j] / R) * (1 / v - 1 / t)) / p)
    const b = splits?.[i] ?? fraction(n, K)
    const v = n.map((x, j) => x * ((b * K[j]) / (1 - b + b * K[j])))
    const liquid = stream(
      'S-0' + (8 - i),
      t,
      p,
      n.map((x, j) => x - v[j]),
      0,
      n.map((x) => x / sum(n)),
    )
    fractions.push(sum(n) ? sum(v) / sum(n) : 0)
    liquids.unshift(liquid)
    if (!i) hot.push({ ...liquid, tag: 'S-03L' }, stream('S-03V', t, p, v, 1, feed.mole_fractions))
    n = v
  }
  const tc = s.condenser_c + 273.15,
    z = feed.mole_fractions
  const distillate = stream('S-04', tc, p, n, 0, z)
  const reflux = stream(
    'S-11',
    tc,
    p,
    n.map((x) => x * s.reflux),
    0,
    z,
  )
  const overhead = stream(
    'S-09',
    stages_k[3],
    p,
    n.map((x) => x * (1 + s.reflux)),
    1,
    z,
  )
  const condensed = stream(
    'S-10',
    tc,
    p,
    n.map((x) => x * (1 + s.reflux)),
    0,
    z,
  )
  const products = [distillate, ...liquids],
    products_th = products.map((x) => x.mass_flow_kgh / 1000)
  const duties_kw = {
    'P-101': balance([feed], [pump]),
    'H-101': balance([pump], hot),
    'C-101': balance([...hot, reflux], [...liquids, overhead]),
    'E-101': balance([overhead], [condensed]),
    'V-101': balance([condensed], [distillate, reflux]),
  }
  const mass_error_kgh = feed.mass_flow_kgh - sum(products_th) * 1000
  const energy_error_kw = sum(Object.values(duties_kw)) - balance([feed], products)
  if (!(Math.abs(mass_error_kgh) < 1e-5 && Math.abs(energy_error_kw) < 1e-5)) throw Error('Balance violation')
  return {
    settings: s,
    streams: [feed, pump, ...hot, ...products, overhead, condensed, reflux],
    products_th,
    stages_k,
    fractions,
    duties_kw,
    recovery: 1 - products_th[4] / s.feed_th,
    mass_error_kgh,
    energy_error_kw,
  }
}
export type Result = ReturnType<typeof solve>
