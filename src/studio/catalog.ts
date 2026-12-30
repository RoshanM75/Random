/** Synthetic unit specifications. Absolute pressure, metric tonnes, seconds and Celsius. */
export const fields = {
  rate: ['Mass flow', 't/h', 0.1, 1000, 1],
  temperature: ['Temperature', '°C', -20, 600, 1],
  pressure: ['Pressure', 'bar(a)', 0.05, 100, 0.05],
  outlet: ['Outlet temperature', '°C', -20, 650, 1],
  discharge: ['Outlet pressure', 'bar(a)', 0.05, 100, 0.05],
  efficiency: ['Efficiency', '%', 1, 100, 1],
  density: ['Liquid density', 'kg/m³', 100, 2000, 5],
  ratio: ['Fraction to A', '%', 0, 100, 1],
  effectiveness: ['Effectiveness', '%', 0, 100, 1],
  heads: ['Top stage', '°C', 5, 450, 1],
  bottoms: ['Bottom stage', '°C', 100, 600, 1],
  lower: ['Lower draw', '°C', 20, 570, 1],
  upper: ['Upper draw', '°C', 15, 530, 1],
  tau: ['Residence time', 's', 0, 3600, 1],
  rateConstant: ['Reference rate', '1/s', 0.0001, 1, 0.001],
  heat: ['Heat released', 'kJ/kg', -1500, 1500, 5],
} as const
export type Field = keyof typeof fields
export type Params = Partial<Record<Field, number>>
export const grades: Record<string, number[]> = {
  'Medium crude': [22, 14, 22, 16, 26],
  'Light crude': [34, 22, 23, 13, 8],
  'Heavy crude': [10, 8, 17, 24, 41],
  'Vacuum residue': [1, 1, 4, 20, 74],
  'Light ends': [78, 17, 4, 1, 0],
  'Distillate mix': [12, 29, 45, 13, 1],
}
export type Shape =
  | 'tank'
  | 'drum'
  | 'column'
  | 'flash'
  | 'pump'
  | 'piston'
  | 'compressor'
  | 'expander'
  | 'heater'
  | 'exchanger'
  | 'air'
  | 'valve'
  | 'junction'
  | 'reactor'
  | 'coil'
  | 'riser'
type Definition = {
  name: string
  group: string
  shape: Shape
  prefix: string
  ins: string[]
  outs: string[]
  values: Params
  description: string
  rx?: [number, number]
}
const feed = ['Inlet'],
  product = ['Outlet'],
  phases = ['Vapor', 'Liquid']
const source = 'Feed & storage',
  sep = 'Separation',
  thermal = 'Heat transfer',
  machine = 'Pressure & flow',
  reaction = 'Reaction'
const column = (name: string, pressure: number, prefix = 'C'): Definition => ({
  name,
  group: sep,
  shape: 'column',
  prefix,
  ins: feed,
  outs: ['Overhead', 'Upper draw', 'Middle draw', 'Lower draw', 'Bottoms'],
  values: { pressure, bottoms: 350, lower: 280, upper: 215, heads: 145 },
  description:
    'Four ideal flash stages. Each vapor feeds the next cooler stage. Stage temperatures must descend.',
})
const thermalUnit = (name: string, shape: Shape, outlet: number): Definition => ({
  name,
  shape,
  prefix: shape === 'heater' ? 'H' : 'E',
  group: thermal,
  ins: feed,
  outs: product,
  values: { outlet },
  description:
    'Set the outlet temperature. The solver includes sensible heat and the latent load of any phase change.',
})
const rotor = (name: string, shape: Shape, discharge: number): Definition => {
  const pump = ['piston', 'pump'].includes(shape)
  return {
    name,
    shape,
    prefix: pump ? 'P' : shape === 'expander' ? 'X' : 'K',
    group: machine,
    ins: feed,
    outs: product,
    values: { discharge, efficiency: 78, ...(pump ? { density: 830 } : {}) },
    description: pump
      ? 'Incompressible liquid. Set a discharge pressure above the inlet.'
      : 'Ideal gas with constant heat capacity. Supply a fully vaporized stream.',
  }
}
const flashUnit = (name: string, shape: Shape, outlet: number, contact = false): Definition => ({
  name,
  group: sep,
  shape,
  prefix: contact ? 'T' : 'V',
  ins: contact ? ['Vapor', 'Liquid'] : feed,
  outs: phases,
  values: { outlet },
  description: contact
    ? 'Single ideal contact stage with a vapor and a liquid inlet.'
    : 'Separate vapor and liquid in one equilibrium stage at the inlet pressure.',
})
const reactor = (
  name: string,
  shape: Shape,
  from: number,
  to: number,
  rateConstant: number,
  heat: number,
): Definition => ({
  name,
  shape,
  prefix: 'R',
  group: reaction,
  ins: feed,
  outs: product,
  rx: [from, to],
  values: { outlet: 305, tau: 30, rateConstant, heat },
  description:
    'Synthetic first-order mass conversion between two oil cuts. No real catalyst chemistry or element balance.',
})
export const catalog = {
  tank: {
    name: 'Feed tank',
    shape: 'tank',
    prefix: 'TK',
    group: source,
    ins: [],
    outs: ['Feed'],
    values: { rate: 120, temperature: 45, pressure: 1 },
    description: 'Boundary feed. Define the five cut mass fractions or choose a synthetic crude assay.',
  },
  drum: {
    name: 'Surge drum',
    shape: 'drum',
    prefix: 'V',
    group: source,
    ins: feed,
    outs: product,
    values: {},
    description: 'A steady, adiabatic through-vessel. The outlet matches the inlet.',
  },
  cdu: column('Atmospheric column', 1.5),
  vdu: column('Vacuum column', 0.25),
  distillation: column('Fractionator', 1),
  flash: flashUnit('Flash drum', 'flash', 215),
  knockout: flashUnit('Knock-out pot', 'drum', 110),
  absorber: flashUnit('Absorber', 'column', 80, true),
  stripper: flashUnit('Stripper', 'column', 180, true),
  furnace: thermalUnit('Fired heater', 'heater', 350),
  shell_tube: {
    name: 'Shell & tube exchanger',
    shape: 'exchanger',
    prefix: 'E',
    group: thermal,
    ins: ['Hot', 'Cold'],
    outs: ['Hot outlet', 'Cold outlet'],
    values: { effectiveness: 70 },
    description: 'Two single-phase streams exchange heat without mixing. Connect the hot inlet first.',
  },
  air_cooler: thermalUnit('Air cooler', 'air', 60),
  condenser: thermalUnit('Condenser', 'exchanger', 40),
  reboiler: thermalUnit('Reboiler', 'exchanger', 270),
  centrifugal_pump: rotor('Centrifugal pump', 'pump', 4),
  reciprocating_pump: rotor('Reciprocating pump', 'piston', 9),
  compressor: rotor('Compressor', 'compressor', 6),
  expander: rotor('Expander', 'expander', 1),
  valve: {
    name: 'Control valve',
    shape: 'valve',
    prefix: 'FV',
    group: machine,
    ins: feed,
    outs: product,
    values: { discharge: 0.8 },
    description: 'Isenthalpic throttling. Specify an outlet pressure below the inlet pressure.',
  },
  mixer: {
    name: 'Mixer',
    shape: 'junction',
    prefix: 'M',
    group: machine,
    ins: ['Feed A', 'Feed B'],
    outs: ['Blend'],
    values: {},
    description:
      'Adiabatic mix at the lower feed pressure. The outlet enthalpy equals the combined inlet enthalpy flow.',
  },
  splitter: {
    name: 'Splitter',
    shape: 'junction',
    prefix: 'SP',
    group: machine,
    ins: feed,
    outs: ['Branch A', 'Branch B'],
    values: { ratio: 50 },
    description: 'Split flow between two branches at unchanged composition, temperature and pressure.',
  },
  cstr: reactor('Stirred tank · CSTR', 'reactor', 2, 1, 0.01, 35),
  pfr: reactor('Plug flow · PFR', 'coil', 2, 1, 0.01, 35),
  fcc_riser: reactor('FCC riser', 'riser', 3, 0, 0.052, -85),
  regenerator: reactor('Regenerator', 'reactor', 4, 3, 0.014, 125),
  hydrotreater: reactor('Hydrotreater', 'riser', 3, 2, 0.008, 65),
  hydrocracker: reactor('Hydrocracker', 'reactor', 4, 2, 0.016, 45),
  reformer: reactor('Catalytic reformer', 'coil', 1, 0, 0.021, -55),
} satisfies Record<string, Definition>
export type Kind = keyof typeof catalog
export const kinds = Object.keys(catalog) as Kind[]
export const definition = (kind: Kind): Definition => catalog[kind]
export type Line = { tag: string; service: string; spec: string }
export type Unit = {
  id: string
  kind: Kind
  tag: string
  name: string
  note: string
  x: number
  y: number
  params: Params
  assay: number[]
  inputs: (string | null)[]
  lines: Line[]
}
export const output = (u: Unit, i = 0) => u.id + '/' + i
export function datasets(kind: Kind): Record<string, Params> {
  const base = definition(kind).values
  const vary = (field: Field, a: number, b: number, names: string[]) => ({
    Standard: { ...base },
    [names[0]]: { ...base, [field]: a },
    [names[1]]: { ...base, [field]: b },
  })
  if (kind === 'tank') return vary('rate', 60, 280, ['Pilot feed', 'Full throughput'])
  if (base.bottoms) return vary('heads', 112, 175, ['Cool overhead', 'Warm overhead'])
  if (base.efficiency) return vary('efficiency', 66, 88, ['Low efficiency', 'High efficiency'])
  if (base.tau) return vary('tau', 10, 90, ['Short residence', 'Long residence'])
  if (base.effectiveness) return vary('effectiveness', 45, 85, ['Low recovery', 'High recovery'])
  if (base.ratio) return vary('ratio', 25, 75, ['25 / 75 split', '75 / 25 split'])
  if (base.discharge) return vary('discharge', 0.3, 0.95, ['Deep letdown', 'Mild letdown'])
  if (base.outlet)
    return vary('outlet', base.outlet - 20, base.outlet + 20, ['Cooler outlet', 'Warmer outlet'])
  return { Standard: {} }
}
export function makeUnit(kind: Kind, units: Unit[], x: number, y: number): Unit {
  const d = definition(kind)
  const assigned = new Set(units.flatMap((v) => [v.tag, ...v.lines.map((l) => l.tag)]))
  let n = 101
  while (assigned.has(d.prefix + '-' + n) || units.some((v) => v.id === d.prefix + '-' + n)) n++
  const id = d.prefix + '-' + n
  let number = 1
  const lines = d.outs.map((service) => {
    while (assigned.has('S-' + String(number).padStart(2, '0'))) number++
    return { service, tag: 'S-' + String(number++).padStart(2, '0'), spec: 'HC · DN100 · A1' }
  })
  return {
    id,
    kind,
    tag: id,
    name: d.name,
    x,
    y,
    note: '',
    params: { ...d.values },
    inputs: d.ins.map(() => null),
    lines,
    assay: [...grades['Medium crude']],
  }
}
