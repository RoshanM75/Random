import test from 'node:test'
import assert from 'node:assert/strict'
import golden from './golden.json' with { type: 'json' }
import { solve, baseline, bounds, keys, advance } from '../src/model/plant.ts'
import { infer } from '../src/model/ml.ts'

const near = (x: number, y: number) => assert(Math.abs(x - y) < 1e-6, x + ' vs ' + y)
test('browser and Python products, stage splits and duties agree', () => {
  for (const ref of golden)
    for (const engine of ['physics', 'pytorch', 'tensorflow'] as const) {
      const s = ref.settings
      const r = engine === 'physics' ? solve(s) : infer(s, engine)
      const expected = ref[engine]
      r.fractions.forEach((v, i) => near(v, expected.fractions[i]))
      r.products_th.forEach((v, i) => near(v, expected.products_th[i]))
      for (const k of Object.keys(r.duties_kw) as (keyof typeof r.duties_kw)[])
        near(r.duties_kw[k], expected.duties_kw[k])
      near(r.recovery, expected.recovery)
    }
})
test('all engines conserve through all corners of the operating envelope', () => {
  for (let i = 0; i < 64; i++) {
    const s = { ...baseline }
    keys.forEach((k, j) => (s[k] = bounds[k][(i >> j) & 1]))
    for (const r of [solve(s), infer(s, 'pytorch'), infer(s, 'tensorflow')]) {
      near(r.mass_error_kgh, 0)
      near(r.energy_error_kw, 0)
      near(
        r.products_th.reduce((a, b) => a + b),
        s.feed_th,
      )
      for (const v of r.streams) {
        near(
          v.mole_fractions.reduce((a, b) => a + b),
          1,
        )
        assert(v.mole_fractions.every((x) => x >= 0 && x <= 1))
        assert(v.mass_flow_kgh >= 0 && v.vapor_fraction >= 0 && v.vapor_fraction <= 1 && v.pressure_bar > 0)
      }
    }
  }
})
test('rejects invalid inputs and respects causal lag', () => {
  assert.throws(() => solve({ ...baseline, pressure_bar: NaN }))
  assert.throws(() => solve({ ...baseline, feed_th: -1 }))
  assert.throws(() => solve(baseline, [0, -0.01, 1, 1]))
  const target = { ...baseline, feed_th: 400 }
  near(advance(baseline, target, 0).feed_th, baseline.feed_th)
  near(advance(baseline, target, 5).feed_th, 400 - (400 - baseline.feed_th) / Math.E)
})
