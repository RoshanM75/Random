import { useState, useEffect } from 'react'
import {
  Boxes,
  Check,
  ChevronRight,
  FlaskConical,
  Move3d,
  Pencil,
  PanelRightClose,
  Plus,
  SlidersHorizontal,
  Trash2,
  Unplug,
  Waypoints,
  TriangleAlert,
  Download,
} from 'lucide-react'
import { Menu, Details, LiveControls, colors } from '../controls'
import { cuts, sum, type Stream } from '../model/plant'
import { convert, unit, saveFile, csvCell, type Run } from '../run'
import { type Tag } from '../units'
import { definition, datasets, fields, grades, output, type Field, type Unit } from './catalog'
import { allows, type Project } from './projects'
import { terminalMass, type Evaluation, type Results } from './solver'

const num = (x: number, d = 2) =>
  x.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d })
function StreamRow({ s }: { s: Stream }) {
  return (
    <details className="stream-row">
      <summary>
        <b>{s.tag}</b>
        <span>{num(s.mass_flow_kgh / 1000)} t/h</span>
        <ChevronRight size={14} />
      </summary>
      {Object.entries({
        Temperature: num(s.temp_k - 273.15) + ' °C',
        Pressure: num(s.pressure_bar, 3) + ' bar(a)',
        'Molar flow': num(s.molar_flow_kmolh) + ' kmol/h',
        'Vapor fraction': num(s.vapor_fraction, 4),
        'Molar enthalpy': num(s.enthalpy_kjkmol) + ' kJ/kmol',
        Entropy: num(s.entropy_kjkmolk) + ' kJ/(kmol K)',
        'Enthalpy flow': num(s.power_kw) + ' kW',
      }).map(([label, value]) => (
        <div className="row stat" key={label}>
          {label}
          <b>{value}</b>
        </div>
      ))}
      {cuts.map((c, i) => (
        <div key={c} className="row stat">
          {c}
          <b>{num(s.mole_fractions[i] * 100, 3)} mol%</b>
        </div>
      ))}
    </details>
  )
}
export function Calculation({ result: r }: { result: Evaluation }) {
  if (r.error)
    return (
      <p className="alert">
        <TriangleAlert />
        {r.error}
      </p>
    )
  return (
    <div className="calculation">
      <div className="row">
        <h3>Unit balance</h3>
        <span className="ok">
          <Check size={14} /> Closed
        </span>
      </div>
      <div className="row stat">
        Mass residual<b>{num(r.massError, 6)} kg/h</b>
      </div>
      <div className="row stat">
        Energy residual<b>{num(r.energyError, 6)} kW</b>
      </div>
      <div className="row stat">
        External duty<b>{num(r.duty, 3)} kW</b>
      </div>
      <h3>Inputs</h3>
      {r.inputs.map((s, i) => (
        <StreamRow key={i} s={s} />
      ))}
      <h3>Calculation steps</h3>
      {r.steps.map(([title, formula, detail], i) => (
        <div className="equation" key={i}>
          <strong>
            {i + 1}. {title}
          </strong>
          <code>{formula}</code>
          <p>{detail}</p>
        </div>
      ))}
      {r.stages.length > 0 && (
        <>
          <h3>Equilibrium results</h3>
          {r.stages.map((a, i) => (
            <details key={i} className="phase">
              <summary>
                {r.stages.length > 1 ? 'Stage ' + (r.stages.length - i) + ' · ' : ''}
                {num(a.temp, 1)} °C · {num(100 * a.beta)}% vapor
              </summary>
              <div className="phase-table">
                <b>Cut</b>
                <b>K</b>
                <b>x</b>
                <b>y</b>
              </div>
              {cuts.map((name, j) => (
                <div className="phase-table" key={name}>
                  <span>{name}</span>
                  <span>{Number(a.k[j].toPrecision(3))}</span>
                  <span>{a.liquid.mass_flow_kgh ? num(a.liquid.mole_fractions[j], 3) : '—'}</span>
                  <span>{a.vapor.mass_flow_kgh ? num(a.vapor.mole_fractions[j], 3) : '—'}</span>
                </div>
              ))}
              <p>x and y are liquid and vapor mole fractions.</p>
            </details>
          ))}
        </>
      )}
      <h3>Outputs</h3>
      {r.outputs.map((s, i) => (
        <StreamRow key={i} s={s} />
      ))}
      <p>Positive duty adds heat or work. Values are rounded after solving.</p>
    </div>
  )
}

function Assay({ u, save }: { u: Unit; save: (unit: Unit) => void }) {
  const [draft, set] = useState(u.assay)
  const total = sum(draft)
  const update = (a: number[]) => {
    set(a)
    save({ ...u, assay: [...a] })
  }
  const current = Object.keys(grades).find((k) => grades[k].every((x, i) => x === u.assay[i]))
  return (
    <div className="assay">
      <h3>
        <FlaskConical />
        Feed assay
      </h3>
      <select aria-label="Feed assay" value={current ?? ''} onChange={(e) => update(grades[e.target.value])}>
        <option value="" disabled>
          Custom blend
        </option>
        {Object.keys(grades).map((k) => (
          <option key={k}>{k}</option>
        ))}
      </select>
      <div className="stack">
        {draft.map((v, i) => (
          <div key={i} style={{ background: colors[i], flex: v }} />
        ))}
      </div>
      {cuts.map((name, i) => (
        <label className="row" key={i}>
          {name}
          <span>
            <input
              type="number"
              aria-label={name + ' mass percent'}
              value={draft[i]}
              min="0"
              max="100"
              step=".1"
              onChange={(e) => set(draft.map((x, j) => (i === j ? Number(e.target.value) : x)))}
            />{' '}
            %
          </span>
        </label>
      ))}
      <div className="row">
        <span className={Math.abs(total - 100) < 1e-6 ? 'ok' : 'error'}>Total {num(total)}%</span>
        <button
          className="secondary"
          disabled={!Number.isFinite(total) || Math.abs(total - 100) >= 1e-6 || draft.some((x) => x < 0)}
          onClick={() => update(draft)}
        >
          Apply blend
        </button>
      </div>
    </div>
  )
}

function Parameter({ field, u, save }: { field: Field; u: Unit; save: (unit: Unit) => void }) {
  const [name, units, lo, hi, step] = fields[field]
  const val = u.params[field]!
  const [draft, set] = useState<string | null>(null)
  useEffect(() => set(null), [val])
  const commit = (x: number) => save({ ...u, params: { ...u.params, [field]: x } })
  const invalid =
    draft !== null && (draft.trim() === '' || !Number.isFinite(Number(draft)) || +draft < lo || +draft > hi)
  return (
    <div className="unit-field">
      <label className="row">
        <span>{name}</span>
        <span className="number">
          <input
            type="number"
            aria-label={name}
            value={draft ?? val}
            min={lo}
            max={hi}
            step="any"
            onChange={(e) => set(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
              if (e.key === 'Escape') set(null)
            }}
            onBlur={() => {
              if (draft !== null && !invalid) {
                commit(Number(draft))
                set(null)
              }
            }}
          />
          {units}
        </span>
      </label>
      <input
        aria-label={name + ' slider'}
        type="range"
        min={lo}
        max={hi}
        step={step}
        value={val}
        style={{
          background:
            'linear-gradient(to right,var(--lime) ' + ((val - lo) * 100) / (hi - lo) + '%,#383f46 0)',
        }}
        onChange={(e) => {
          set(null)
          commit(+e.target.value)
        }}
      />
      {invalid && (
        <small className="error">
          Enter {lo} to {hi} {units}
        </small>
      )}
    </div>
  )
}
function DesignControls({
  u,
  save,
  p,
  result,
}: {
  u: Unit
  save: (unit: Unit) => void
  p: Project
  result: Evaluation
}) {
  const d = definition(u.kind)
  const options = datasets(u.kind)
  const preset = Object.keys(options).find((k) =>
    Object.entries(options[k]).every(([f, v]) => u.params[f as Field] === v),
  )
  return (
    <div className="design-controls">
      {d.ins.length > 0 && (
        <div className="inlets">
          <h3>
            <Waypoints />
            Connections
          </h3>
          {d.ins.map((name, i) => (
            <label key={i}>
              {name}
              <select
                aria-label={name + ' source'}
                value={u.inputs[i] ?? ''}
                onChange={(e) =>
                  save({ ...u, inputs: u.inputs.map((v, j) => (j === i ? e.target.value || null : v)) })
                }
              >
                <option value="">Unconnected</option>
                {p.units.flatMap((a) =>
                  a.lines.map((l, j) =>
                    allows(p.units, output(a, j), u.id, i) ? (
                      <option key={output(a, j)} value={output(a, j)}>
                        {a.tag} · {l.tag} · {l.service}
                      </option>
                    ) : null,
                  ),
                )}
              </select>
            </label>
          ))}
          {result.error && (
            <p className="alert">
              <Unplug />
              {result.error}
            </p>
          )}
        </div>
      )}
      {Object.keys(options).length > 1 && (
        <label>
          Operating dataset
          <select
            aria-label="Operating dataset"
            value={preset ?? ''}
            onChange={(e) => save({ ...u, params: { ...options[e.target.value] } })}
          >
            <option disabled value="">
              Custom
            </option>
            {Object.keys(options).map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
      )}
      {(Object.keys(u.params) as Field[]).map((k) => (
        <Parameter key={k} field={k} u={u} save={save} />
      ))}
      {u.kind === 'tank' && <Assay key={u.assay.join()} u={u} save={save} />}
      <p>{d.description}</p>
      {!result.error && (
        <>
          <h3>Outlet streams</h3>
          {result.outputs.map((s, i) => (
            <StreamRow key={i} s={s} />
          ))}
        </>
      )}
    </div>
  )
}
type InspectorProps = {
  u: Unit
  p: Project
  results: Results
  run: Run
  us: boolean
  select: (id: string) => void
  hide: () => void
  streams: () => void
  save: (u: Unit) => void
  edit: () => void
  explode: () => void
  remove: () => void
}
export function Inspector({
  u,
  p,
  results,
  run,
  us,
  select,
  hide,
  streams,
  save,
  edit,
  explode,
  remove,
}: InspectorProps) {
  const [tab, set] = useState('Controls')
  const result = results[u.id]
  return (
    <aside className="studio-panel">
      <div className="row panel-heading">
        <h3>
          <SlidersHorizontal />
          Unit inspector
        </h3>
        <div className="row">
          <button className="icon danger" aria-label="Remove unit" title="Remove unit" onClick={remove}>
            <Trash2 size={16} />
          </button>
          <button className="icon" aria-label="Hide inspector" title="Hide inspector" onClick={hide}>
            <PanelRightClose size={18} />
          </button>
        </div>
      </div>
      <Menu
        label="Select equipment"
        cls="select-unit"
        value={u.id}
        action={select}
        items={Object.fromEntries(
          p.units.map((v) => [
            v.id,
            <>
              <b>{v.tag}</b>
              {v.name}
            </>,
          ]),
        )}
      >
        <strong title={u.name}>{u.name}</strong>
        <b>{u.tag}</b>
      </Menu>
      <div className="unit-actions">
        <button onClick={explode} title="Exploded view">
          <Move3d />
          Explode
        </button>
        <button onClick={edit}>
          <Pencil />
          Edit data
        </button>
      </div>
      <div className="panel-tabs">
        {['Controls', 'Details', 'Calculations'].map((k) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => set(k)}>
            {k}
          </button>
        ))}
      </div>
      <div className="scroll" key={u.id + tab}>
        {tab === 'Calculations' ? (
          <Calculation result={result} />
        ) : tab === 'Details' ? (
          <>
            {u.note && <p className="unit-note">{u.note}</p>}
            {p.live ? (
              <Details data={run.data} id={u.id as Tag} us={us} />
            ) : (
              <div className="details">
                <h3>{definition(u.kind).name}</h3>
                <p>{definition(u.kind).description}</p>
                {result.error ? (
                  <p className="alert">{result.error}</p>
                ) : (
                  <div className="row stat">
                    External duty<b>{num(result.duty)} kW</b>
                  </div>
                )}
                {u.lines.map((l, i) => (
                  <section key={i}>
                    <h3>{l.service}</h3>
                    <p>{l.spec}</p>
                    {result.outputs[i] && <StreamRow s={result.outputs[i]} />}
                  </section>
                ))}
              </div>
            )}
          </>
        ) : p.live ? (
          <LiveControls id={u.id as Tag} r={run} us={us} streams={streams} />
        ) : (
          <DesignControls u={u} p={p} save={save} result={result} />
        )}
      </div>
    </aside>
  )
}
export function DesignStats({
  p,
  results,
  us,
  add,
  open,
}: {
  p: Project
  results: Results
  us: boolean
  add: () => void
  open: () => void
}) {
  const all = Object.values(results),
    unresolved = all.filter((x) => x.error).length
  const ready = all.length && !unresolved
  return (
    <div className="network-stats">
      <button onClick={add}>
        <Boxes />
        {p.units.length} {p.units.length === 1 ? 'unit' : 'units'}
        <Plus />
      </button>
      <button onClick={open} className={unresolved ? 'error' : 'ok'}>
        {unresolved ? <TriangleAlert /> : <Check />}
        {unresolved ? unresolved + ' unresolved' : all.length ? 'Balanced' : 'Ready to build'}
      </button>
      <span>
        Outflow
        <b>
          {ready
            ? num(convert('feed_th', terminalMass(p.units, results) / 1000, us)) + ' ' + unit('feed_th', us)
            : '—'}
        </b>
      </span>
      <span>
        Net duty<b>{ready ? num(sum(all.map((x) => x.duty)) / 1000) + ' MW' : '—'}</b>
      </span>
    </div>
  )
}
export function exportNetwork(p: Project, results: Results) {
  const rows = p.units.flatMap((u) =>
    results[u.id].outputs.map((s, i) =>
      [
        u.tag,
        s.tag,
        u.lines[i].service,
        u.lines[i].spec,
        s.mass_flow_kgh,
        s.molar_flow_kmolh,
        s.temp_k,
        s.pressure_bar,
        s.vapor_fraction,
        s.enthalpy_kjkmol,
        s.entropy_kjkmolk,
        ...s.mole_fractions,
      ]
        .map(csvCell)
        .join(','),
    ),
  )
  saveFile(
    'flux-streams.csv',
    [
      'unit,stream,service,spec,mass_flow_kgh,molar_flow_kmolh,temp_k,pressure_bar,vapor_fraction,enthalpy_kjkmol,entropy_kjkmolk,x_1,x_2,x_3,x_4,x_5',
      ...rows,
    ].join('\n'),
  )
}
export function NetworkTable({
  p,
  results,
  us,
  open,
  calc,
}: {
  p: Project
  results: Results
  us: boolean
  open: (id: string) => void
  calc: boolean
}) {
  const [id, set] = useState(p.units[0]?.id)
  return (
    <div className="analysis">
      <div>
        <div className="row">
          <h1>{calc ? 'Unit calculations' : 'Material streams'}</h1>
          <button
            className="secondary"
            onClick={() =>
              calc
                ? saveFile('flux-calculations.json', JSON.stringify({ project: p, results }, null, 2))
                : exportNetwork(p, results)
            }
          >
            <Download />
            {calc ? 'JSON' : 'CSV'}
          </button>
        </div>
        <p className="intro">
          {p.name} · Steady state · Select a{' '}
          {calc ? 'unit to inspect its balance' : 'stream to edit its source unit'}.
        </p>
        {!p.units.length ? (
          <p>Add equipment to begin.</p>
        ) : calc ? (
          <div className="balance-page">
            <div>
              {p.units.map((u) => (
                <button key={u.id} className={u.id === id ? 'picked' : ''} onClick={() => set(u.id)}>
                  {results[u.id].error ? <TriangleAlert size={16} /> : <Check size={16} />}
                  {u.tag} · {u.name}
                </button>
              ))}
            </div>
            {id && (
              <div className="surface">
                <h2>{p.units.find((u) => u.id === id)?.name}</h2>
                <Calculation key={id} result={results[id]} />
                <button className="secondary" onClick={() => open(id)}>
                  Edit unit
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Unit</th>
                  <th>Stream</th>
                  <th>Service</th>
                  <th>{unit('feed_th', us)}</th>
                  <th>kmol/h</th>
                  <th>{unit('inlet_c', us)}</th>
                  <th>{unit('pressure_bar', us)}</th>
                  <th>Vapor fraction</th>
                  <th>MJ/kmol</th>
                </tr>
              </thead>
              <tbody>
                {p.units.map((u) =>
                  results[u.id].error ? (
                    <tr key={u.id} onClick={() => open(u.id)}>
                      <td>{u.tag}</td>
                      <td colSpan={8} className="error">
                        {results[u.id].error}
                      </td>
                    </tr>
                  ) : (
                    results[u.id].outputs.map((s, i) => (
                      <tr key={s.tag} onClick={() => open(u.id)}>
                        <td>{u.tag}</td>
                        <td>
                          <button onClick={() => open(u.id)}>{s.tag}</button>
                        </td>
                        <td>{u.lines[i].service}</td>
                        <td>{num(convert('feed_th', s.mass_flow_kgh / 1000, us))}</td>
                        <td>{num(s.molar_flow_kmolh)}</td>
                        <td>{num(convert('inlet_c', s.temp_k - 273.15, us))}</td>
                        <td>{num(convert('pressure_bar', s.pressure_bar, us))}</td>
                        <td>{num(s.vapor_fraction, 4)}</td>
                        <td>{num(s.enthalpy_kjkmol / 1000)}</td>
                      </tr>
                    ))
                  ),
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
