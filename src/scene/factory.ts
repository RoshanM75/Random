import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { equipment, type Tag } from '../units.ts'
import type { Result } from '../model/plant.ts'

type Pt = [number, number, number]
type Part = { mat: T.Matrix4; tint: number; tag: Tag | null; heat: boolean; y: number }
export type Layer = 'Standard' | 'Temperature' | 'Pressure' | 'Flow rate'
export const layers: Layer[] = ['Standard', 'Temperature', 'Pressure', 'Flow rate']
export const stops = ['#467eff', '#43daca', '#ffee61', '#ff8439', '#ff424a']
const up = new T.Vector3(0, 1, 0),
  V = (p: Pt) => new T.Vector3(...p)
const silver = 0xbcc6cd,
  light = 0xe2e8ea,
  iron = 0x586574,
  dark = 0x313c48,
  black = 0x19212b
const rail = 0xffac14,
  orange = 0xf06423,
  signal = 0xc54222,
  blue = 0x2674ae,
  lime = 0xa7e844
const sin = Math.sin,
  cos = Math.cos,
  pi = Math.PI

function rounded(points: Pt[], radius: number) {
  const curve = new T.CurvePath<T.Vector3>(),
    ps = points.map(V)
  let last = ps[0]
  for (let i = 1; i < ps.length - 1; i++) {
    const p = ps[i],
      a = ps[i - 1],
      b = ps[i + 1]
    const r = Math.min(radius, p.distanceTo(a) * 0.42, p.distanceTo(b) * 0.42)
    const l = p.clone().lerp(a, r / p.distanceTo(a)),
      h = p.clone().lerp(b, r / p.distanceTo(b))
    curve.add(new T.LineCurve3(last, l))
    curve.add(new T.QuadraticBezierCurve3(l, p, h))
    last = h
  }
  curve.add(new T.LineCurve3(last, ps[ps.length - 1]))
  return curve
}

export function buildPlant() {
  const root = new T.Group()
  let tag: Tag | null = null
  const geometries = {
    box: new T.BoxGeometry(),
    shell: new T.CylinderGeometry(1, 1, 1, 64),
    tube: new T.CylinderGeometry(1, 1, 1, 12),
    rod: new T.CylinderGeometry(1, 1, 1, 6),
    dome: new T.SphereGeometry(1, 40, 20),
    ring: new T.TorusGeometry(1, 0.018, 6, 48).rotateX(pi / 2),
    thin: new T.TorusGeometry(1, 0.009, 5, 56).rotateX(pi / 2),
    cone: new T.CylinderGeometry(0.35, 1, 1, 32),
    valve: new T.CylinderGeometry(0.24, 1, 1, 12),
  }
  type Shape = keyof typeof geometries
  const batches = new Map<Shape, Part[]>()
  const pipes = new Map<Tag, T.BufferGeometry[]>()
  const paths: { curve: T.CurvePath<T.Vector3>; tag: Tag }[] = []
  const fans: T.Group[] = []
  function add(key: Shape, p: Pt, scale: Pt, tint: number, rot?: T.Quaternion, heat = false) {
    const mat = new T.Matrix4().compose(V(p), rot ?? new T.Quaternion(), V(scale))
    if (!batches.has(key)) batches.set(key, [])
    batches.get(key)!.push({ mat, tint, tag, heat, y: p[1] })
  }
  function box(p: Pt, d: Pt, c: number, angle = 0, heat = false) {
    add('box', p, d, c, new T.Quaternion().setFromAxisAngle(up, angle), heat)
  }
  function beam(a: Pt, b: Pt, r: number, c: number, key: Shape = r < 0.04 ? 'rod' : 'tube', heat = false) {
    const d = V(b).sub(V(a))
    const q = new T.Quaternion().setFromUnitVectors(up, d.clone().normalize())
    add(key, V(a).lerp(V(b), 0.5).toArray(), [r, d.length(), r], c, q, heat)
  }
  function cyl(x: number, y: number, z: number, r: number, h: number, c: number, heat = false) {
    add(r > 0.22 ? 'shell' : 'tube', [x, y, z], [r, h, r], c, undefined, heat)
  }
  function ring(x: number, y: number, z: number, r: number, c: number, thin = false) {
    add(thin ? 'thin' : 'ring', [x, y, z], [r, r, r], c)
  }
  function pipe(ps: Pt[], r = 0.1, c = silver, flow = false) {
    const curve = rounded(ps, Math.max(r * 2, 0.19))
    if (flow) paths.push({ curve, tag: tag! })
    const geo = new T.TubeGeometry(curve, Math.max(28, Math.ceil(curve.getLength() * 6)), r, 12, false)
    const colors = new Float32Array(geo.attributes.position.count * 3)
    const color = new T.Color(c)
    for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i)
    geo.setAttribute('color', new T.BufferAttribute(colors, 3))
    if (!pipes.has(tag!)) pipes.set(tag!, [])
    pipes.get(tag!)!.push(geo)
  }
  function flange(x: number, y: number, z: number, r: number, axis: 'x' | 'y' | 'z' = 'y', c = iron) {
    const j = 'xyz'.indexOf(axis)
    for (const k of [-0.029, 0.029]) {
      const a: Pt = [x, y, z],
        b: Pt = [x, y, z]
      a[j] += k - 0.02
      b[j] += k + 0.02
      beam(a, b, r * 1.42, c, 'tube')
    }
  }
  function valve(x: number, y: number, z: number, axis: 'x' | 'z' = 'x') {
    const dx = axis === 'x' ? 0.21 : 0,
      dz = axis === 'z' ? 0.21 : 0
    for (const k of [-1, 1]) {
      beam([x + dx * k, y, z + dz * k], [x, y, z], 0.175, silver, 'valve')
      flange(x + dx * k, y, z + dz * k, 0.13, axis)
    }
    cyl(x, y + 0.125, z, 0.043, 0.25, dark)
    cyl(x, y + 0.24, z, 0.115, 0.083, signal)
    ring(x, y + 0.34, z, 0.165, signal)
    for (const a of [0, pi / 2])
      beam(
        [x - 0.17 * cos(a), y + 0.34, z - 0.17 * sin(a)],
        [x + 0.17 * cos(a), y + 0.34, z + 0.17 * sin(a)],
        0.023,
        signal,
      )
  }
  function ladder(x: number, z: number, y: number, top: number, w = 0.37, c = rail, cage = false) {
    for (const k of [-1, 1]) beam([x + (w / 2) * k, y, z], [x + (w / 2) * k, top + 0.32, z], 0.026, c)
    for (let j = y; j < top; j += 0.21) beam([x - w / 2, j, z], [x + w / 2, j, z], 0.022, c)
    if (cage) {
      for (let j = y + 1.35; j < top; j += 0.54) ring(x, j, z + 0.19, 0.307, c)
      for (const k of [-1, 0, 1])
        beam(
          [x + k * 0.267, y + 1.35, z + (k ? 0.34 : 0.5)],
          [x + k * 0.267, top, z + (k ? 0.34 : 0.5)],
          0.012,
          c,
        )
    }
  }
  function fence(a: Pt, b: Pt, h = 0.46, c = rail) {
    const dist = V(a).distanceTo(V(b)),
      n = Math.ceil(dist / 0.85)
    for (let i = 0; i <= n; i++) {
      const p = V(a).lerp(V(b), i / n)
      beam(p.toArray(), p.clone().addScaledVector(up, h).toArray(), 0.021, c)
    }
    for (const dh of [h / 2, h]) beam([a[0], a[1] + dh, a[2]], [b[0], b[1] + dh, b[2]], 0.019, c)
  }
  function walk(x: number, y: number, z: number, r: number, h = 0.42) {
    cyl(x, y, z, r, 0.115, dark)
    cyl(x, y + 0.073, z, r, 0.045, iron)
    ring(x, y + 0.05, z, r, rail, true)
    for (const dy of [h * 0.56, h]) ring(x, y + 0.09 + dy, z, r - 0.04, rail, true)
    for (let i = 0; i < 14; i++) {
      const a = (2 * pi * i) / 14,
        dx = cos(a),
        dz = sin(a)
      cyl(x + (r - 0.04) * dx, y + h * 0.5 + 0.08, z + (r - 0.04) * dz, 0.018, h, rail)
      if (i % 2 === 0)
        beam(
          [x + dx * r * 0.64, y - 0.34, z + dz * r * 0.64],
          [x + dx * r * 0.96, y - 0.05, z + dz * r * 0.96],
          0.037,
          iron,
        )
    }
  }
  function pad(x: number, z: number, w: number, d: number) {
    box([x, 0.05, z], [w, 0.18, d], 0x232e37)
    box([x, 0.16, z], [w - 0.06, 0.12, d - 0.06], 0x66707a)
  }
  // Connected steel skid and perimeter markings.
  box([0, -0.23, 0], [17.4, 0.44, 9.2], 0x222b33)
  box([0, -0.014, 0], [17.36, 0.06, 9.16], 0x46515b)
  for (const k of [-1, 1]) {
    box([0, 0.024, 4.48 * k], [17.2, 0.016, 0.045], 0xc4c8bb)
    box([8.58 * k, 0.024, 0], [0.045, 0.016, 8.97], 0xc4c8bb)
    for (let i = -8; i <= 8; i += 0.38)
      box([i, -0.19, 4.612 * k], [0.18, 0.12, 0.025], Math.abs(i) > 6.6 ? rail : iron)
    for (let i = -4; i <= 4; i += 1.12) box([8.712 * k, -0.195, i], [0.025, 0.135, 0.43], iron)
  }
  for (let i = -8; i < 9; i += 2) box([i, 0.019, 0], [0.014, 0.009, 9.03], dark)
  for (let z = -4; z < 5; z += 2) box([0, 0.019, z], [17.2, 0.009, 0.014], dark)

  // Atmospheric tower, access platforms, shell courses, gauge nozzles.
  tag = 'C-101'
  function tower(x: number, z: number, R: number, H: number, floors: number[]) {
    pad(x, z, 2.9 * R, 2.9 * R)
    cyl(x, 0.65, z, 1.12 * R, 0.9, dark)
    cyl(x, 0.35, z, 1.23 * R, 0.15, silver)
    cyl(x, 1.06, z, 1.08 * R, 0.13, iron)
    const m = R > 0.75 ? 12 : 7
    for (let j = 0; j < m; j++) {
      const h = (H - 1) / m,
        y = 1 + h * (j + 0.5)
      cyl(x, y, z, R, h + 0.003, j % 2 ? 0xcdd5d9 : 0xd9dfe1, true)
      ring(x, 1 + h * j, z, R + 0.002, iron, true)
    }
    add('dome', [x, H, z], [R, R * 0.52, R], light, undefined, true)
    for (const y of [1.36, H - 0.28]) {
      cyl(x, y, z, R + 0.008, 0.31 * R, orange)
      ring(x, y + 0.19 * R, z, R + 0.012, silver, true)
    }
    for (const y of floors) walk(x, y, z, R + 0.38, 0.44)
    const lx = x + 0.44 * R,
      lz = z + 0.99 * R
    ladder(lx, lz, 0.27, H + 0.11, 0.33, rail, true)
    for (let i = 0; i < floors.length; i++) {
      const y = floors[i] - 0.71
      beam([x - 0.3 * R, y, z + 0.8 * R], [x - 0.3 * R, y, z + R + 0.1], 0.16 * R, dark)
      beam([x - 0.3 * R, y, z + R + 0.1], [x - 0.3 * R, y, z + R + 0.16], 0.21 * R, silver)
      beam([x - 0.3 * R, y, z + R + 0.16], [x - 0.3 * R, y, z + R + 0.17], 0.151 * R, iron)
    }
    for (const dx of [-0.72, -0.86]) {
      const dz = Math.sqrt(1 - dx * dx)
      cyl(x + dx * (R + 0.08), H / 2 + 0.25, z + dz * (R + 0.08), 0.036, H - 0.48, silver)
    }
    cyl(x, H + 0.37 * R, z, 0.26 * R, 0.5 * R, iron)
    flange(x, H + 0.63 * R, z, 0.18 * R)
  }
  tower(-0.72, -0.95, 1.02, 10.6, [2.15, 4.12, 6.17, 8.21, 10.27])
  tower(2.0, -1.83, 0.55, 6.55, [1.78, 4.12, 6.32])
  pipe(
    [
      [2, 6.82, -1.83],
      [2, 7.1, -1.83],
      [0.65, 7.1, -1.83],
      [0.65, 7.1, -0.95],
      [-0.1, 7.1, -0.95],
    ],
    0.105,
    silver,
    true,
  )
  pipe(
    [
      [-0.72, 11.14, -0.95],
      [-0.72, 11.72, -0.95],
      [0.84, 11.72, -0.95],
      [0.84, 5.47, -0.95],
      [1.95, 5.47, -0.95],
      [1.95, 5.47, -1.83],
    ],
    0.146,
    light,
    true,
  )
  for (const y of [5.94, 7.8, 9.7, 11.21]) flange(0.84, y, -0.95, 0.15)
  // Side draws run to a low pipe rack.
  for (let i = 0; i < 4; i++) {
    const dx = 0.95 + 0.26 * i,
      z = 0.61 + 0.28 * i,
      y = 2.91 + 2.05 * i
    pipe(
      [
        [-0.72, y, -0.47],
        [-0.72, y, z],
        [dx, y, z],
        [dx, 0.56, z],
        [dx, 0.56, 3.2 + i * 0.29],
        [8.42, 0.56, 3.2 + i * 0.29],
      ],
      0.094,
      [silver, 0xa6adb4, 0xe39245, light][i],
      i === 1,
    )
    for (let j = 1.4; j < y; j += 2.1) flange(dx, j, z, 0.099)
    for (const x of [3.5, 5.7, 7.8]) flange(x, 0.56, 3.2 + i * 0.29, 0.095, 'x')
  }
  for (const x of [2.35, 4.52, 6.6, 8.23]) box([x, 0.235, 3.62], [0.15, 0.47, 1.34], iron)
  // Feed tank with roof, manholes, sight glass and caged access.
  tag = 'TK-101'
  const tx = -6.35,
    tz = 1.93
  pad(tx, tz, 3.93, 4.01)
  cyl(tx, 1.61, tz, 1.78, 2.74, light, true)
  cyl(tx, 0.33, tz, 1.825, 0.16, iron)
  for (const y of [0.64, 1.1, 1.59, 2.08, 2.57, 2.96]) ring(tx, y, tz, 1.78, silver, true)
  cyl(tx, 2.58, tz, 1.787, 0.3, orange)
  add('cone', [tx, 3.09, tz], [1.775, 0.26, 1.775], silver)
  cyl(tx, 3.21, tz, 0.624, 0.038, light)
  cyl(tx, 3.32, tz, 0.27, 0.17, dark)
  cyl(tx, 3.42, tz, 0.31, 0.06, silver)
  for (const y of [3, 3.23, 3.47]) ring(tx, y, tz, 1.735, rail, true)
  for (let i = 0; i < 20; i++)
    cyl(tx + 1.735 * sin((pi * i) / 10), 3.23, tz + 1.735 * cos((pi * i) / 10), 0.019, 0.46, rail)
  ladder(tx + 0.65, tz + 1.71, 0.28, 3.17, 0.36, iron, true)
  box([tx - 0.4, 1.62, tz + 1.762], [0.16, 2.23, 0.065], dark)
  const level = new T.Mesh(new T.BoxGeometry(0.078, 1, 0.035), new T.MeshBasicMaterial({ color: lime }))
  level.position.set(tx - 0.4, 0.6, tz + 1.81)
  root.add(level)
  pipe(
    [
      [-8.68, 0.64, -0.06],
      [-8.11, 0.64, -0.06],
      [-8.11, 3.7, -0.06],
      [tx, 3.7, -0.06],
      [tx, 3.7, tz],
      [tx, 3.28, tz],
    ],
    0.123,
    silver,
    true,
  )
  // Fired heater and banded stack.
  tag = 'H-101'
  const hx = -5.2,
    hz = -2.54
  pad(hx, hz, 3.49, 2.95)
  for (const a of [-1, 1])
    for (const b of [-1, 1]) box([hx + 1.4 * a, 0.55, hz + 1.2 * b], [0.24, 0.8, 0.24], iron)
  box([hx, 2.32, hz], [3.14, 3, 2.54], 0x77828c, 0, true)
  for (let j = 0; j < 8; j++) {
    box([hx - 1.47 + 0.42 * j, 2.29, hz + 1.28], [0.05, 2.95, 0.075], iron)
    box([hx + 1.59, 2.29, hz - 1.19 + 0.34 * j], [0.09, 2.95, 0.054], iron)
  }
  for (const y of [0.86, 2.28, 3.77]) box([hx, y, hz], [3.29, 0.128, 2.71], dark)
  for (let j = 0; j < 4; j++) {
    box([hx - 1.2 + j * 0.8, 1.63, hz + 1.32], [0.54, 0.44, 0.08], dark)
    box([hx - 1.2 + j * 0.8, 1.63, hz + 1.37], [0.41, 0.25, 0.04], orange)
  }
  box([hx, 3.98, hz], [3.48, 0.18, 3.04], dark)
  for (const k of [-1, 1]) {
    fence([hx + 1.69 * k, 4, hz - 1.47], [hx + 1.69 * k, 4, hz + 1.47])
    fence([hx - 1.69, 4, hz + 1.47 * k], [hx + 1.69, 4, hz + 1.47 * k])
  }
  ladder(hx - 1.17, hz + 1.52, 0.25, 4.15)
  add('cone', [hx, 4.52, hz], [1.24, 0.87, 1.24], iron)
  cyl(hx, 6.51, hz, 0.42, 3.28, silver, true)
  for (const y of [7.09, 7.9]) cyl(hx, y, hz, 0.426, 0.39, signal)
  for (const y of [5, 5.77, 6.53, 8.16]) ring(hx, y, hz, 0.428, dark)
  cyl(hx, 8.157, hz, 0.38, 0.034, black)
  walk(hx, 5.74, hz, 0.8, 0.37)
  ladder(hx, hz + 0.5, 4.14, 5.74, 0.28)
  for (const dx of [-1, 1])
    pipe(
      [
        [hx + dx, 3.88, hz + 0.8],
        [hx + dx, 4.73, hz + 0.8],
        [hx + dx * 0.38, 4.73, hz + 0.8],
        [hx + dx * 0.38, 3.8, hz + 0.8],
      ],
      0.084,
      silver,
    )
  pipe(
    [
      [hx + 1, 1.3, hz],
      [-2.46, 1.3, hz],
      [-2.46, 3.31, hz],
      [-2.46, 3.31, -0.95],
      [-1.62, 3.31, -0.95],
    ],
    0.158,
    orange,
    true,
  )
  flange(-2.46, 2.2, hz, 0.163)
  // Twin feed pump sets.
  tag = 'P-101'
  pad(-2.07, 2.44, 3.46, 3.29)
  for (const z of [1.64, 3.17]) {
    box([-2.09, 0.354, z], [2.79, 0.21, 1.03], dark)
    box([-1.7, 0.488, z], [1.32, 0.19, 0.63], iron)
    beam([-2.13, 0.84, z], [-0.91, 0.84, z], 0.38, blue, 'shell', true)
    for (let j = 0; j < 12; j++)
      beam([-2.09 + 0.09 * j, 0.84, z], [-2.055 + 0.09 * j, 0.84, z], 0.423, blue, 'shell')
    beam([-0.95, 0.84, z], [-0.84, 0.84, z], 0.348, iron, 'shell')
    box([-1.58, 1.26, z], [0.52, 0.19, 0.42], blue)
    beam([-2.66, 0.84, z], [-2.17, 0.84, z], 0.19, rail)
    beam([-3.09, 0.84, z], [-2.59, 0.84, z], 0.438, 0x2986ae, 'shell', true)
    beam([-3.14, 0.84, z], [-3.055, 0.84, z], 0.382, iron, 'shell')
    box([-2.83, 0.56, z], [0.34, 0.32, 0.59], blue)
    pipe(
      [
        [-2.88, 0.97, z],
        [-2.88, 1.73, z],
        [-3.47, 1.73, z],
        [-3.47, 1.73, -0.37],
      ],
      0.125,
      silver,
      true,
    )
    flange(-2.88, 1.41, z, 0.135)
    pipe(
      [
        [-4.19, 0.84, z],
        [-3.13, 0.84, z],
      ],
      0.131,
      silver,
      true,
    )
    valve(-3.72, 0.84, z)
  }
  pipe(
    [
      [-5.04, 0.84, 1.64],
      [-4.19, 0.84, 1.64],
      [-4.19, 0.84, 3.18],
      [-3.99, 0.84, 3.18],
    ],
    0.135,
    silver,
    true,
  )
  pipe(
    [
      [-3.47, 1.73, -0.37],
      [-3.47, 3.03, -0.37],
      [-4.6, 3.03, -0.37],
      [-4.6, 3.03, -1.5],
    ],
    0.128,
    light,
    true,
  )

  // Raised air condenser with two fan decks.
  tag = 'E-101'
  const ex = 5.61,
    ez = -2.41
  pad(ex, ez, 4.44, 2.97)
  for (const k of [-1, 1]) {
    for (const m of [-1, 1]) {
      box([ex + k * 1.94, 2.03, ez + m * 1.17], [0.18, 3.78, 0.18], iron)
      beam([ex + k * 1.94, 0.47, ez + m * 1.17], [ex + k * 1.94, 3.71, ez - m * 1.17], 0.066, silver)
      beam([ex + k * 1.94, 1.8, ez + m * 1.17], [ex + k * 0.62, 3.62, ez + m * 1.17], 0.054, iron)
    }
    box([ex, 1.74, ez + k * 1.17], [4.1, 0.16, 0.145], silver)
    fence([ex - 2.24, 4.22, ez + k * 1.39], [ex + 2.24, 4.22, ez + k * 1.39], 0.43)
    fence([ex + k * 2.24, 4.22, ez - 1.39], [ex + k * 2.24, 4.22, ez + 1.39], 0.43)
  }
  box([ex, 3.73, ez], [4.46, 0.31, 2.71], iron)
  box([ex, 4.06, ez], [4.41, 0.37, 2.64], silver, 0, true)
  for (let j = 0; j < 4; j++) box([ex, 3.92 + 0.083 * j, ez + 1.33], [4.25, 0.037, 0.05], dark)
  box([ex, 4.24, ez], [4.59, 0.085, 2.9], iron)
  ladder(ex + 1.66, ez + 1.49, 0.22, 4.27, 0.36, rail, true)
  const blade = new T.BoxGeometry(1.66, 0.035, 0.18),
    bladeMat = new T.MeshStandardMaterial({ color: iron })
  for (const x of [ex - 1.05, ex + 1.05]) {
    cyl(x, 4.33, ez, 0.99, 0.114, black)
    const fan = new T.Group()
    fan.position.set(x, 4.43, ez)
    for (let j = 0; j < 4; j++) {
      const mesh = new T.Mesh(blade, bladeMat)
      mesh.rotation.y = (j * pi) / 4
      fan.add(mesh)
    }
    root.add(fan)
    fans.push(fan)
    for (let j = 1; j <= 7; j++) ring(x, 4.5, ez, j * 0.136, silver)
    for (const a of [0, pi / 2])
      beam(
        [x - 0.98 * cos(a), 4.51, ez - 0.98 * sin(a)],
        [x + 0.98 * cos(a), 4.51, ez + 0.98 * sin(a)],
        0.024,
        silver,
      )
    cyl(x, 4.52, ez, 0.17, 0.11, orange)
  }
  pipe(
    [
      [2, 6.64, -1.83],
      [2, 7.44, -1.83],
      [3.09, 7.44, -1.83],
      [3.09, 4.04, -1.83],
      [3.65, 4.04, -1.83],
    ],
    0.142,
    light,
    true,
  )
  for (const y of [4.61, 6.64]) flange(3.09, y, -1.83, 0.144)
  for (let i = 0; i < 4; i++)
    pipe(
      [
        [3.8, 3.77, ez - 0.74 + i * 0.47],
        [3.8, 2.77, ez - 0.74 + i * 0.47],
        [7.52, 2.77, ez - 0.74 + i * 0.47],
        [7.52, 3.74, ez - 0.74 + i * 0.47],
      ],
      0.108,
      silver,
    )
  // Horizontal reflux accumulator and liquid return.
  tag = 'V-101'
  const vx = 5.38,
    vz = 1.36
  pad(vx, vz, 4.89, 2.53)
  for (const k of [-1, 1]) {
    box([vx + k * 1.28, 0.68, vz], [0.33, 0.99, 1.46], iron)
    box([vx + k * 1.28, 0.305, vz], [0.62, 0.18, 1.76], dark)
    add('dome', [vx + 2 * k, 1.62, vz], [0.51, 0.95, 0.95], light, undefined, true)
    beam([vx + 1.38 * k, 1.62, vz], [vx + 1.59 * k, 1.62, vz], 0.966, orange, 'shell')
    beam([vx + 1.96 * k, 1.62, vz], [vx + 2 * k, 1.62, vz], 0.961, iron, 'shell')
  }
  beam([vx - 2, 1.62, vz], [vx + 2, 1.62, vz], 0.95, silver, 'shell', true)
  for (const x of [vx - 0.75, vx + 0.75]) beam([x, 1.62, vz], [x + 0.036, 1.62, vz], 0.958, iron, 'shell')
  cyl(vx, 2.62, vz, 0.25, 0.29, iron)
  cyl(vx, 2.78, vz, 0.32, 0.07, light)
  pipe(
    [
      [7.7, 3.89, ez],
      [8.08, 3.89, ez],
      [8.08, 3, ez],
      [8.08, 3, vz],
      [vx + 1.12, 3, vz],
      [vx + 1.12, 2.45, vz],
    ],
    0.124,
    silver,
    true,
  )
  pipe(
    [
      [vx - 1.05, 2.38, vz],
      [vx - 1.05, 3.17, vz],
      [2.5, 3.17, vz],
      [2.5, 3.17, -0.13],
      [2.5, 5.74, -0.13],
      [0.22, 5.74, -0.13],
      [0.02, 5.74, -0.8],
    ],
    0.101,
    silver,
    true,
  )
  valve(3.58, 3.17, vz)
  pipe(
    [
      [vx, 0.92, vz],
      [vx, 0.49, vz],
      [vx, 0.49, 2.79],
      [8.45, 0.49, 2.79],
    ],
    0.127,
    light,
    true,
  )
  valve(7.36, 0.49, 2.79)
  // One draw per common shape, with unit IDs retained for ray picking.
  const metal = new T.MeshStandardMaterial({ metalness: 0.61, roughness: 0.295 })
  const instances = [...batches].map(([shape, parts]) => {
    const mesh = new T.InstancedMesh(geometries[shape], metal, parts.length)
    mesh.userData.parts = parts
    parts.forEach((part, i) => {
      mesh.setMatrixAt(i, part.mat)
      mesh.setColorAt(i, new T.Color(part.tint))
    })
    mesh.castShadow = mesh.receiveShadow = true
    root.add(mesh)
    return { mesh, parts }
  })
  for (const [id, segments] of pipes) {
    const mesh = new T.Mesh(
      mergeGeometries(segments),
      new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.56, roughness: 0.31 }),
    )
    mesh.userData.tag = id
    mesh.castShadow = mesh.receiveShadow = true
    root.add(mesh)
    segments.forEach((g) => g.dispose())
  }
  const shade = new T.Color()
  function paint(layer: Layer, result: Result) {
    for (const { mesh, parts } of instances) {
      parts.forEach((part, i) => {
        if (!part.heat || !part.tag) return
        const stream = result.streams[equipment[part.tag].stream]
        const stage = Math.max(0, Math.min(3, Math.floor(part.y / 2.65)))
        const t = part.tag === 'C-101' ? result.stages_k[stage] : stream.temp_k
        const v =
          layer === 'Temperature'
            ? (t - 298.15) / 365
            : layer === 'Pressure'
              ? (stream.pressure_bar - 1) / 1.1
              : stream.mass_flow_kgh / 400000
        const w = T.MathUtils.clamp(v * 4, 0, 3.999),
          j = Math.floor(w)
        if (layer === 'Standard') shade.set(part.tint)
        else shade.set(stops[j]).lerp(new T.Color(stops[j + 1]), w - j)
        mesh.setColorAt(i, shade)
      })
      mesh.instanceColor!.needsUpdate = true
    }
  }
  function dispose() {
    root.traverse((obj) => {
      if (obj instanceof T.Mesh) {
        obj.geometry.dispose()
        obj.material.dispose()
        if (obj instanceof T.InstancedMesh) obj.dispose()
      }
    })
  }
  return { root, paths, level, fans, paint, dispose }
}
