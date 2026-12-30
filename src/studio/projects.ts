import { baseline, bounds, keys, solve, sum, type Settings, type Result } from '../model/plant.ts'
import { equipment, type Tag } from '../units.ts'
import {
  definition,
  fields,
  grades,
  kinds,
  makeUnit,
  output,
  type Unit,
  type Kind,
  type Params,
  type Field,
} from './catalog.ts'

export type Project = {
  schema: 1
  id: string
  updated: number
  name: string
  description: string
  live: boolean
  target: Settings
  units: Unit[]
}
export const templates = {
  blank: ['Empty flowsheet', 'Build a process from the equipment library.'],
  crude: ['Crude distillation', 'Live CDU, five cuts and two neural models.'],
  column: ['Fractionation train', 'Editable four-stage column and condenser.'],
  vacuum: ['Vacuum separation', 'Heavy feed under reduced pressure.'],
  flash: ['Flash separation', 'Feed pump, fired heater and flash drum.'],
  recovery: ['Heat recovery', 'Two feeds and a shell & tube exchanger.'],
  reaction: ['Reactor train', 'Heater, CSTR, plug flow and cooling.'],
  gas: ['Gas compression', 'Vapor feed, compressor and air cooler.'],
  blend: ['Blend and distribute', 'Two assays, mixing and a flow split.'],
  contact: ['Gas absorption', 'Vapor and lean liquid contact stage.'],
} as const
export type Template = keyof typeof templates
export const validTag = /^[A-Za-z][A-Za-z0-9_-]{0,13}$/
export const uid = () => crypto.randomUUID()
export function createProject(t: Template, name: string = templates[t][0]): Project {
  const units: Unit[] = []
  function add(kind: Kind, x: number, y: number, parents: Unit[] = [], params: Params = {}, assay?: string) {
    const u = makeUnit(kind, units, x, y)
    u.params = { ...u.params, ...params }
    u.inputs = parents.map((p) => output(p))
    if (assay) u.assay = [...grades[assay]]
    units.push(u)
    return u
  }
  if (t === 'crude' || t === 'column') {
    const a = add('tank', 0, 1, [], { rate: 280 })
    const b = add('centrifugal_pump', 1, 1, [a], { discharge: 1.5 })
    const c = add('furnace', 2, 1, [b])
    const d = add('cdu', 3, 1, [c], { lower: 280.45, upper: 214.25, heads: 146.8 })
    const e = add('condenser', 4, 0, [d])
    const v = add('drum', 5, 0, [e])
    const lineTags = ['S-01', 'S-02', 'S-03', 'S-09', 'S-05', 'S-06', 'S-07', 'S-08', 'S-10', 'S-04']
    const services = [
      'Crude feed',
      'Pump discharge',
      'Hot feed',
      'Overhead',
      'Kerosene',
      'Diesel',
      'Gas oil',
      'Residue',
      'Condensate',
      'Naphtha',
    ]
    units
      .flatMap((u) => u.lines)
      .forEach((line, i) => {
        line.tag = lineTags[i]
        line.service = services[i]
      })
    units.forEach((u) => (u.name = equipment[u.id as Tag].name))
    if (t === 'crude') {
      v.lines.push({ tag: 'S-11', service: 'Reflux', spec: 'HC · DN80 · A1' })
      d.inputs.push(output(v, 1))
    } else {
      v.name = 'Product drum'
    }
  } else if (t === 'flash') {
    const a = add('tank', 0, 0)
    const b = add('centrifugal_pump', 1, 0, [a], { discharge: 2 })
    const c = add('furnace', 2, 0, [b], { outlet: 255 })
    add('flash', 3, 0, [c], { outlet: 255 })
  } else if (t === 'vacuum') {
    const a = add('tank', 0, 0, [], { rate: 86, temperature: 140 }, 'Heavy crude')
    const b = add('furnace', 1, 0, [a], { outlet: 364 })
    const c = add('vdu', 2, 0, [b], { bottoms: 364, lower: 315, upper: 240, heads: 128 })
    add('condenser', 3, 0, [c])
  } else if (t === 'recovery' || t === 'blend' || t === 'contact') {
    const a = add(
      'tank',
      0,
      0,
      [],
      { temperature: t === 'contact' ? 450 : 85, pressure: t === 'contact' ? 1 : 3 },
      t === 'contact' ? 'Light ends' : 'Medium crude',
    )
    const b = add('tank', 0, 1, [], { temperature: 30, rate: 85, pressure: 2 }, 'Heavy crude')
    a.name = t === 'contact' ? 'Vapor feed' : 'Hot feed'
    b.name = t === 'contact' ? 'Liquid feed' : 'Cold feed'
    const c = add(t === 'blend' ? 'mixer' : t === 'contact' ? 'absorber' : 'shell_tube', 1, 0, [a, b])
    if (t === 'blend') add('splitter', 2, 0, [c])
  } else if (t === 'gas') {
    const a = add('tank', 0, 0, [], { rate: 40, temperature: 410 }, 'Light ends')
    a.name = 'Vapor feed'
    const b = add('compressor', 1, 0, [a])
    add('air_cooler', 2, 0, [b], { outlet: 130 })
  } else if (t === 'reaction') {
    const a = add('tank', 0, 0, [], { rate: 95 }, 'Distillate mix')
    const b = add('furnace', 1, 0, [a], { outlet: 305 })
    const c = add('cstr', 2, 0, [b])
    const d = add('pfr', 3, 0, [c])
    add('air_cooler', 4, 0, [d])
  }
  return {
    schema: 1,
    id: uid(),
    updated: Date.now(),
    name,
    description: '',
    live: t === 'crude',
    target: { ...baseline },
    units,
  }
}

/** The live solver resolves the furnace discharge into two phases on one physical line. */
export function labelLive(result: Result, project: Project) {
  const lines = project.units.flatMap((u) => u.lines.map((l) => ({ ...l, unit: u.tag })))
  const order = [0, 1, 2, 2, 9, 4, 5, 6, 7, 3, 8, 10]
  const streams = result.streams.map((s, i) => {
    const l = lines[order[i]]
    return {
      ...s,
      ...l,
      tag: l.tag + (i === 2 ? 'L' : i === 3 ? 'V' : ''),
      service: l.service + (i === 2 ? ' · liquid' : i === 3 ? ' · vapor' : ''),
    }
  })
  return { ...result, streams }
}

export function openLoop(p: Project): Project {
  if (!p.live) return p
  const q = createProject('column', p.name.slice(0, 47) + ' · Design')
  const s = p.target
  const [bottoms, lower, upper, heads] = solve(s).stages_k.map((t) => +(t - 273.15).toFixed(5))
  q.units.forEach((u) => {
    const old = p.units.find((a) => a.id === u.id)!
    Object.assign(u, {
      tag: old.tag,
      note: old.note,
      name: u.kind === 'drum' && old.name === 'Reflux drum' ? 'Product drum' : old.name,
      x: old.x,
      y: old.y,
    })
    u.lines = old.lines.slice(0, u.lines.length).map((l) => ({ ...l }))
    if (u.kind === 'tank') Object.assign(u.params, { rate: s.feed_th, temperature: s.inlet_c })
    if (u.kind === 'centrifugal_pump') u.params.discharge = s.pressure_bar
    if (u.kind === 'furnace') u.params.outlet = s.furnace_c
    if (u.kind === 'cdu') Object.assign(u.params, { pressure: s.pressure_bar, bottoms, lower, upper, heads })
    if (u.kind === 'condenser') u.params.outlet = s.condenser_c
  })
  q.description = p.description
  return q
}
export function removeUnit(p: Project, id: string): Project {
  return {
    ...p,
    units: p.units
      .filter((u) => u.id !== id)
      .map((u) => ({ ...u, inputs: u.inputs.map((v) => (v?.startsWith(id + '/') ? null : v)) })),
  }
}
export function allows(units: Unit[], port: string, id: string, inlet: number) {
  const parent = port.split('/')[0]
  if (units.some((u) => u.inputs.some((v, i) => v === port && (u.id !== id || i !== inlet)))) return false
  const seen = new Set<string>()
  function loop(from: string): boolean {
    if (from === id) return true
    if (seen.has(from)) return false
    seen.add(from)
    return !!units.find((u) => u.id === from)?.inputs.some((v) => !!v && loop(v.split('/')[0]))
  }
  return !loop(parent)
}
export function freeCell(units: Unit[], x = 0, y = 0) {
  x = Math.max(0, Math.min(39, Math.round(x)))
  y = Math.max(0, Math.min(39, Math.round(y)))
  while (units.some((u) => u.x === x && u.y === y)) {
    x++
    if (x > 39) {
      x = 0
      y = (y + 1) % 40
    }
  }
  return { x, y }
}
export function appendUnit(p: Project, kind: Kind, at?: { x: number; y: number }) {
  if (p.units.length >= 100) throw Error('This project already has 100 units.')
  const units = p.units
  const last = units.at(-1)
  const { x, y } = freeCell(units, at?.x ?? (last ? last.x + 1 : 0), at?.y ?? last?.y ?? 0)
  const u = makeUnit(kind, units, x, y)
  return { ...p, units: [...units, u] }
}

function assert(ok: boolean, message = 'Invalid Flux project.') {
  if (!ok) throw Error(message)
}
export function validate(p: Project) {
  assert(
    p.schema === 1 &&
      typeof p.live === 'boolean' &&
      typeof p.name === 'string' &&
      p.name.trim().length > 0 &&
      p.name.length <= 60,
  )
  assert(typeof p.description === 'string' && p.description.length <= 500)
  assert(
    keys.every(
      (k) => Number.isFinite(p.target[k]) && p.target[k] >= bounds[k][0] && p.target[k] <= bounds[k][1],
    ),
  )
  assert(Array.isArray(p.units) && p.units.length <= 100)
  const ids = new Set<string>(),
    tags = new Set<string>(),
    ports = new Set<string>(),
    cells = new Set<string>()
  const model = p.live ? createProject('crude').units : []
  if (p.live) assert(p.units.length === model.length)
  for (const u of p.units) {
    assert(kinds.includes(u.kind) && typeof u.id === 'string' && /^[A-Z]+-\d+$/.test(u.id) && !ids.has(u.id))
    ids.add(u.id)
    assert(
      typeof u.name === 'string' &&
        u.name.trim().length > 0 &&
        u.name.length <= 48 &&
        typeof u.note === 'string' &&
        u.note.length <= 500,
    )
    assert(
      typeof u.tag === 'string' && validTag.test(u.tag) && !tags.has(u.tag),
      'Choose a unique equipment tag beginning with a letter.',
    )
    tags.add(u.tag)
    const xy = u.x + ',' + u.y
    assert([u.x, u.y].every((v) => Number.isInteger(v) && v >= 0 && v <= 39) && !cells.has(xy))
    cells.add(xy)
    const d = definition(u.kind)
    assert(Array.isArray(u.inputs) && Array.isArray(u.lines) && Array.isArray(u.assay))
    if (p.live) {
      const ref = model[p.units.indexOf(u)]
      assert(
        !!ref &&
          u.id === ref.id &&
          u.x === ref.x &&
          u.y === ref.y &&
          u.kind === ref.kind &&
          JSON.stringify(u.inputs) === JSON.stringify(ref.inputs) &&
          u.lines.length === ref.lines.length,
      )
    } else assert(u.inputs.length === d.ins.length && u.lines.length === d.outs.length)
    assert(
      u.assay.length === 5 &&
        u.assay.every((v) => Number.isFinite(v) && v >= 0) &&
        Math.abs(sum(u.assay) - 100) < 1e-6,
      'Enter five mass percentages totaling 100%.',
    )
    assert(Object.keys(u.params).length === Object.keys(d.values).length)
    for (const k of Object.keys(d.values) as Field[]) {
      const v = u.params[k]!,
        f = fields[k]
      assert(
        Number.isFinite(v) && v >= f[2] && v <= f[3],
        f[0] + ' must be between ' + f[2] + ' and ' + f[3] + ' ' + f[1] + '.',
      )
    }
    u.lines.forEach((l, i) => {
      assert(
        typeof l.tag === 'string' && validTag.test(l.tag) && !tags.has(l.tag),
        'Stream and equipment tags must be unique.',
      )
      tags.add(l.tag)
      ports.add(output(u, i))
      assert(
        typeof l.service === 'string' &&
          l.service.trim().length > 0 &&
          l.service.length <= 40 &&
          typeof l.spec === 'string' &&
          l.spec.length <= 36,
      )
    })
  }
  if (p.live)
    for (const suffix of ['V', 'L'])
      assert(!tags.has(p.units[2].lines[0].tag + suffix), 'The furnace phase labels must also be unique.')
  if (!p.live)
    for (const u of p.units)
      u.inputs.forEach((v, i) =>
        assert(
          v === null || (ports.has(v) && allows(p.units, v, u.id, i)),
          'A connection is invalid, reused or creates a recycle.',
        ),
      )
  return p
}
export function importProject(raw: string): Project {
  assert(raw.length <= 1_000_000, 'Choose a project smaller than 1 MB.')
  const data = JSON.parse(raw)
  return validate({ ...data, id: uid(), updated: Date.now() })
}
