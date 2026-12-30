import weights from './weights.json' with { type: 'json' }
import { solve, type Settings } from './plant.ts'
export type Engine = keyof typeof weights
export const engines = { pytorch: 'PyTorch', tensorflow: 'TensorFlow' }
export function stats(engine: Engine) {
  const { mae, q95, worst, train_count, test_count } = weights[engine]
  return { mae, q95, worst, train_count, test_count }
}
export function infer(s: Settings, engine: Engine) {
  let x = [(s.furnace_c - 355) / 35, (s.pressure_bar - 1.6) / 0.5, (s.reflux - 2.25) / 1.75]
  const layers = weights[engine].layers as [number[][], number[]][]
  layers.forEach(([w, b], i) => {
    x = w.map((row, j) => row.reduce((v, t, k) => v + t * x[k], b[j]))
    if (i < layers.length - 1) x = x.map(Math.tanh)
  })
  return solve(
    s,
    [0.92, 0.89, 0.73, 0.5].map((c, i) => Math.min(1, Math.max(0, c + 0.2 * x[i]))),
  )
}
