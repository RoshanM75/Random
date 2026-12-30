import test from 'node:test'
import { assembly } from '../src/scene/assemblies.ts'
import assert from 'node:assert/strict'
import { solve, baseline, sum } from '../src/model/plant.ts'
import { infer } from '../src/model/ml.ts'
import { kinds, definition, datasets, grades, makeUnit, output, type Kind } from '../src/studio/catalog.ts'
import {
  templates,
  type Template,
  createProject,
  importProject,
  validate,
  labelLive,
  openLoop,
  allows,
  appendUnit,
  removeUnit,
} from '../src/studio/projects.ts'
import { liveResults, runNetwork, terminalMass, operate, type Evaluation } from '../src/studio/solver.ts'

const near = (x: number, y: number) => assert.ok(Math.abs(x - y) < 1e-5, x + ' vs ' + y)
function closed(r: Evaluation) {
  assert.equal(r.error, undefined)
  assert.ok(r.steps.length >= 3)
  near(r.massError, 0)
  near(sum(r.inputs.map((s) => s.power_kw)) + r.internal + r.duty, sum(r.outputs.map((s) => s.power_kw)))
  near(sum(r.inputs.map((s) => s.mass_flow_kgh)), sum(r.outputs.map((s) => s.mass_flow_kgh)))
  for (const s of r.outputs) {
    assert.ok(s.mass_flow_kgh >= 0 && s.temp_k > 0 && s.pressure_bar > 0)
    assert.ok(s.vapor_fraction >= 0 && s.vapor_fraction <= 1)
    near(sum(s.mole_fractions), 1)
    assert.ok(s.mole_fractions.every((x) => x >= 0 && x <= 1))
  }
}
const unit = (k: Kind) => makeUnit(k, [], 0, 0)
function feed(temperature: number, pressure = 3, grade = 'Medium crude') {
  const a = unit('tank')
  a.params = { ...a.params, temperature, pressure }
  a.assay = grades[grade]
  return operate(a, []).outputs[0]
}
test('all types and synthetic operating datasets have worked balances for valid feeds', () => {
  const vapor = feed(460, 3, 'Light ends'),
    cool = feed(35),
    hot = feed(90)
  let runs = 0
  for (const kind of kinds) {
    const u = unit(kind)
    const inputs =
      kind === 'tank'
        ? []
        : ['absorber', 'stripper'].includes(kind)
          ? [vapor, cool]
          : definition(kind).ins.length === 2
            ? [hot, cool]
            : ['air_cooler', 'condenser', 'expander', 'compressor'].includes(kind)
              ? [vapor]
              : [cool]
    for (const params of Object.values(datasets(kind))) {
      const r = operate({ ...u, params }, inputs)
      assert.equal(r.outputs.length, u.lines.length)
      closed(r)
      runs++
    }
  }
  assert.equal(kinds.length, 28)
  assert.equal(runs, 80)
})
test('saved templates reopen as independent balanced projects', () => {
  for (const t of Object.keys(templates) as Template[]) {
    const p = createProject(t),
      q = importProject(JSON.stringify(p))
    assert.notEqual(p.id, q.id)
    assert.deepEqual(p.units, q.units)
    const results = p.live ? liveResults(labelLive(solve(p.target), p), false) : runNetwork(q.units)
    Object.values(results).forEach(closed)
    const boundary = p.units
      .filter((u) => !u.inputs.length)
      .map((u) => results[u.id].outputs[0].mass_flow_kgh)
    near(terminalMass(p.units, results), sum(boundary))
  }
})
test('live labels, solver phase reports and open-loop edits preserve the source', () => {
  const p = createProject('crude')
  p.units[2].lines[0].tag = 'HOT'
  p.units[3].lines[1].service = 'Side cut'
  const results = [solve(baseline), infer(baseline, 'pytorch'), infer(baseline, 'tensorflow')]
  results.forEach((r, i) => {
    const labeled = labelLive(r, p)
    assert.equal(labeled.streams[5].service, 'Side cut')
    assert.equal(labeled.streams[4].service, 'Naphtha')
    assert.equal(labeled.streams[3].tag, 'HOTV')
    assert.equal(labeled.streams[10].tag, 'S-10')
    const units = liveResults(labeled, i > 0)
    assert.equal(units['C-101'].inputs[0].tag, 'HOT')
    Object.values(units).forEach(closed)
  })
  const q = validate(openLoop(p))
  assert.notEqual(q.id, p.id)
  assert.equal(q.units[3].inputs.length, 1)
  q.units[2].lines[0].tag = 'NEW'
  assert.equal(p.units[2].lines[0].tag, 'HOT')
  const r = runNetwork(q.units)
  Object.values(r).forEach(closed)
  near(terminalMass(q.units, r), 280000)
})
test('upstream edits propagate, invalid inlets and cycles stay unresolved', () => {
  const p = createProject('flash')
  const [a, b, c, d] = p.units
  const initial = runNetwork(p.units)[d.id].outputs[0].mass_flow_kgh
  a.assay = grades['Heavy crude']
  assert.ok(runNetwork(p.units)[d.id].outputs[0].mass_flow_kgh < initial)
  assert.equal(allows(p.units, output(a), d.id, 0), false)
  assert.equal(allows(p.units, output(d), b.id, 0), false)
  const q = removeUnit(p, b.id)
  assert.equal(q.units[1].inputs[0], null)
  const results = runNetwork(q.units)
  assert.ok(results[c.id].error && results[d.id].error)
  b.inputs[0] = output(d)
  assert.throws(() => validate(p))
  assert.ok(runNetwork(p.units)[d.id].error)
})
test('repeated adds allocate free tags, positions and IDs after metadata edits', () => {
  let p = appendUnit(createProject('blank'), 'tank')
  p.units[0].tag = 'S-02'
  p.units[0].lines[0].tag = 'P-101'
  p = appendUnit(p, 'centrifugal_pump', { x: 0, y: 0 })
  validate(p)
  assert.equal(p.units[1].tag, 'P-102')
  assert.equal(p.units[1].lines[0].tag, 'S-01')
  assert.equal(p.units[1].x, 1)
})
test('import rejects invalid bounds, assays, duplicate labels and malformed live circuits', () => {
  const p = createProject('flash')
  p.units[0].params.pressure = -1
  assert.throws(() => importProject(JSON.stringify(p)))
  p.units[0].params.pressure = 1
  p.units[0].assay[0] += 10
  assert.throws(() => validate(p))
  p.units[0].assay[0] -= 10
  p.units[1].lines[0].tag = p.units[0].tag
  assert.throws(() => validate(p))
  const live = createProject('crude')
  live.units.reverse()
  assert.throws(() => validate(live))
})
test('zero split, single-phase separation and unsuitable machine feeds', () => {
  const cold = feed(30),
    s = unit('splitter')
  s.params.ratio = 0
  const r = operate(s, [cold])
  closed(r)
  near(r.outputs[0].mass_flow_kgh, 0)
  assert.throws(() => operate(unit('compressor'), [cold]))
  assert.throws(() => operate(unit('centrifugal_pump'), [feed(460, 3, 'Light ends')]))
  const drum = unit('flash')
  drum.params.outlet = 10
  const f = operate(drum, [cold])
  closed(f)
  near(f.outputs[0].mass_flow_kgh, 0)
})

test('each selectable operation provides finite assembled and exploded geometry', () => {
  for (const k of kinds) {
    const parts = assembly(unit(k))
    assert.ok(parts.length >= 3, k)
    for (const { title, mesh, offset } of parts) {
      assert.ok(title.length > 0)
      mesh.geometry.computeBoundingSphere()
      assert.ok(mesh.geometry.boundingSphere!.radius > 0, k)
      assert.ok(Number.isFinite(offset.length()), k)
      mesh.geometry.dispose()
      mesh.material.dispose()
    }
  }
})
