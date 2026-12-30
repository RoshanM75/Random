import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { definition, type Unit } from '../studio/catalog.ts'
type V = [number, number, number]
const steel = 0xb6c5d3,
  bright = 0xe5ecf1,
  shadow = 0x475867,
  black = 0x253340,
  orange = 0xea6b2d,
  blue = 0x347ca3,
  bronze = 0xd09a46
export type Part = {
  title: string
  offset: T.Vector3
  mesh: T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>
}
/** Group mechanically related geometry so housings and internals separate independently. */
export function assembly(u: Unit, compact = false) {
  const s = definition(u.kind).shape
  const parts: Part[] = []
  const count = compact ? 16 : 48
  let geos: T.BufferGeometry[] = []
  const turn = Math.PI / 2
  const add = (g: T.BufferGeometry, color: number, p: V, rotation: V = [0, 0, 0]) => {
    g.rotateX(rotation[0])
      .rotateY(rotation[1])
      .rotateZ(rotation[2])
      .translate(...p)
    const rgb = new T.Color(color)
    const values = new Float32Array(g.attributes.position.count * 3)
    for (let i = 0; i < values.length; i += 3) rgb.toArray(values, i)
    g.setAttribute('color', new T.BufferAttribute(values, 3))
    geos.push(g)
  }
  function finish(title: string, offset: V) {
    const geo = mergeGeometries(geos)
    geos.forEach((g) => g.dispose())
    geos = []
    const mat = new T.MeshStandardMaterial({
      vertexColors: true,
      metalness: 0.33,
      roughness: 0.39,
      side: T.DoubleSide,
    })
    const mesh = new T.Mesh(geo, mat)
    mesh.userData.unit = u.id
    mesh.userData.part = parts.length
    parts.push({ title, offset: new T.Vector3(...offset), mesh })
  }
  const box = (p: V, size: V, c = steel, rot: V = [0, 0, 0]) => add(new T.BoxGeometry(...size), c, p, rot)
  const cyl = (p: V, r: number, h: number, c = steel, x = false, open = false, bottom = r) =>
    add(new T.CylinderGeometry(r, bottom, h, count, 1, open), c, p, x ? [0, 0, -turn] : undefined)
  const ring = (p: V, r: number, c = bright, x = false, t = 0.035) =>
    add(new T.TorusGeometry(r, t, 6, count), c, p, x ? [0, turn, 0] : [turn, 0, 0])
  const dome = (p: V, r: number, c = steel, x = false) =>
    add(
      new T.SphereGeometry(r, count, 12, 0, 2 * Math.PI, 0, turn).scale(1, 0.52, 1),
      c,
      p,
      x ? [0, 0, p[0] > 0 ? -turn : turn] : [0, 0, p[1] < 0 ? Math.PI : 0],
    )
  const around = (n: number, fn: (a: number) => void) => {
    for (let i = 0; i < n; i++) fn((Math.PI * 2 * i) / n)
  }
  function flange(x: number, r: number) {
    cyl([x, 0, 0], r, 0.075, bright, true)
    around(12, (a) => cyl([x, r * 0.865 * Math.sin(a), r * 0.865 * Math.cos(a)], 0.042, 0.13, shadow, true))
  }
  function rail(y: number, r: number) {
    ring([0, y, 0], r, orange, false, 0.023)
    ring([0, y + 0.22, 0], r, orange, false, 0.023)
    around(14, (a) => cyl([r * Math.sin(a), y + 0.03, r * Math.cos(a)], 0.018, 0.41, bronze))
  }
  if (['pump', 'piston', 'compressor', 'expander'].includes(s)) {
    const turbo = s === 'compressor' || s === 'expander'
    box([0, -0.89, 0], [3.9, 0.16, 1.6], shadow)
    for (const x of [-1.34, 1.26]) box([x, -0.66, 0], [0.6, 0.37, 1.1], steel)
    finish('Base & supports', [0, -1.05, 0])
    cyl([-1.13, 0, 0], 0.56, 1.34, blue, true)
    for (let i = 0; i < 12; i++) cyl([-0.62 - 0.09 * i, 0, 0], 0.61, 0.038, blue, true)
    cyl([-1.83, 0, 0], 0.52, 0.18, shadow, true)
    box([-1.15, 0.6, 0], [0.56, 0.2, 0.55], blue)
    finish(turbo ? 'Drive housing' : 'Motor', [-2.42, 0, 0])
    cyl([0.08, 0, 0], 0.1, 1.8, bright, true)
    cyl([-0.27, 0, 0], 0.24, 0.34, orange, true)
    flange(0.02, 0.43)
    finish('Shaft & coupling', [-1.24, 0, 0])
    if (s === 'piston') {
      cyl([0.76, 0, 0], 0.49, 0.31, bronze, true)
      for (const x of [0.64, 0.72, 0.84]) ring([x, 0, 0], 0.492, black, true)
    } else {
      for (let i = 0; i < (turbo ? 3 : 1); i++) {
        const x = 0.42 + i * 0.25
        cyl([x, 0, 0], 0.52, 0.065, bronze, true)
        around(10, (a) =>
          box([x + 0.087, 0.31 * Math.sin(a), 0.31 * Math.cos(a)], [0.17, 0.065, 0.38], bronze, [
            -a,
            0.35,
            0,
          ]),
        )
      }
    }
    finish(s === 'piston' ? 'Piston & rings' : turbo ? 'Rotor stages' : 'Impeller', [0.04, 0, 0])
    if (s === 'piston') box([0.82, 0, 0], [1.31, 1.39, 1.23], blue)
    else
      cyl(
        [0.8, 0, 0],
        s === 'compressor' ? 0.62 : 0.86,
        1.2,
        blue,
        true,
        true,
        s === 'expander' ? 0.59 : 0.86,
      )
    cyl([0.86, 0.96, 0], 0.24, 0.56, steel)
    cyl([0.86, 1.23, 0], 0.34, 0.092, bright)
    ring([0.32, 0, 0], 0.87, steel, true)
    finish('Casing & discharge', [1.62, 0, 0])
    flange(1.47, 0.8)
    cyl([1.74, 0, 0], 0.27, 0.64, steel, true)
    flange(2.045, 0.37)
    finish('End cover & nozzle', [2.43, 0, 0])
  } else if (s === 'exchanger' || s === 'drum' || s === 'coil') {
    for (const x of [-1.1, 1.1]) {
      box([x, -0.74, 0], [0.18, 0.55, 1.24], shadow)
      box([x, -1, 0], [0.54, 0.13, 1.54], steel)
    }
    finish('Saddles', [0, -0.87, 0])
    dome([-1.52, 0, 0], 0.73, steel, true)
    flange(-1.56, 0.84)
    cyl([-1.94, 0, 0], 0.19, 0.57, steel, true)
    flange(-2.21, 0.32)
    finish('Inlet head', [-2.45, 0, 0])
    if (s === 'drum') {
      box([0, -0.08, 0], [2.84, 0.07, 1.26], bronze)
      for (const x of [-0.98, 0.84]) cyl([x, 0, 0], 0.66, 0.055, shadow, true)
    } else {
      for (const r of [0.22, 0.47])
        around(r > 0.3 ? 14 : 7, (a) => cyl([0, r * Math.sin(a), r * Math.cos(a)], 0.06, 2.86, bronze, true))
      for (const x of [-1.42, -0.51, 0.51, 1.42]) cyl([x, 0, 0], 0.68, 0.07, shadow, true)
    }
    finish(s === 'drum' ? 'Baffles & weir' : s === 'coil' ? 'Reactor tubes' : 'Tube bundle', [-1.08, 1.37, 0])
    cyl([0, 0, 0], 0.755, 3, steel, true, true)
    for (const x of [-1.28, 1.28]) {
      ring([x, 0, 0], 0.76, orange, true, 0.065)
      cyl([x, 0.85, 0], 0.17, 0.48, steel)
      cyl([x, 1.11, 0], 0.25, 0.075, shadow)
    }
    finish('Pressure shell', [1.34, -0.1, 0])
    dome([1.52, 0, 0], 0.73, steel, true)
    flange(1.56, 0.84)
    cyl([1.94, 0, 0], 0.19, 0.57, steel, true)
    flange(2.21, 0.32)
    finish('Outlet head', [2.62, 0, 0])
  } else if (s === 'heater' || s === 'air') {
    for (const x of [-1, 1]) for (const z of [-0.79, 0.79]) box([x, -0.98, z], [0.17, 0.84, 0.17], shadow)
    box([0, -0.69, 0], [2.5, 0.16, 2], black)
    finish('Steel frame', [0, -2.15, 0])
    for (let j = 0; j < 10; j++) cyl([0, -0.37, -0.82 + j * 0.18], 0.066, 2.17, bronze, true)
    for (const x of [-1, 1]) cyl([x, -0.37, 0], 0.1, 1.9, bright, false)
    finish(s === 'air' ? 'Finned tube bank' : 'Heating coils', [0, -1.22, 0])
    for (const k of [-1, 1]) {
      box([1.15 * k, 0.03, 0], [0.11, 1.35, 1.95], steel)
      box([0, 0.03, 0.94 * k], [2.28, 1.35, 0.12], shadow)
    }
    for (let j = 0; j < 7; j++)
      box([-0.91 + j * 0.3, 0.04, 1.01], [0.18, 0.73, 0.05], s === 'air' ? 0x8296a2 : orange)
    finish(s === 'air' ? 'Plenum' : 'Radiant chamber', [0, 0.2, 0])
    box([0, 0.72, 0], [2.55, 0.13, 2.17], steel)
    if (s === 'air') {
      around(8, (a) =>
        box([0.5 * Math.cos(a), 0.89, 0.5 * Math.sin(a)], [0.72, 0.06, 0.15], blue, [0.3, -a, 0]),
      )
      cyl([0, 0.93, 0], 0.17, 0.18, orange)
    } else cyl([0, 0.99, 0], 0.39, 0.44, shadow, false, false, 1)
    finish(s === 'air' ? 'Fan and motor' : 'Hood', [0, 1.4, 0])
    if (s === 'air') {
      for (let j = 1; j <= 8; j++) ring([0, 1.05, 0], 0.112 * j, steel)
    } else {
      cyl([0, 1.96, 0], 0.33, 1.55, steel, false, true)
      for (const y of [2.16, 2.61]) cyl([0, y, 0], 0.34, 0.2, orange)
    }
    finish(s === 'air' ? 'Fan guard' : 'Flue stack', [0, 2.32, 0])
  } else if (s === 'valve' || s === 'junction') {
    for (const k of [-1, 1]) {
      cyl([k * 1.21, 0, 0], 0.26, 1.26, steel, true)
      flange(k * 1.74, 0.43)
      flange(k * 0.68, 0.49)
    }
    finish('Process connections', [0, -1.4, 0])
    cyl([0, 0, 0], 0.56, 1.29, blue, true)
    cyl([0, 0.4, 0], 0.4, 0.6, blue)
    finish(s === 'valve' ? 'Valve body' : 'Mixing body', [0, -0.32, 0])
    cyl([0, 0.83, 0], 0.29, 0.2, bronze)
    cyl([0, 1.19, 0], 0.094, 0.9, bright)
    finish(s === 'valve' ? 'Plug & stem' : 'Branch insert', [0, 0.66, 0])
    cyl([0, 1.62, 0], 0.63, 0.22, orange)
    dome([0, 1.74, 0], 0.64, s === 'valve' ? shadow : steel)
    finish(s === 'valve' ? 'Diaphragm actuator' : 'Branch cover', [0, 1.54, 0])
  } else {
    const tower = s === 'column' || s === 'riser',
      tank = s === 'tank'
    const r = tank ? 1.36 : tower ? 0.71 : 0.9,
      h = tower ? 4.1 : tank ? 2.45 : 2.65
    cyl([0, -h / 2 - 0.33, 0], r * 0.88, 0.64, shadow)
    cyl([0, -h / 2 - 0.65, 0], r * 1.17, 0.15, steel)
    around(12, (a) => cyl([r * Math.sin(a), -h / 2 - 0.56, r * Math.cos(a)], 0.048, 0.164, black))
    finish('Support & base', [0, -2.18, 0])
    dome([0, -h / 2, 0], r, steel)
    ring([0, -h / 2, 0], r, bright)
    finish('Bottom head', [0, -1.41, 0])
    cyl([0, 0, 0], r, h, steel, false, true)
    for (const y of [-0.39, 0.39]) {
      cyl([0, y * h, 0], r + 0.007, 0.145, orange, false, true)
      ring([0, y * h + 0.097, 0], r, bright)
    }
    for (const k of [-1, 1]) {
      cyl([k * (r + 0.15), k * 0.22 * h, 0], 0.119, 0.46, steel, true)
      cyl([k * (r + 0.39), k * 0.22 * h, 0], 0.17, 0.07, shadow, true)
    }
    for (const x of [-0.15, 0.15]) cyl([x, 0, r + 0.046], 0.024, h, bronze)
    for (let j = -h * 0.47; j < h / 2; j += 0.185) box([0, j, r + 0.048], [0.32, 0.026, 0.035], bronze)
    if (tower)
      for (const y of [-0.28, 0.21]) {
        cyl([0, h * y, 0], r + 0.25, 0.07, shadow)
        rail(h * y + 0.21, r + 0.21)
      }
    finish('Shell & nozzles', [-1.3, 0, 0])
    if (s === 'reactor') {
      cyl([0, 0.2, 0], 0.07, h, steel)
      for (const y of [-0.69, 0.42])
        around(4, (a) =>
          box([0.33 * Math.sin(a), y, 0.33 * Math.cos(a)], [0.22, 0.12, 0.66], bronze, [0, a, 0.35]),
        )
    } else if (tower) {
      for (let j = -1.55; j <= 1.65; j += 0.44) {
        cyl([0, j, 0], r * 0.92, 0.05, bronze)
        box([0.47, j - 0.18, 0], [0.06, 0.37, 0.59], shadow)
      }
      cyl([0, 0, 0], 0.047, h - 0.46, steel)
    } else {
      cyl([0, -0.26, 0], r * 0.88, 0.09, bronze)
      cyl([0, 0.59, 0], r * 0.76, 0.06, shadow)
      cyl([0.36, 0, 0.05], 0.065, h * 0.93, steel)
    }
    finish(
      s === 'reactor' ? 'Agitator' : tower ? 'Tray stack' : tank ? 'Inlet distributor' : 'Mist eliminator',
      [1.38, 0, 0],
    )
    if (tank) cyl([0, h / 2 + 0.16, 0], 0.43, 0.32, steel, false, false, r)
    else dome([0, h / 2, 0], r, steel)
    ring([0, h / 2, 0], r, bright)
    rail(h / 2 + 0.2, r)
    finish(tank ? 'Roof & handrail' : 'Top head', [0, 1.39, 0])
    cyl([0, h / 2 + 0.51, 0], 0.165, 0.55, shadow)
    if (s === 'reactor') cyl([0, h / 2 + 0.79, 0], 0.34, 0.49, blue)
    else cyl([0, h / 2 + 0.76, 0], 0.26, 0.072, bright)
    finish(s === 'reactor' ? 'Drive motor' : 'Top connection', [0, 2.11, 0])
  }
  return parts
}
