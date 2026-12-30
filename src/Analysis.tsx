import { useState, type ReactNode } from 'react'
import { Activity, ArrowRight, BrainCircuit, TrendingUp, Download } from 'lucide-react'
import { type Run, unit, convert, exportData } from './run'
import { type Key, advance, cuts, solve } from './model/plant'
import { infer, engines, stats, type Engine } from './model/ml'
import { labelLive, type Project } from './studio/projects'
import { metrics, signal, metricUnits, Spark, Slider, Products, colors } from './controls'

function Streams({ r, us }: { r: Run; us: boolean }) {
  const services = r.data.streams.map((s) => (s as typeof s & { service: string }).service)
  const [index, set] = useState(0)
  const s = r.data.streams[index]
  return (
    <>
      <div className="row intro">
        <p>Select a stream to see its composition and thermodynamic properties.</p>
        <button className="secondary" onClick={() => exportData(r, 'Streams')}>
          <Download />
          CSV
        </button>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Stream</th>
              <th>Service</th>
              <th>Flow ({unit('feed_th', us)})</th>
              <th>kmol/h</th>
              <th>Temp. ({unit('inlet_c', us)})</th>
              <th>Pressure ({unit('pressure_bar', us)})</th>
              <th>Vapor fraction</th>
              <th>MJ/kmol</th>
            </tr>
          </thead>
          <tbody>
            {r.data.streams.map((v, i) => (
              <tr key={v.tag} className={index === i ? 'chosen-row' : ''} onClick={() => set(i)}>
                <td>
                  <button onClick={() => set(i)}>{v.tag}</button>
                </td>
                <td>{services[i]}</td>
                <td>{convert('feed_th', v.mass_flow_kgh / 1000, us).toFixed(2)}</td>
                <td>{v.molar_flow_kmolh.toFixed(2)}</td>
                <td>{convert('inlet_c', v.temp_k - 273.15, us).toFixed(2)}</td>
                <td>{convert('pressure_bar', v.pressure_bar, us).toFixed(2)}</td>
                <td>{v.vapor_fraction.toFixed(3)}</td>
                <td>{(v.enthalpy_kjkmol / 1000).toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="surface composition">
        <h3>
          {s.tag} · {services[index]}
        </h3>
        <p>Mole fractions by synthetic cut · Entropy {s.entropy_kjkmolk.toFixed(2)} kJ/(kmol K)</p>
        <div className="stack">
          {s.mole_fractions.map((x, i) => (
            <div key={i} style={{ flex: x, background: colors[i] }} />
          ))}
        </div>
        <div className="moles">
          {cuts.map((c, i) => (
            <span key={c}>
              <i style={{ background: colors[i] }} />
              {c} <b>{(100 * s.mole_fractions[i]).toFixed(2)}%</b>
            </span>
          ))}
        </div>
      </div>
    </>
  )
}
function Trends({ r, us }: { r: Run; us: boolean }) {
  const [range, set] = useState(60)
  const h = r.history.filter((x) => x.time_s >= r.elapsed - range)
  return (
    <>
      <div className="row intro">
        <p>
          Simulated sensors include noise and a baseline before t = 0. The latest 240 readings are retained.
        </p>
        <div className="switch">
          {[30, 60, 120].map((v) => (
            <button key={v} className={range === v ? 'active' : ''} onClick={() => set(v)}>
              {v}s
            </button>
          ))}
        </div>
      </div>
      <div className="trend-grid">
        {metrics.map(({ title, color, icon: Icon }, i) => {
          const vals = signal(h, i, us),
            lo = Math.min(...vals),
            hi = Math.max(...vals)
          return (
            <section className="surface trend" key={i}>
              <h3>
                <Icon color={color} />
                {title}
              </h3>
              <strong>
                {vals.at(-1)!.toFixed(2)} {metricUnits(us)[i]}
              </strong>
              <div className="graph">
                <span>{hi.toFixed(2)}</span>
                <Spark full values={vals} color={color} />
                <span>{lo.toFixed(2)}</span>
              </div>
              <div className="row axis-labels">
                <span>−{Math.round(r.elapsed - h[0].time_s)} s</span>
                <span>Now</span>
              </div>
            </section>
          )
        })}
      </div>
    </>
  )
}
function Lab({ r, us, project }: { r: Run; us: boolean; project: Project }) {
  const [engine, set] = useState<Engine>('pytorch')
  const [test, stage] = useState({ ...r.target })
  const net = stats(engine)
  const predicted = infer(test, engine),
    reference = solve(test)
  const forecast = infer(advance(r.data.settings, test, 30), engine)
  const [drift, inject] = useState(0)
  const last = r.history.slice(-10)
  const diff = last.map((m, i) => m.recovery + (drift * i) / (last.length - 1) - m[engine])
  const mean = diff.reduce((a, b) => a + b, 0) / diff.length
  const middle = (diff.length - 1) / 2
  const slope =
    diff.reduce((v, d, i) => v + d * (i - middle), 0) / diff.reduce((v, _, i) => v + (i - middle) ** 2, 0)
  const ahead = mean + slope * (middle + 5)
  const threshold = net.q95 * 100 + 0.6
  return (
    <>
      <div className="row intro">
        <p>
          Compare a neural forecast with the four-stage physics solver. Changes stay here until you apply
          them.
        </p>
        <div className="switch">
          {(['pytorch', 'tensorflow'] as const).map((e) => (
            <button className={engine === e ? 'active' : ''} key={e} onClick={() => set(e)}>
              {engines[e]}
            </button>
          ))}
        </div>
      </div>
      <div className="lab-grid">
        <section className="surface">
          <div className="row">
            <h3>What-if settings</h3>
            <button className="text" onClick={() => stage({ ...r.target })}>
              Use current
            </button>
          </div>
          {(['feed_th', 'furnace_c', 'pressure_bar', 'reflux'] as Key[]).map((k) => (
            <Slider key={k} id={k} s={test} us={us} change={(n) => stage({ ...test, [k]: n })} />
          ))}
          <button
            className="primary"
            onClick={() => {
              r.setTarget(test)
              r.setPaused(false)
            }}
          >
            Apply setpoints <ArrowRight size={16} />
          </button>
          <button className="secondary" onClick={() => r.choose(r.solver === engine ? 'physics' : engine)}>
            {r.solver === engine ? 'Return to physics' : 'Run with ' + engines[engine]}
          </button>
          <p>Active engine · {r.solver === 'physics' ? 'First principles' : engines[r.solver]}</p>
        </section>
        <section className="surface predictions">
          <h3>
            <BrainCircuit />
            Distillate recovery
          </h3>
          <div className="big">{(100 * predicted.recovery).toFixed(2)}%</div>
          <p>
            {engines[engine]} at steady state · ±{(100 * net.q95).toFixed(2)} percentage points*
          </p>
          <div className="row stat">
            Physics reference<b>{(100 * reference.recovery).toFixed(2)}%</b>
          </div>
          <div className="row stat">
            Neural forecast after 30 s<b>{(100 * forecast.recovery).toFixed(2)}%</b>
          </div>
          <div className="row stat">
            Held-out mean absolute error<b>{(100 * net.mae).toFixed(3)} pp</b>
          </div>
          <p>
            *95th percentile of absolute recovery error across 500 independent calibration cases. The model
            learned from {net.train_count} simulated samples and was tested on {net.test_count} others. This
            describes synthetic data only.
          </p>
          <h3>
            <Activity />
            Sensor check
          </h3>
          <p>
            Compare the last ten sample readings with concurrent neural estimates. A linear projection flags a
            possible deviation five samples ahead.
          </p>
          <div className="row stat">
            Projected residual<b>{ahead.toFixed(2)} pp</b>
          </div>
          <div className="row">
            <span className={Math.abs(ahead) > threshold ? 'error' : 'ok'}>
              {Math.abs(ahead) > threshold ? 'Deviation forecast' : 'Within tolerance'}
            </span>
            <button className="text" onClick={() => inject(drift ? 0 : 1)}>
              {drift ? 'Clear drift' : 'Inject drift'}
            </button>
          </div>
        </section>
        <section className="surface">
          <Products
            data={predicted}
            us={us}
            streams={() => exportData({ ...r, data: labelLive(predicted, project) }, 'Streams')}
          />
          <h3>
            <TrendingUp />
            Temperature sweep
          </h3>
          <p>Recovery at alternate feed temperatures. Select a row to try that condition.</p>
          {[-10, -5, 0, 5, 10]
            .map((o) => test.furnace_c + o)
            .filter((t) => t >= 320 && t <= 390)
            .map((t) => (
              <button
                key={t}
                className={'row sweep ' + (t === test.furnace_c ? 'text' : '')}
                onClick={() => stage({ ...test, furnace_c: t })}
              >
                {convert('furnace_c', t, us).toFixed(1)} {unit('furnace_c', us)}
                <b>{(100 * infer({ ...test, furnace_c: t }, engine).recovery).toFixed(2)}%</b>
              </button>
            ))}
        </section>
      </div>
    </>
  )
}
export function Analysis({
  project,
  view,
  r,
  us,
  playback,
}: {
  view: string
  r: Run
  us: boolean
  project: Project
  playback: ReactNode
}) {
  return (
    <div className="analysis">
      <div>
        <div className="row page-head">
          <h1>{view === 'Streams' ? 'Material streams' : view === 'Trends' ? 'Live trends' : 'ML Lab'}</h1>
          {playback}
        </div>
        {view === 'Streams' ? (
          <Streams r={r} us={us} />
        ) : view === 'Trends' ? (
          <Trends r={r} us={us} />
        ) : (
          <Lab r={r} us={us} project={project} />
        )}
      </div>
    </div>
  )
}
