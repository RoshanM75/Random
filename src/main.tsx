import { useEffect, useRef, useState, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Box,
  BrainCircuit,
  Download,
  ArrowRightLeft,
  FileJson,
  Table2,
  ChartSpline,
  CircleHelp,
  Settings,
  X,
  Tag as TagIcon,
  Layers3,
  Maximize,
  Minimize,
  Plus,
  Minus,
  Scan,
  Network,
  Pause,
  Play,
  RotateCcw,
  PanelRightOpen,
  Activity,
  Factory,
  SlidersHorizontal,
} from 'lucide-react'
import { type Tag } from './units'
import { Menu, Inspector, KPIs } from './controls'
import { Diagram } from './scene/Diagram'
import { type Layer } from './scene/factory'
import { useRun, exportData, clock, type Run } from './run'
import { engines } from './model/ml'
import { Analysis } from './Analysis'
import './style.css'

const Plant = lazy(() => import('./scene/Plant'))
const views = { Simulator: Box, Streams: ArrowRightLeft, Trends: ChartSpline, 'ML Lab': BrainCircuit }
type View = keyof typeof views
const layers: Layer[] = ['Standard', 'Temperature', 'Pressure', 'Flow rate']

function Playback({ r }: { r: Run }) {
  return (
    <div className="playback floating">
      <button
        className="play"
        title={r.paused ? 'Resume' : 'Pause'}
        aria-label={r.paused ? 'Resume' : 'Pause'}
        onClick={() => r.setPaused(!r.paused)}
      >
        {r.paused ? <Play size={16} fill="currentColor" /> : <Pause size={16} fill="currentColor" />}
      </button>
      <button className="icon" title="Restart simulation" aria-label="Restart simulation" onClick={r.reset}>
        <RotateCcw size={17} />
      </button>
      <div className="vline" />
      <div className="timer">{clock(r.elapsed)}</div>
      <Menu
        label="Simulation speed"
        cls="speed"
        items={{ 1: '1×', 2: '2×', 5: '5×', 10: '10×' }}
        value={String(r.speed)}
        action={(v) => r.setSpeed(Number(v))}
      >
        {r.speed}×
      </Menu>
      <div className="vline" />
      <span className={'status ' + (r.paused ? 'paused' : '')}>
        <i />
        {r.paused ? 'Paused' : 'Running'}
      </span>
    </div>
  )
}
function Axis() {
  return (
    <svg className="axis" viewBox="0 0 78 72" aria-hidden>
      {['#e78170', '#75cb8f', '#78a9ff'].map((color, i) => (
        <g key={i}>
          <line stroke={color} strokeWidth="1.8" x1={35} y1={38} />
          <text textAnchor="middle" fill={color}>
            {'XYZ'[i]}
          </text>
        </g>
      ))}
      <circle cx="35" cy="38" r="3" fill="#c4c9d0" />
    </svg>
  )
}
function Preferences({
  r,
  us,
  change,
  close,
  help,
}: {
  r: Run
  us: boolean
  change: (b: boolean) => void
  close: () => void
  help: boolean
}) {
  const [url, set] = useState(r.endpoint)
  const [error, setError] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    dialog.current?.showModal()
  }, [])
  function connect() {
    if (url) {
      try {
        const u = new URL(url)
        if (
          !(
            u.protocol === 'wss:' ||
            (u.protocol === 'ws:' && ['localhost', '127.0.0.1'].includes(u.hostname))
          ) ||
          u.username ||
          u.password
        )
          throw Error()
      } catch {
        setError('Enter a wss:// URL or use ws:// on localhost.')
        return
      }
    }
    r.setEndpoint(url)
    close()
  }
  return (
    <dialog
      ref={dialog}
      onCancel={close}
      onClick={(e) => {
        if (e.target === dialog.current) close()
      }}
    >
      <div className="dialog-body">
        <div className="row">
          <h2>{help ? 'Getting started' : 'Simulation settings'}</h2>
          <button className="icon" aria-label="Close" onClick={close}>
            <X size={18} />
          </button>
        </div>
        {help ? (
          <div className="help">
            <h3>
              <Box />
              Explore the plant
            </h3>
            <p>
              Drag to orbit, scroll or pinch to zoom and right-drag to pan. Select equipment or a tag to
              inspect it. Switch to Flowsheet for the process path.
            </p>
            <h3>
              <SlidersHorizontal />
              Change a setpoint
            </h3>
            <p>
              Try raising the feed temperature by 10 °C. Watch distillate yield and heater duty settle.
              Controls move toward your targets with 5–12 second time constants. Space pauses or resumes.
            </p>
            <h3>
              <Activity />
              Compare results
            </h3>
            <p>
              Streams shows calculated states. Trends shows noisy sensor readings, including a synthetic
              baseline before zero. ML Lab compares neural forecasts against the ideal solver.
            </p>
            <h3>
              <Factory />
              Model scope
            </h3>
            <p>
              This educational CDU uses five synthetic fractions, four ideal flashes, an imposed temperature
              profile and a total condenser. Flow markers and the tank gauge show relative feed loading.
              Equipment geometry is illustrative. Do not use for plant design or operation.
            </p>
          </div>
        ) : (
          <>
            <h3>Display units</h3>
            <div className="switch">
              <button className={!us ? 'active' : ''} onClick={() => change(false)}>
                Metric
              </button>
              <button className={us ? 'active' : ''} onClick={() => change(true)}>
                US customary
              </button>
            </div>
            <p>Advanced stream properties and file exports keep their labeled engineering units.</p>
            <h3>Calculation engine</h3>
            <Menu
              label="Calculation engine"
              cls="preset"
              value={r.solver}
              action={(v) => r.choose(v as Run['solver'])}
              items={{ physics: 'First principles', ...engines }}
            >
              {r.solver === 'physics' ? 'First principles' : engines[r.solver]}
            </Menu>
            <h3>Optional WebSocket service</h3>
            <p>
              The local solver works offline after loading. Enter a trusted service URL to send setpoints and
              receive live results.
            </p>
            <input
              type="url"
              placeholder="ws://localhost:8000/ws"
              value={url}
              onChange={(e) => set(e.target.value)}
            />
            {error && <p className="error">{error}</p>}
            <div className="row actions">
              <button
                onClick={() => {
                  r.setEndpoint('')
                  close()
                }}
              >
                Use local solver
              </button>
              <button className="primary" onClick={connect}>
                Apply
              </button>
            </div>
          </>
        )}
      </div>
    </dialog>
  )
}

function webGLAvailable() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    return Boolean(gl)
  } catch {
    return false
  }
}
function App() {
  const r = useRun()
  const [view, setView] = useState<View>('Simulator')
  const [selected, setSelected] = useState<Tag>('C-101')
  const [layer, setLayer] = useState<Layer>('Standard')
  const [inspector, show] = useState(true)
  const [webgl] = useState(webGLAvailable)
  const [diagram, flow] = useState(!webgl)
  const [labels, label] = useState(true)
  const [focus, expand] = useState(false)
  const [dialog, modal] = useState<'settings' | 'help' | null>(null)
  const [us, change] = useState(false)
  const cameraAction = useRef<((a: 'in' | 'out' | 'fit') => void) | null>(null)
  const select = (tag: Tag) => {
    setSelected(tag)
    show(true)
  }
  const ranges: Record<Layer, string[]> = {
    Standard: [],
    Temperature: us ? ['77 °F', '734 °F'] : ['25 °C', '390 °C'],
    Pressure: us ? ['14.5 psia', '30.5 psia'] : ['1 bar', '2.1 bar'],
    'Flow rate': us ? ['0 klb/h', '882 klb/h'] : ['0 t/h', '400 t/h'],
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (dialog) return
      if (e.key === 'Escape') expand(false)
      if (e.code === 'Space' && !['INPUT', 'BUTTON', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) {
        e.preventDefault()
        r.setPaused((p) => !p)
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [dialog, r.setPaused])
  return (
    <div className={'app' + (focus ? ' focus' : '')}>
      <header>
        <div className="identity">
          <img src="./flux.svg" width={31} height={31} alt="" />
          <strong>Flux</strong>
          <div className="vline" />
          <span>Crude distillation</span>
        </div>
        <nav>
          {(Object.entries(views) as [View, typeof Box][]).map(([name, Icon]) => (
            <button key={name} onClick={() => setView(name)} className={view === name ? 'active' : ''}>
              <Icon size={17} />
              {name}
            </button>
          ))}
        </nav>
        <div className="toolbar">
          <button className="icon" aria-label="Help" title="Help" onClick={() => modal('help')}>
            <CircleHelp size={19} />
          </button>
          <button className="icon" aria-label="Settings" title="Settings" onClick={() => modal('settings')}>
            <Settings size={19} />
          </button>
          <div className="vline" />
          <Menu
            label="Export"
            cls="export"
            items={{
              Snapshot: (
                <>
                  <FileJson />
                  Snapshot · JSON
                </>
              ),
              Streams: (
                <>
                  <Table2 />
                  Streams · CSV
                </>
              ),
              Trends: (
                <>
                  <ChartSpline />
                  Trends · CSV
                </>
              ),
            }}
            action={(v) => exportData(r, v)}
          >
            <Download size={16} />
            <span>Export</span>
          </Menu>
        </div>
      </header>
      <main>
        <div className="workspace">
          {view === 'Simulator' ? (
            <>
              <div className="canvas">
                {diagram ? (
                  <Diagram us={us} select={select} selected={selected} data={r.data} />
                ) : (
                  <Suspense fallback={<span className="loading">Loading plant…</span>}>
                    <Plant
                      data={r.data}
                      selected={selected}
                      layer={layer}
                      labels={labels}
                      speed={r.paused ? 0 : r.speed}
                      select={select}
                      cameraAction={cameraAction}
                    />
                  </Suspense>
                )}
                <div className="view-controls">
                  <div className="switch floating">
                    <button
                      disabled={!webgl}
                      title={!webgl ? 'WebGL 2 unavailable' : undefined}
                      className={!diagram ? 'active' : ''}
                      onClick={() => flow(!webgl)}
                    >
                      <Box size={16} />
                      3D View
                    </button>
                    <button className={diagram ? 'active' : ''} onClick={() => flow(true)}>
                      <Network size={16} />
                      Flowsheet
                    </button>
                  </div>
                  <div className="layer-tools">
                    {!diagram && (
                      <>
                        <Menu
                          label="Visualization layer"
                          cls="floating layer"
                          value={layer}
                          action={(v) => setLayer(v as Layer)}
                          items={Object.fromEntries(layers.map((v) => [v, v]))}
                        >
                          <Layers3 size={16} />
                          {layer === 'Standard' ? 'Layers' : layer}
                        </Menu>
                        <button
                          className={'floating tag-button' + (labels ? ' on' : '')}
                          aria-label="Equipment labels"
                          aria-pressed={labels}
                          title="Equipment labels"
                          onClick={() => label(!labels)}
                        >
                          <TagIcon size={17} />
                        </button>
                      </>
                    )}
                    {!inspector && !focus && (
                      <button
                        title="Show inspector"
                        className="floating tag-button"
                        aria-label="Show inspector"
                        onClick={() => show(true)}
                      >
                        <PanelRightOpen size={18} />
                      </button>
                    )}
                  </div>
                </div>
                {!diagram && layer !== 'Standard' && (
                  <div className="legend floating">
                    {ranges[layer][0]}
                    <i />
                    {ranges[layer][1]}
                  </div>
                )}
                {(r.solver !== 'physics' || r.endpoint) && (
                  <button className="engine floating" onClick={() => modal('settings')}>
                    <Activity size={15} />
                    {r.solver !== 'physics' ? engines[r.solver] : ''} {r.endpoint ? r.connection : ''}
                  </button>
                )}
                {!webgl && <small className="notice">WebGL 2 unavailable · Flowsheet mode</small>}
                {!diagram && <Axis />}
                <Playback r={r} />
                <div className="cam-tools floating">
                  {!diagram && (
                    <>
                      <button
                        title="Zoom in"
                        aria-label="Zoom in"
                        onClick={() => cameraAction.current?.('in')}
                      >
                        <Plus />
                      </button>
                      <button
                        title="Zoom out"
                        aria-label="Zoom out"
                        onClick={() => cameraAction.current?.('out')}
                      >
                        <Minus />
                      </button>
                      <button
                        title="Fit view"
                        aria-label="Fit view"
                        onClick={() => cameraAction.current?.('fit')}
                      >
                        <Scan />
                      </button>
                    </>
                  )}
                  <button
                    aria-label={focus ? 'Exit expanded view' : 'Expand view'}
                    title="Expand or restore view"
                    onClick={() => expand(!focus)}
                  >
                    {focus ? <Minimize /> : <Maximize />}
                  </button>
                </div>
              </div>
              <KPIs r={r} us={us} open={() => setView('Trends')} />
            </>
          ) : (
            <Analysis view={view} r={r} us={us} playback={<Playback r={r} />} />
          )}
        </div>
        {view === 'Simulator' && inspector && !focus && (
          <Inspector
            r={r}
            us={us}
            id={selected}
            select={select}
            hide={() => show(false)}
            streams={() => setView('Streams')}
          />
        )}
      </main>
      {dialog && (
        <Preferences r={r} us={us} change={change} close={() => modal(null)} help={dialog === 'help'} />
      )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
