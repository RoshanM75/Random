import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { Download, Plus, Minus, Scan, Unplug, X, Boxes, Link2 } from 'lucide-react'
import { definition, kinds, output, type Kind, type Unit } from '../studio/catalog'
import { type Project, allows, freeCell } from '../studio/projects'
import { type Results } from '../studio/solver'
import { SymbolBody, half } from '../studio/Symbols'
import { convert, unit, saveFile } from '../run'
import type { Stream } from '../model/plant'

type Cell = { x: number; y: number }
type Props = {
  p: Project
  results: Results
  selected: string
  select: (id: string) => void
  update: (u: Unit) => void
  add: (k: Kind, at?: Cell) => void
  pid: boolean
  us: boolean
  library: () => void
  edit: (u: Unit) => void
}
const dx = 260,
  dy = 354,
  ink = '#dce5ec',
  cyan = '#79caf6',
  accent = '#bcfa66',
  paper = '#11171c',
  slate = '#a6b6c2',
  signal = '#f4b86c'
const center = (u: Unit) => ({ x: u.x * dx, y: u.y * dy })
const shape = (u: Unit) => definition(u.kind).shape
const column = (u: Unit) => u.lines.length === 5
const portY = (u: Unit, i: number, out: boolean) => {
  if ((u.kind === 'absorber' || u.kind === 'stripper') && !out) return i ? -40 : 40
  if (column(u)) return out ? [-76, -34, -3, 28, 55][i] : i === 0 ? 15 : -55
  const n = out ? u.lines.length : u.inputs.length
  return n > 1 ? (i ? 13 : -13) : 0
}
const tagText = (s: string, n = 22) => (s.length > n ? s.slice(0, n - 1) + '…' : s)
const fmt = (v: Stream, us: boolean) =>
  convert('feed_th', v.mass_flow_kgh / 1000, us).toFixed(1) + ' ' + unit('feed_th', us)
function Valve({ x, y, auto = false }: { x: number; y: number; auto?: boolean }) {
  return (
    <g transform={'translate(' + x + ' ' + y + ')'} stroke={ink} strokeWidth="2" fill={paper}>
      <path d="M-10 -7L10 7V-7L-10 7Z" />
      {auto && (
        <>
          <path d="M0 0V-14" />
          <path d="M-10 -14A10 8 0 0 1 10 -14Z" />
        </>
      )}
    </g>
  )
}
function Instrument({
  x,
  y,
  code,
  id,
  panel = false,
}: {
  x: number
  y: number
  code: string
  id: string
  panel?: boolean
}) {
  return (
    <g transform={'translate(' + x + ' ' + y + ')'} stroke={signal} strokeWidth="1.8" fill={paper}>
      <circle r="23" />
      {panel && <path d="M-23 0H23" />}
      <g fontSize="14" fill={signal} stroke="none" textAnchor="middle">
        <text y="-4">{code}</text>
        <text y="15">{id}</text>
      </g>
    </g>
  )
}
function Instruments({ u, index }: { u: Unit; index: number }) {
  const s = shape(u),
    h = half(s)
  if (s === 'junction') return null
  const id = (s === 'valve' && u.tag.match(/^FV-(\d{1,4})$/)?.[1]) || String(101 + index)
  const level = ['tank', 'column', 'drum', 'flash', 'reactor'].includes(s)
  const pressure = ['compressor', 'pump', 'expander', 'piston'].includes(s)
  const control =
    s === 'heater' || (s === 'exchanger' && u.kind !== 'shell_tube') || s === 'coil' || s === 'riser'
  const loop = s === 'valve'
  const code = level ? 'L' : pressure ? 'P' : loop ? 'F' : 'T'
  const tap = level ? (s === 'drum' ? -44 : -h) : loop ? -50 : 0
  const elevation = level
    ? s === 'column'
      ? -25
      : -13
    : loop || pressure
      ? 0
      : s === 'heater'
        ? -57
        : s === 'air'
          ? -26
          : s === 'coil'
            ? -26
            : s === 'riser'
              ? -54
              : -36
  const target = s === 'heater' ? -32 : s === 'coil' ? -26 : s === 'riser' ? -48 : -30
  return (
    <g>
      <g stroke={signal} strokeWidth="1.7" fill="none">
        <path d={pressure ? 'M48 0V-61H-62V-103' : 'M' + tap + ' ' + elevation + 'H-62V-103'} />
        {level && <path d={'M' + tap + ' ' + -elevation + 'H-62V' + elevation} />}
        <path strokeDasharray="7 5" d="M-39 -103H16" />
        {(control || loop) && (
          <path strokeDasharray="7 5" d={loop ? 'M39 -80V-49H0V-38' : 'M62 -103H96V-84'} />
        )}
      </g>
      <Instrument code={code + 'T'} x={-62} y={-103} id={id} />
      <Instrument code={code + 'I' + (control || loop ? 'C' : '')} x={39} y={-103} id={id} panel />
      {control && (
        <>
          <path
            d={'M154 -62H20V' + target}
            fill="none"
            stroke={cyan}
            strokeWidth="1.8"
            markerEnd="url(#direction)"
          />
          <Valve x={96} y={-62} auto />
          <text x={154} y={-74} fill={cyan} fontSize="13" textAnchor="end">
            {s === 'heater' ? 'Fuel' : 'Utility'}
          </text>
          <text x={121} y={-42} fill={signal} textAnchor="middle" fontSize="12">
            TV-{id}
          </text>
        </>
      )}
    </g>
  )
}
function StreamID({ name, x, y, active = false }: { name: string; x: number; y: number; active?: boolean }) {
  const w = Math.min(48, Math.max(35, name.length * 5 + 11))
  return (
    <g transform={'translate(' + x + ' ' + y + ')'}>
      <path
        d={
          'M-' +
          (w - 9) +
          ' -12H' +
          (w - 9) +
          'L' +
          w +
          ' 0L' +
          (w - 9) +
          ' 12H-' +
          (w - 9) +
          'L-' +
          w +
          ' 0Z'
        }
        fill={paper}
        stroke={active ? accent : cyan}
        strokeWidth="1.6"
      />
      <text
        fontSize={name.length > 8 ? 10 : 15}
        textLength={name.length > 8 ? 78 : undefined}
        lengthAdjust="spacingAndGlyphs"
        fill={active ? accent : cyan}
        y="5"
        textAnchor="middle"
      >
        {name}
      </text>
    </g>
  )
}
function sheetExtent(units: Unit[]) {
  const minX = Math.min(...units.map((u) => u.x), 39),
    minY = Math.min(...units.map((u) => u.y), 39)
  const maxX = Math.max(...units.map((u) => u.x), 0),
    maxY = Math.max(...units.map((u) => u.y), 0)
  const left = minX * dx - 160 - (minX === maxX ? 171 : 0),
    top = minY * dy - 175
  return {
    left,
    top,
    width: Math.max(810, (maxX - minX) * dx + 468),
    height: Math.max(500, (maxY - minY) * dy + 420),
  }
}
type Link = { from: Unit; i: number; to?: Unit; j: number }
function routing({ from: a, i, to: b, j }: Link, nearby: boolean) {
  const c = center(a),
    s = shape(a)
  const multi = a.lines.length > 1
  const separation =
    column(a) || a.kind === 'flash' || a.kind === 'knockout' || a.kind === 'absorber' || a.kind === 'stripper'
  const top = separation && i === 0,
    bottom = separation && i === a.lines.length - 1
  const v = s === 'column' ? 76 : s === 'drum' ? 24 : 56
  let x = c.x + half(s) - (s === 'drum' && multi ? 4 : 0),
    y = c.y + portY(a, i, true)
  if (top || bottom) {
    x = c.x
    y = c.y + (top ? -v : v)
  } else if (s === 'junction' && multi) x -= 4
  else if (s === 'exchanger' && multi) x -= 2
  const label = { x: c.x + 122, y: y - 19 }
  const endX = b
    ? center(b).x -
      half(shape(b)) +
      (b.inputs.length > 1 && shape(b) === 'junction' ? 4 : b.kind === 'shell_tube' ? 2 : 0)
    : c.x + (nearby ? 161 : 266)
  const endY = b ? center(b).y + portY(b, j, false) : y
  let path = 'M' + x + ' ' + y
  if (a.kind === 'drum' && i === 1 && b && column(b)) {
    x = c.x + 31
    y = c.y + 23
    const ty = c.y + 161
    path =
      'M' +
      x +
      ' ' +
      y +
      'v20H' +
      (c.x + 120) +
      'V' +
      ty +
      'H' +
      (center(b).x + 66) +
      'V' +
      endY +
      'H' +
      (center(b).x + 24)
    return { path, x, y, label: { x: c.x - dx, y: ty - 20 }, outX: x, outY: y, back: true }
  }
  if (top && b && b.y === a.y - 1 && b.x === a.x + 1) {
    path += 'V' + endY + 'H' + endX
    return { path, x, y, label: { x: c.x + 116, y: endY - 22 }, outX: x, outY: y, back: false }
  }
  let outX = x + 20,
    outY = y
  if (top || bottom) {
    outX = x + 48
    outY = y + (top ? -16 : 16)
    path += 'V' + outY
    label.y = outY
    if (bottom) {
      path += 'h51v-30'
      label.y -= 30
    }
  } else if (multi) label.y = y
  if (!b) path += 'H' + endX
  else if (b.x === a.x + 1) {
    const mid = c.x + 171 + i * 6
    path += 'H' + mid + 'V' + endY + 'H' + endX
  } else {
    const midY = c.y + (b.y > a.y ? 1 : -1) * (143 + 5 * i)
    path +=
      'H' + (c.x + 171 + i * 6) + 'V' + midY + 'H' + (center(b).x - 92 - 6 * j) + 'V' + endY + 'H' + endX
  }
  return { path, x, y, label, outX, outY, back: false }
}
// Include complete, unabridged line data on the exported sheet. Use text nodes for project data.
function includeSchedule(
  svg: SVGSVGElement,
  links: Link[],
  results: Results,
  pid: boolean,
  extent: ReturnType<typeof sheetExtent>,
) {
  const { left, top, width, height } = extent
  const ns = 'http://www.w3.org/2000/svg'
  const w = Math.max(width, 1320),
    h = height + 94 + links.length * 32
  const origin = left - (w - width) / 2
  const backdrop = document.createElementNS(ns, 'rect')
  for (const [key, value] of Object.entries({ x: origin, y: top, width: w, height: h, fill: paper }))
    backdrop.setAttribute(key, String(value))
  svg.prepend(backdrop)
  svg.setAttribute('width', String(w))
  svg.setAttribute('height', String(h))
  svg.setAttribute('viewBox', [origin, top, w, h].join(' '))
  function row(i: number, cells: string[]) {
    const starts = pid ? [0, 149, 298, 447, 854] : [0, 149, 298, 447, 854, 1007, 1120, 1220]
    const y = top + height + 70 + i * 32
    cells.forEach((value, j) => {
      const node = document.createElementNS(ns, 'text')
      node.setAttribute('x', String(origin + 25 + starts[j]))
      node.setAttribute('y', String(y))
      node.setAttribute('font-size', '15')
      node.setAttribute('fill', i <= 0 ? accent : j ? ink : cyan)
      if (value.length > 13) {
        node.setAttribute(
          'textLength',
          String(Math.min(value.length * 8.5, (starts[j + 1] ?? 1280) - starts[j] - 14)),
        )
        node.setAttribute('lengthAdjust', 'spacingAndGlyphs')
      }
      node.textContent = value
      svg.append(node)
    })
  }
  row(-1, [pid ? 'LINE LIST' : 'PROCESS STREAMS'])
  row(0, [
    'Stream',
    'Source',
    'Destination',
    'Service',
    ...(pid ? ['Piping specification'] : ['Flow (kg/h)', 'T (°C)', 'P (bar a)', 'Vapor']),
  ])
  links.forEach(({ from, i, to }, index) => {
    const l = from.lines[i],
      s = results[from.id].outputs[i]
    row(index + 1, [
      l.tag,
      from.tag,
      to?.tag ?? 'Outlet',
      l.service,
      ...(pid
        ? [l.spec]
        : s
          ? [
              s.mass_flow_kgh.toFixed(2),
              (s.temp_k - 273.15).toFixed(1),
              s.pressure_bar.toFixed(3),
              s.vapor_fraction.toFixed(3),
            ]
          : ['Unresolved']),
    ])
  })
}
export function Diagram({ p, results, selected, select, update, add, pid, us, library, edit }: Props) {
  const svg = useRef<SVGSVGElement>(null)
  const [zoom, scale] = useState(1),
    [pan, move] = useState({ x: 0, y: 0 })
  const [source, start] = useState(''),
    [line, inspect] = useState(''),
    [msg, explain] = useState('')
  const drag = useRef<{ from: Cell; pan: Cell; u?: Unit } | null>(null)
  const [preview, ghost] = useState<Cell | null>(null)
  const { units } = p
  const { left, top, width, height } = sheetExtent(units)
  const fit = () => {
    move({ x: 0, y: 0 })
    scale(1)
  }
  function magnify(factor: number, around?: Cell) {
    const next = Math.min(30, Math.max(0.45, zoom * factor))
    if (around) {
      const dx = around.x - left - width / 2 - pan.x,
        dy = around.y - top - height / 2 - pan.y
      move({ x: pan.x + dx * (1 - zoom / next), y: pan.y + dy * (1 - zoom / next) })
    }
    scale(next)
  }
  function focusUnit(u: Unit) {
    const c = center(u)
    move({ x: c.x - left - width / 2, y: c.y - top - height / 2 })
    const canvas = svg.current!
    const scaleFactor = Math.min(canvas.clientWidth / width, canvas.clientHeight / height)
    scale(
      Math.max(
        1,
        Math.min(30, canvas.clientHeight / (scaleFactor * 350), canvas.clientWidth / (scaleFactor * 468)),
      ),
    )
  }
  useEffect(() => {
    fit()
    start('')
    inspect('')
    explain('')
  }, [units.length, p.id])
  const point = (x: number, y: number) => {
    const m = svg.current!.getScreenCTM()!.inverse()
    return new DOMPoint(x, y).matrixTransform(m)
  }
  const cell = (x: number, y: number) => {
    const pt = point(x, y)
    return { x: Math.round(pt.x / dx), y: Math.round(pt.y / dy) }
  }
  function down(e: ReactPointerEvent, u?: Unit) {
    if (e.button !== 0) return
    e.stopPropagation()
    if (u) select(u.id)
    if (u && p.live) return
    svg.current!.setPointerCapture(e.pointerId)
    drag.current = { from: { x: e.clientX, y: e.clientY }, pan, u }
  }
  function motion(e: ReactPointerEvent) {
    const d = drag.current
    if (!d) return
    const a = point(d.from.x, d.from.y),
      b = point(e.clientX, e.clientY)
    if (d.u) {
      if (Math.hypot(e.clientX - d.from.x, e.clientY - d.from.y) > 8)
        ghost(
          freeCell(
            units.filter((x) => x.id !== d.u!.id),
            d.u.x + (b.x - a.x) / dx,
            d.u.y + (b.y - a.y) / dy,
          ),
        )
    } else move({ x: d.pan.x + a.x - b.x, y: d.pan.y + a.y - b.y })
  }
  function release() {
    const u = drag.current?.u
    if (u && preview) {
      update({ ...u, ...preview })
      fit()
    }
    drag.current = null
    ghost(null)
  }
  function connect(u: Unit, j: number) {
    if (!source) {
      select(u.id)
      explain('Select a green outlet first, then the inlet.')
      return
    }
    if (!allows(units, source, u.id, j)) {
      explain('This connection would create a recycle or reuse an outlet.')
      return
    }
    update({ ...u, inputs: u.inputs.map((v, i) => (i === j ? source : v)) })
    start('')
    explain('')
  }
  const links: Link[] = units.flatMap((a) =>
    a.lines.map((_, i) => {
      const to = units.find((u) => u.inputs.includes(output(a, i)))
      return { from: a, i, to, j: to?.inputs.indexOf(output(a, i)) ?? 0 }
    }),
  )
  const active = links.find((l) => output(l.from, l.i) === line)
  const activeStream = active && results[active.from.id].outputs[active.i]
  const port = active?.from.lines[active.i]
  const operation = (id: string) => {
    start('')
    explain('')
    inspect(id)
  }
  function download() {
    const copy = svg.current!.cloneNode(true) as SVGSVGElement
    copy.querySelectorAll('[data-editor]').forEach((n) => n.remove())
    copy.querySelectorAll('[role=button]').forEach((node) => {
      for (const attr of ['style', 'role', 'tabindex']) node.removeAttribute(attr)
    })
    includeSchedule(copy, links, results, pid, { left, top, width, height })
    saveFile(
      p.name.replace(/[^A-Za-z0-9_-]/g, '_') + (pid ? '-PID.svg' : '-PFD.svg'),
      new XMLSerializer().serializeToString(copy),
    )
  }
  function drop(e: React.DragEvent) {
    e.preventDefault()
    const k = e.dataTransfer.getData('application/x-flux-unit') as Kind
    if (kinds.includes(k)) add(k, units.length ? cell(e.clientX, e.clientY) : undefined)
  }
  function marker(x: number, y: number, name: string, cb: () => void, chosen = false, input = false) {
    return (
      <g
        data-editor=""
        role="button"
        aria-label={name}
        tabIndex={0}
        style={{ cursor: 'pointer' }}
        transform={'translate(' + x + ' ' + y + ')'}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={cb}
        onKeyDown={(e) => {
          if (e.key === 'Enter') cb()
        }}
      >
        <title>{name}</title>
        <circle r="14" fill="transparent" />
        <circle
          r={chosen ? 10 : 7}
          fill={chosen ? accent : paper}
          stroke={input ? cyan : accent}
          strokeWidth="2.5"
        />
        <path d="M-4 0H4M0 -4V4" stroke={chosen ? paper : input ? cyan : accent} strokeWidth="1.7" />
      </g>
    )
  }
  return (
    <div className="drawing" onDragOver={(e) => e.preventDefault()} onDrop={drop}>
      {!units.length ? (
        <div className="empty-sheet">
          <Boxes />
          <h2>Start with a feed</h2>
          <p>Drop equipment here or choose a unit from the library.</p>
          <button className="primary" onClick={() => add('tank')}>
            <Plus />
            Add feed tank
          </button>
          <button className="text" onClick={library}>
            Browse all units
          </button>
        </div>
      ) : (
        <>
          <svg
            className="diagram"
            ref={svg}
            role="group"
            aria-label={pid ? 'Piping and instrumentation diagram' : 'Process flow diagram'}
            viewBox={[
              left + (width / 2) * (1 - 1 / zoom) + pan.x,
              top + (height / 2) * (1 - 1 / zoom) + pan.y,
              width / zoom,
              height / zoom,
            ].join(' ')}
            onPointerDown={(e) => down(e)}
            onPointerMove={motion}
            onPointerUp={release}
            onPointerCancel={() => {
              drag.current = null
              ghost(null)
            }}
            onWheel={(e) => magnify(e.deltaY < 0 ? 1.12 : 0.9, point(e.clientX, e.clientY))}
            fontFamily="Arial, sans-serif"
            fontSize={17}
            fill={ink}
          >
            <defs>
              <marker
                id="direction"
                viewBox="0 0 10 10"
                refX="9.6"
                refY="5"
                markerWidth="5"
                markerHeight="5"
                orient="auto-start-reverse"
              >
                <path d="M0 0L10 5L0 10Z" fill={ink} />
              </marker>
              <pattern id="dotPaper" width="22" height="22" patternUnits="userSpaceOnUse">
                <circle cx="2" cy="2" r=".85" fill="#30404c" />
              </pattern>
            </defs>
            <rect x={left} y={top} width={width} height={height} fill={paper} />
            <rect
              x={left + 5}
              y={top + 5}
              width={width - 10}
              height={height - 10}
              fill="url(#dotPaper)"
              stroke="#364452"
              strokeWidth="1.5"
            />
            <g transform={'translate(' + (left + 5) + ' ' + (top + height - 79) + ')'}>
              <path d={'M0 0H' + (width - 10) + 'M' + (width - 351) + ' 0V74'} stroke="#425362" fill="none" />
              <text x="20" y="29" fontWeight="bold" fontSize="19">
                {pid ? 'P&ID' : 'PFD'} · {tagText(p.name, 35)}
              </text>
              <text x="20" y="55" fontSize="15" fill={slate}>
                {pid
                  ? 'Solid · Process      Dashed · Signal      ⊖ Panel      ○ Field'
                  : 'Arrow · Flow direction      Hexagon · Stream ID'}
              </text>
              <text x={width - 332} y={30} fontWeight="bold">
                {pid ? 'PIPING & INSTRUMENTATION' : 'PROCESS FLOW DIAGRAM'}
              </text>
              <text x={width - 332} y={55} fill={slate} fontSize="15">
                {pid ? 'PID' : 'PFD'}-001 · Training only · NTS
              </text>
            </g>
            {p.live && (
              <g transform={'translate(-103 -87)'}>
                <rect width="620" height="192" rx="2" fill="#151e25" stroke="#364958" />
                <text x="20" y="32" fill={cyan} fontWeight="bold" fontSize="18">
                  {pid ? 'INSTRUMENT INDEX' : 'KEY STREAMS'}
                </text>
                <path d="M0 47H620" stroke="#364958" />
                {pid
                  ? units.map((u, i) => (
                      <g
                        key={u.id}
                        transform={
                          'translate(' + (i % 2 ? 320 : 20) + ' ' + (81 + Math.floor(i / 2) * 39) + ')'
                        }
                      >
                        <text fontSize="16" fill={signal}>
                          {['LT / LI', 'PT / PI', 'TT / TIC', 'LT / LI', 'TT / TIC', 'LT / LI'][i]}-{101 + i}
                        </text>
                        <text x="160">{u.tag}</text>
                      </g>
                    ))
                  : [units[0], units[2], units[3], units[5]].map((u, i) => {
                      const s = results[u.id].outputs[0]
                      return (
                        <g key={u.id} transform={'translate(20 ' + (75 + i * 31) + ')'}>
                          <text fill={cyan}>{u.lines[0].tag}</text>
                          <text x="78">{tagText(u.lines[0].service, 18)}</text>
                          <text x="260">{fmt(s, us)}</text>
                          <text x="385">
                            {convert('inlet_c', s.temp_k - 273.15, us).toFixed(1)} {unit('inlet_c', us)}
                          </text>
                          <text x="477">
                            {convert('pressure_bar', s.pressure_bar, us).toFixed(2)}{' '}
                            {unit('pressure_bar', us)}
                          </text>
                        </g>
                      )
                    })}
              </g>
            )}
            {links.map(({ from: a, i, to: b, j }) => {
              const nearby = units.some((u) => u.y === a.y && u.x === a.x + 1)
              const key = output(a, i),
                route = routing({ from: a, i, to: b, j }, nearby),
                l = a.lines[i]
              const { x, y, label, path, back } = route
              const multi = a.lines.length > 1
              const st = results[a.id].outputs[i]
              const near =
                multi &&
                !back &&
                !(i === 0 && b && b.y === a.y - 1 && b.x === a.x + 1 && route.x === center(a).x)
              return (
                <g key={key}>
                  <path d={path} fill="none" stroke={paper} strokeWidth="8" />
                  <path
                    d={path}
                    fill="none"
                    stroke={key === line ? accent : ink}
                    strokeWidth="2.6"
                    markerEnd="url(#direction)"
                  />
                  {pid && !multi && <Valve x={x + 37} y={y} />}
                  <g
                    style={{ cursor: 'pointer' }}
                    aria-label={'Inspect ' + l.tag}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') operation(key)
                    }}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => operation(key)}
                  >
                    <title>
                      {l.tag} · {l.service} · {l.spec}
                    </title>
                    <path d={path} fill="none" stroke="transparent" strokeWidth="15" />
                    {near ? (
                      <>
                        <StreamID name={l.tag} x={label.x - 8} y={label.y} active={key === line} />
                        {!b && !nearby && (
                          <text
                            x={label.x + 35}
                            y={label.y + 5}
                            fontSize="15"
                            stroke={paper}
                            strokeWidth="5"
                            paintOrder="stroke"
                            fill={ink}
                          >
                            {tagText(l.service, 12)}
                          </text>
                        )}
                      </>
                    ) : (
                      <>
                        <StreamID name={l.tag} {...label} active={key === line} />
                        <text
                          x={label.x}
                          y={label.y + 43}
                          fontSize={pid ? 13 : 15}
                          textAnchor="middle"
                          stroke={paper}
                          strokeWidth="4"
                          paintOrder="stroke"
                          fill={pid ? slate : cyan}
                        >
                          {pid ? tagText(l.spec, 22) : st ? fmt(st, us) : 'Pending'}
                        </text>
                      </>
                    )}
                    {!b && !multi && !nearby && (
                      <text x={label.x} y={y + 48} fill={slate} fontSize="15" textAnchor="middle">
                        {tagText(l.service, 20)}
                      </text>
                    )}
                  </g>
                  {!b &&
                    !p.live &&
                    marker(
                      route.outX,
                      route.outY,
                      'Connect from ' + l.tag,
                      () => {
                        start(source === key ? '' : key)
                        inspect('')
                        explain('')
                      },
                      source === key,
                    )}
                  {back && pid && <Valve x={x - 135} y={y + 138} />}
                </g>
              )
            })}
            {units.map((u, index) => {
              const c = center(u),
                s = shape(u),
                h = half(s)
              const error = results[u.id].error
              const color = u.id === selected ? accent : error ? '#ffb77a' : ink
              return (
                <g key={u.id} transform={'translate(' + c.x + ' ' + c.y + ')'}>
                  {pid && <Instruments u={u} index={index} />}
                  <g
                    aria-label={u.tag + ' ' + u.name}
                    role="button"
                    tabIndex={0}
                    style={{ cursor: p.live ? 'pointer' : 'grab' }}
                    onDoubleClick={() => focusUnit(u)}
                    onPointerDown={(e) => down(e, u)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') select(u.id)
                    }}
                  >
                    <title>
                      {u.tag} · {u.name}
                    </title>
                    <g fill={paper} stroke={color} strokeWidth="2.9" strokeLinejoin="round">
                      <SymbolBody shape={s} />
                    </g>
                    <rect x={-h} y={-40} width={h * 2} height={80} fill="transparent" />
                    <text
                      y={s === 'column' ? 119 : s === 'flash' ? 99 : 84}
                      fontSize="20"
                      fontWeight="bold"
                      fill={color}
                      textAnchor="middle"
                    >
                      {u.tag}
                    </text>
                    <text
                      y={s === 'column' ? 142 : s === 'flash' ? 122 : 107}
                      fontSize="17"
                      textAnchor="middle"
                    >
                      {tagText(u.name, 24)}
                    </text>
                  </g>
                  {u.inputs.map((v, j) =>
                    v ? null : (
                      <g key={j}>
                        <path
                          d={'M-76 ' + portY(u, j, false) + 'H-' + h}
                          stroke={cyan}
                          strokeWidth={2}
                          strokeDasharray="5 4"
                          markerEnd="url(#direction)"
                        />
                        {marker(
                          -78,
                          portY(u, j, false),
                          'Connect to ' + u.tag + ' ' + definition(u.kind).ins[j],
                          () => connect(u, j),
                          !!source,
                          true,
                        )}
                      </g>
                    ),
                  )}
                </g>
              )
            })}
            {preview && (
              <rect
                data-editor=""
                x={preview.x * dx - 75}
                y={preview.y * dy - 80}
                width="150"
                height="185"
                fill="#bcfa6611"
                stroke={accent}
                strokeDasharray="7 5"
              />
            )}
          </svg>
          <div className="sheet-tools floating">
            <button aria-label="Zoom out" onClick={() => magnify(1 / 1.32)}>
              <Minus />
            </button>
            <button aria-label="Fit view" onClick={fit}>
              <Scan />
            </button>
            <button aria-label="Zoom in" onClick={() => magnify(1.32)}>
              <Plus />
            </button>
            {selected && (
              <button
                aria-label="Focus selected unit"
                title="Zoom to selection"
                onClick={() => {
                  const u = units.find((u) => u.id === selected)
                  if (u) focusUnit(u)
                }}
              >
                <Boxes />
              </button>
            )}
            <button aria-label="Download drawing" title="Download SVG" onClick={download}>
              <Download />
            </button>
          </div>
          {active && port && (
            <div className="line-pop floating">
              <div className="row">
                <h3>
                  {port.tag} · {port.service}
                </h3>
                <button className="icon" onClick={() => inspect('')}>
                  <X size={16} />
                </button>
              </div>
              <p>
                {active.from.tag} → {active.to?.tag ?? 'Product'} · {port.spec}
              </p>
              {activeStream && (
                <p>
                  {fmt(activeStream, us)} · {convert('inlet_c', activeStream.temp_k - 273.15, us).toFixed(1)}{' '}
                  {unit('inlet_c', us)} · {convert('pressure_bar', activeStream.pressure_bar, us).toFixed(2)}{' '}
                  {unit('pressure_bar', us)}
                </p>
              )}
              <div className="row">
                <button className="text" onClick={() => edit(active.from)}>
                  Edit line
                </button>
                {active.to && !p.live && (
                  <button
                    onClick={() => {
                      const u = active.to!
                      update({ ...u, inputs: u.inputs.map((v) => (v === line ? null : v)) })
                      inspect('')
                    }}
                  >
                    <Unplug size={14} />
                    Disconnect
                  </button>
                )}
              </div>
            </div>
          )}
          {(source || msg) && (
            <button
              className="connect-hint floating"
              onClick={() => {
                start('')
                explain('')
              }}
            >
              <Link2 size={15} />
              {msg || 'Select a blue inlet to connect'}
              <X size={13} />
            </button>
          )}
        </>
      )}
    </div>
  )
}
