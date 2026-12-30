import { useEffect, useRef, useState, type ReactNode, type CSSProperties } from 'react'
import {
  ChevronDown,
  Check,
  SlidersHorizontal,
  RotateCcw,
  PanelRightClose,
  ChartPie,
  Gauge,
  ArrowUpRight,
  Activity,
  TrendingUp,
  Thermometer,
  Flame,
  Droplets,
} from 'lucide-react'
import { baseline, bounds, keys, cuts, type Settings, type Result, type Key } from './model/plant'
import {
  convert,
  fromDisplay,
  precision,
  unit,
  fieldNames,
  heat,
  presets,
  type Run,
  type Reading,
} from './run'
import { equipment, tags, type Tag, duty } from './units'

export function Menu({
  label,
  children,
  items,
  value,
  action,
  cls = '',
}: {
  label: string
  children: ReactNode
  items: Record<string, ReactNode>
  value?: string
  action: (v: string) => void
  cls?: string
}) {
  const [open, set] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) set(false)
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') set(false)
    }
    window.addEventListener('pointerdown', close)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('pointerdown', close)
      window.removeEventListener('keydown', key)
    }
  }, [open])
  return (
    <div className={'menu ' + cls} ref={ref}>
      <button aria-label={label} type="button" aria-expanded={open} title={label} onClick={() => set(!open)}>
        {children}
        <ChevronDown size={15} className="chevron" />
      </button>
      {open && (
        <div className="choices">
          {Object.entries(items).map(([key, v]) => (
            <button
              key={key}
              className={value === key ? 'picked' : ''}
              onClick={() => {
                action(key)
                set(false)
              }}
            >
              {v}
              {value === key && <Check size={15} />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
export const colors = ['#b9f66b', '#5ed8cf', '#69a7ff', '#ad8af7', '#ffad68']
export function Slider({
  id,
  s,
  change,
  us,
}: {
  id: Key
  s: Settings
  change: (n: number) => void
  us: boolean
}) {
  const [lo, hi, step] = bounds[id]
  const v = s[id]
  const [draft, set] = useState<string | null>(null)
  const value = convert(id, v, us).toFixed(precision(id, us))
  return (
    <div className="slider">
      <div className="row">
        <label htmlFor={id}>{fieldNames[id]}</label>
        <div className="number">
          <input
            type="text"
            inputMode="decimal"
            aria-label={fieldNames[id] + ' value'}
            value={draft ?? value}
            style={{ width: (draft ?? value).length + 1 + 'ch' }}
            onFocus={(e) => e.target.select()}
            onChange={(e) => set(e.target.value.slice(0, 8))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
              if (e.key === 'Escape') set(null)
            }}
            onBlur={() => {
              if (draft?.trim() && Number.isFinite(Number(draft))) change(fromDisplay(id, Number(draft), us))
              set(null)
            }}
          />
          {unit(id, us) && <span>{unit(id, us)}</span>}
        </div>
      </div>
      <input
        id={id}
        type="range"
        min={lo}
        max={hi}
        step={step}
        value={v}
        aria-valuetext={value + ' ' + unit(id, us)}
        style={{ '--fill': ((v - lo) / (hi - lo)) * 100 + '%' } as CSSProperties}
        onChange={(e) => change(Number(e.currentTarget.value))}
      />
    </div>
  )
}
export function Products({ data, us, streams }: { data: Result; us: boolean; streams: () => void }) {
  const p = data.products_th.map((v) => (100 * v) / data.settings.feed_th)
  return (
    <section className="products">
      <div className="row">
        <h3>
          <ChartPie />
          Product yields
        </h3>
        <button className="icon" title="View streams" aria-label="View streams" onClick={streams}>
          <ArrowUpRight size={17} />
        </button>
      </div>
      <div className="stack">
        {p.map((n, i) => (
          <div
            key={i}
            style={{ flex: n, background: colors[i] }}
            title={cuts[i] + ' ' + n.toFixed(2) + '%'}
          />
        ))}
      </div>
      {cuts.map((label, i) => (
        <div key={label} className="product">
          <i style={{ background: colors[i] }} />
          {label}
          <span>
            {convert('feed_th', data.products_th[i], us).toFixed(1)} {unit('feed_th', us)}
          </span>
          <strong>{p[i].toFixed(1)}%</strong>
        </div>
      ))}
    </section>
  )
}
function Details({ data, id, us }: { data: Result; id: Tag; us: boolean }) {
  const s = data.streams[equipment[id].stream]
  const pairs: Record<string, string> = {
    'Reference stream': s.tag,
    'Mass flow': convert('feed_th', s.mass_flow_kgh / 1000, us).toFixed(2) + ' ' + unit('feed_th', us),
    'Molar flow': s.molar_flow_kmolh.toFixed(1) + ' kmol/h',
    Temperature: convert('inlet_c', s.temp_k - 273.15, us).toFixed(2) + ' ' + unit('inlet_c', us),
    Pressure: convert('pressure_bar', s.pressure_bar, us).toFixed(2) + ' ' + unit('pressure_bar', us),
    'Vapor fraction': s.vapor_fraction.toFixed(3),
    Enthalpy: (s.enthalpy_kjkmol / 1000).toFixed(2) + ' MJ/kmol',
    Entropy: s.entropy_kjkmolk.toFixed(1) + ' kJ/(kmol K)',
    'Net duty': heat(duty(data, id), us).toFixed(4) + (us ? ' MMBtu/h' : ' MW'),
  }
  return (
    <div className="details">
      <p>{equipment[id].info}</p>
      {Object.entries(pairs).map(([k, v]) => (
        <div className="row stat" key={k}>
          {k}
          <b>{v}</b>
        </div>
      ))}
      {id === 'C-101' && (
        <section>
          <h3>
            <Activity />
            Stage profile
          </h3>
          <div className="row stat">
            Stage<span>Temperature</span>Vapor split
          </div>
          {[3, 2, 1, 0].map((i) => (
            <div className="row stat" key={i}>
              {4 - i}
              <b>
                {convert('furnace_c', data.stages_k[i] - 273.15, us).toFixed(1)} {unit('furnace_c', us)}
              </b>
              <b>{(data.fractions[i] * 100).toFixed(2)}%</b>
            </div>
          ))}
        </section>
      )}
      <section>
        <h3>
          <Check />
          Plant balance
        </h3>
        <div className="row stat">
          Mass residual<b>{Math.abs(data.mass_error_kgh).toFixed(6)} kg/h</b>
        </div>
        <div className="row stat">
          Energy residual<b>{Math.abs(data.energy_error_kw).toFixed(6)} kW</b>
        </div>
      </section>
    </div>
  )
}

export function Inspector({
  r,
  id,
  select,
  hide,
  us,
  streams,
}: {
  r: Run
  id: Tag
  select: (v: Tag) => void
  hide: () => void
  us: boolean
  streams: () => void
}) {
  const [details, set] = useState(false)
  const name = Object.keys(presets).find((p) => keys.every((k) => presets[p][k] === r.target[k])) ?? 'Custom'
  const item = equipment[id]
  return (
    <aside>
      <div className="row panel-heading">
        <h3>
          <SlidersHorizontal />
          Unit inspector
        </h3>
        <button className="icon" title="Hide inspector" aria-label="Hide inspector" onClick={hide}>
          <PanelRightClose size={18} />
        </button>
      </div>
      <Menu
        label="Select equipment"
        cls="select-unit"
        value={id}
        items={Object.fromEntries(
          tags.map((t) => [
            t,
            <>
              <b>{t}</b>
              {equipment[t].name}
            </>,
          ]),
        )}
        action={(k) => select(k as Tag)}
      >
        <strong>{item.name}</strong>
        <b>{id}</b>
      </Menu>
      <div className="panel-tabs">
        <button className={!details ? 'on' : ''} onClick={() => set(false)}>
          Controls
        </button>
        <button className={details ? 'on' : ''} onClick={() => set(true)}>
          Details
        </button>
      </div>
      <div className="scroll" key={id + String(details)}>
        {details ? (
          <Details data={r.data} us={us} id={id} />
        ) : (
          <>
            <div className="settings">
              <div className="row preset-label">
                Operating preset
                <button
                  title="Reset setpoints"
                  aria-label="Reset setpoints"
                  onClick={() => r.setTarget({ ...baseline })}
                  className="icon"
                >
                  <RotateCcw size={15} />
                </button>
              </div>
              <Menu
                label="Operating preset"
                cls="preset"
                items={Object.fromEntries(Object.keys(presets).map((n) => [n, n]))}
                value={name}
                action={(k) => r.setTarget({ ...presets[k] })}
              >
                <Gauge size={17} />
                {name}
              </Menu>
              {item.keys.map((k) => (
                <Slider
                  id={k}
                  key={k}
                  s={r.target}
                  us={us}
                  change={(val) => r.setTarget({ ...r.target, [k]: val })}
                />
              ))}
              {id !== 'C-101' && <p>{item.info}</p>}
              {r.paused && <p>Paused. Resume to apply setpoints.</p>}
            </div>
            <Products data={r.data} us={us} streams={streams} />
          </>
        )}
      </div>
    </aside>
  )
}
export const metrics = [
  { title: 'Feed rate', key: 'feed_th', icon: Droplets, color: '#68c7ff' },
  { title: 'Distillate yield', key: 'recovery', icon: TrendingUp, color: '#bcfa66' },
  { title: 'Heater duty', key: 'heater_mw', icon: Flame, color: '#ffa567' },
  { title: 'Overhead temp.', key: 'overhead_c', icon: Thermometer, color: '#c19bff' },
] as const
export function Spark({ values, color, full = false }: { values: number[]; color: string; full?: boolean }) {
  const lo = Math.min(...values),
    hi = Math.max(...values)
  const w = full ? 400 : 85,
    h = full ? 140 : 33
  const p = values
    .map((v, i) => [(i * w) / (values.length - 1), h - 3 - ((h - 6) * (v - lo)) / (hi - lo || 1)].join(','))
    .join(' ')
  const id = 'area' + color.slice(1) + (full ? 'f' : 's')
  return (
    <svg className="spark" viewBox={'0 0 ' + w + ' ' + h} preserveAspectRatio="none" aria-hidden>
      <defs>
        <linearGradient id={id} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor={color} stopOpacity=".27" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={'0,' + h + ' ' + p + ' ' + w + ',' + h} fill={'url(#' + id + ')'} />
      <polyline
        points={p}
        stroke={color}
        fill="none"
        strokeWidth={full ? 2 : 1.6}
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}
export const metricUnits = (us: boolean) => [
  unit('feed_th', us),
  '%',
  us ? 'MMBtu/h' : 'MW',
  unit('inlet_c', us),
]
export function signal(history: Reading[], i: number, us: boolean) {
  return history.map((v) => {
    const n = v[metrics[i].key]
    return [convert('feed_th', n, us), n, heat(n * 1000, us), convert('inlet_c', n, us)][i]
  })
}
export function KPIs({ r, us, open }: { r: Run; us: boolean; open: () => void }) {
  const d = r.data
  const vals = [
    convert('feed_th', d.settings.feed_th, us),
    d.recovery * 100,
    heat(d.duties_kw['H-101'], us),
    convert('furnace_c', d.stages_k[3] - 273.15, us),
  ]
  return (
    <div className="kpis">
      {metrics.map(({ title, icon: Icon, color }, i) => (
        <button key={title} onClick={open} title="View sensor trends">
          <span>
            <Icon size={16} color={color} />
            {title}
          </span>
          <div className="k-value">
            {vals[i].toFixed(1)} <small>{metricUnits(us)[i]}</small>
          </div>
          <Spark color={color} values={signal(r.history.slice(-48), i, us)} />
        </button>
      ))}
    </div>
  )
}
