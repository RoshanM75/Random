import { useEffect, useMemo, useRef, useState, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import {
  FolderOpen,
  ChevronDown,
  Boxes,
  Undo2,
  Redo2,
  Calculator,
  FileDown,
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
import { Menu, KPIs } from './controls'
import { Diagram } from './scene/Diagram'
import { type Layer } from './scene/factory'
import { useRun, saveFile, exportData, clock, type Run } from './run'
import { engines } from './model/ml'
import { Analysis } from './Analysis'
import { useProjects, type Database } from './studio/storage'
import { type Project, openLoop, removeUnit, appendUnit, labelLive } from './studio/projects'
import { type Unit, type Kind } from './studio/catalog'
import { runNetwork, liveResults } from './studio/solver'
import { Inspector, DesignStats, NetworkTable, exportNetwork } from './studio/Panel'
import { Modal, Projects, Library, EditUnit, downloadProject } from './studio/Dialogs'
import { keys } from './model/plant'
import './style.css'
import './studio/studio.css'
const Workshop = lazy(() => import('./scene/Workshop').then((m) => ({ default: m.Workshop })))
const Explode = lazy(() => import('./scene/Workshop').then((m) => ({ default: m.Explode })))

const Plant = lazy(() => import('./scene/Plant'))
const views = { Simulator: Box, Streams: ArrowRightLeft, Trends: ChartSpline, 'ML Lab': BrainCircuit }
type View = keyof typeof views | 'Calculations'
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
  live,
  r,
  us,
  change,
  close,
  help,
}: {
  live: boolean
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
              <FolderOpen />
              Projects and drawings
            </h3>
            <p>
              Use the project menu to create, duplicate or import a case. Add units to the flowsheet, then
              select a green outlet and a blue inlet. Drag a symbol to move it or double-click to zoom in.
              Select a line to inspect or disconnect it.
            </p>
            <p>
              Editing the live CDU topology creates an open-loop steady-state copy with specified stage
              temperatures. The original stays saved. P&amp;ID instruments and line classes are illustrative
              and require engineering review.
            </p>
            <h3>
              <Boxes />
              Inspect equipment
            </h3>
            <p>
              Choose Edit data to change tags, service descriptions and notes. In an editable project, choose
              a dataset or type controls directly. Customize the assay at a feed tank. Open Calculations to
              follow the balance or Explode to inspect a unit’s components.
            </p>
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
            {live ? (
              <>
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
                  The local solver works offline after loading. Enter a trusted service URL to send setpoints
                  and receive live results.
                </p>
                <input
                  type="url"
                  placeholder="ws://localhost:8000/ws"
                  value={url}
                  onChange={(e) => set(e.target.value)}
                />
                {error && <p className="error">{error}</p>}
              </>
            ) : (
              <p>
                Custom projects use the local steady-state solver. Equipment inputs and detailed calculations
                use their labeled SI units.
              </p>
            )}
            <div className="row actions">
              {live ? (
                <button
                  onClick={() => {
                    r.setEndpoint('')
                    close()
                  }}
                >
                  Use local solver
                </button>
              ) : (
                <button onClick={close}>Close</button>
              )}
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
type Dialog = 'help' | 'settings' | 'projects' | 'remove' | 'explode' | 'copy'
const customViews = { Simulator: Box, Streams: ArrowRightLeft, Calculations: Calculator }
function Session({
  db,
  p,
  webgl,
  us,
  change,
}: {
  db: Database
  p: Project
  webgl: boolean
  us: boolean
  change: (b: boolean) => void
}) {
  const run = useRun(p.target, p.live)
  const data = useMemo(() => (p.live ? labelLive(run.data, p) : run.data), [run.data, p])
  const r = { ...run, data }
  const [view, setView] = useState<View>('Simulator')
  const [selected, setSelected] = useState(p.live ? 'C-101' : (p.units.at(-1)?.id ?? ''))
  const [layer, setLayer] = useState<Layer>('Standard')
  const [inspector, show] = useState(true)
  const [mode, flow] = useState<'3D' | 'PFD' | 'PID'>(p.live && webgl ? '3D' : 'PFD')
  const [labels, label] = useState(true)
  const [focus, expand] = useState(false)
  const [dialog, modal] = useState<Dialog | null>(null)
  const [library, browse] = useState(!p.units.length)
  const [edit, editing] = useState<Unit | null>(null)
  const [warning, warn] = useState('')
  const [past, remember] = useState<Project[]>([]),
    [future, ahead] = useState<Project[]>([])
  const cameraAction = useRef<((a: 'in' | 'out' | 'fit') => void) | null>(null)
  const u = p.units.find((x) => x.id === selected) ?? p.units[0]
  const results = useMemo(
    () => (p.live ? liveResults(r.data, r.solver !== 'physics') : runNetwork(p.units)),
    [p.units, p.live, r.data, r.solver],
  )
  const names = useMemo(() => Object.fromEntries(p.units.map((v) => [v.id, v])), [p.units])
  const diagram = mode !== '3D'
  const select = (id: string) => {
    setSelected(id)
    show(true)
  }
  function commit(next: Project) {
    db.save(next)
    remember((a) => [...a.slice(-39), p])
    ahead([])
    warn('')
  }
  const update = (unit: Unit) => commit({ ...p, units: p.units.map((v) => (v.id === unit.id ? unit : v)) })
  const restore = (next: Project) => {
    db.save({ ...next, target: p.target })
    if (!next.units.some((v) => v.id === selected)) setSelected(next.units[0]?.id ?? '')
  }
  function undo() {
    if (!past.length) return
    const prev = past.at(-1)!
    restore(prev)
    remember(past.slice(0, -1))
    ahead([...future, p])
  }
  function redo() {
    if (!future.length) return
    restore(future.at(-1)!)
    ahead(future.slice(0, -1))
    remember([...past, p])
  }
  function add(kind: Kind, at?: { x: number; y: number }) {
    try {
      const next = appendUnit(openLoop(p), kind, at)
      if (p.live) db.save(next, true)
      else {
        commit(next)
        select(next.units.at(-1)!.id)
      }
      browse(false)
      flow('PFD')
      show(true)
      expand(false)
    } catch (e) {
      warn((e as Error).message)
    }
  }
  function remove() {
    const next = removeUnit(openLoop(p), u.id)
    if (p.live) db.save(next, true)
    else {
      commit(next)
      setSelected(next.units[0]?.id ?? '')
      if (!next.units.length) {
        flow('PFD')
        browse(true)
      }
    }
    modal(null)
  }
  const openLibrary = () => {
    if (!diagram) flow('PFD')
    browse(!library)
  }
  const ranges: Record<Layer, string[]> = {
    Standard: [],
    Temperature: us ? ['77 °F', '734 °F'] : ['25 °C', '390 °C'],
    Pressure: us ? ['14.5 psia', '30.5 psia'] : ['1 bar', '2.1 bar'],
    'Flow rate': us ? ['0 klb/h', '882 klb/h'] : ['0 t/h', '400 t/h'],
  }
  useEffect(() => {
    if (p.live && keys.some((k) => p.target[k] !== r.target[k])) db.save({ ...p, target: r.target })
  }, [r.target])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (dialog || edit) return
      const skip = ['INPUT', 'BUTTON', 'SELECT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)
      if (e.key === 'Escape') {
        expand(false)
        browse(false)
      }
      if (!skip && e.code === 'Space' && p.live) {
        e.preventDefault()
        r.setPaused((v) => !v)
      }
      if (!skip && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const close = () => modal(null)
  return (
    <div className={'app studio' + (focus ? ' focus' : '')}>
      <header>
        <div className="identity">
          <img src="./flux.svg" width={31} height={31} alt="" />
          <strong>Flux</strong>
          <div className="vline" />
          <button
            className="project-btn"
            aria-label="Projects"
            title="Projects"
            onClick={() => modal('projects')}
          >
            <FolderOpen size={17} />
            <span>{p.name}</span>
            <ChevronDown size={14} />
          </button>
        </div>
        <nav>
          {(Object.entries(p.live ? views : customViews) as [View, typeof Box][]).map(([name, Icon]) => (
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
              Project: (
                <>
                  <FileDown />
                  Project · JSON
                </>
              ),
              Snapshot: (
                <>
                  <FileJson />
                  {p.live ? 'Snapshot' : 'Calculations'} · JSON
                </>
              ),
              Streams: (
                <>
                  <Table2 />
                  Streams · CSV
                </>
              ),
              ...(p.live
                ? {
                    Trends: (
                      <>
                        <ChartSpline />
                        Trends · CSV
                      </>
                    ),
                  }
                : {}),
            }}
            action={(v) =>
              v === 'Project'
                ? downloadProject(p)
                : p.live
                  ? exportData(r, v)
                  : v === 'Streams'
                    ? exportNetwork(p, results)
                    : saveFile('flux-calculations.json', JSON.stringify({ project: p, results }, null, 2))
            }
          >
            <Download size={16} />
            <span>Export</span>
          </Menu>
        </div>
      </header>
      {(warning || db.warning) && (
        <button role="alert" className="warn-bar" onClick={() => warn('')}>
          {warning || db.warning}
        </button>
      )}
      <main>
        <div className="workspace">
          {view === 'Simulator' ? (
            <>
              <div className={'canvas' + (diagram ? ' sheet' : '') + (library ? ' browsing' : '')}>
                {diagram || !u ? (
                  <Diagram
                    p={p}
                    results={results}
                    selected={u?.id ?? ''}
                    select={select}
                    update={update}
                    add={add}
                    pid={mode === 'PID'}
                    us={us}
                    library={() => browse(true)}
                    edit={editing}
                  />
                ) : (
                  <Suspense fallback={<span className="loading">Loading plant…</span>}>
                    {p.live ? (
                      <Plant
                        data={r.data}
                        selected={u.id as Tag}
                        names={names}
                        layer={layer}
                        labels={labels}
                        speed={r.paused ? 0 : r.speed}
                        select={select}
                        cameraAction={cameraAction}
                      />
                    ) : (
                      <Workshop
                        units={p.units}
                        webgl={webgl}
                        selected={u.id}
                        labels={labels}
                        pick={select}
                        actions={cameraAction}
                      />
                    )}
                  </Suspense>
                )}
                <div className="view-controls">
                  <div className="view-start">
                    <div className="switch floating">
                      <button
                        disabled={!webgl || !u}
                        title={!webgl ? 'WebGL 2 unavailable' : undefined}
                        className={!diagram ? 'active' : ''}
                        onClick={() => {
                          flow('3D')
                          browse(false)
                        }}
                      >
                        <Box size={16} />
                        3D View
                      </button>
                      <button
                        title="Process flow diagram"
                        aria-label="Flowsheet"
                        className={mode === 'PFD' ? 'active' : ''}
                        onClick={() => flow('PFD')}
                      >
                        <Network size={16} />
                        <span className="flow-name">Flowsheet</span>PFD
                      </button>
                      <button
                        title="Piping and instrumentation diagram"
                        className={mode === 'PID' ? 'active' : ''}
                        onClick={() => flow('PID')}
                      >
                        P&amp;ID
                      </button>
                    </div>
                    <button
                      className={'add-unit floating' + (library ? ' active' : '')}
                      onClick={openLibrary}
                    >
                      <Plus size={16} />
                      Add unit
                    </button>
                  </div>
                  <div className="layer-tools">
                    {!diagram && (
                      <>
                        {p.live && (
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
                        )}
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
                    {diagram && (
                      <div className="history floating">
                        <button title="Undo" aria-label="Undo" disabled={!past.length} onClick={undo}>
                          <Undo2 />
                        </button>
                        <button title="Redo" aria-label="Redo" disabled={!future.length} onClick={redo}>
                          <Redo2 />
                        </button>
                        {p.live && (
                          <button
                            title="Make an editable network"
                            aria-label="Editable copy"
                            onClick={() => modal('copy')}
                          >
                            <Boxes />
                            <span>Editable copy</span>
                          </button>
                        )}
                      </div>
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
                {library && <Library live={p.live} add={add} close={() => browse(false)} />}
                {!diagram && layer !== 'Standard' && (
                  <div className="legend floating">
                    {ranges[layer][0]}
                    <i />
                    {ranges[layer][1]}
                  </div>
                )}
                {!diagram && (r.solver !== 'physics' || r.endpoint) && (
                  <button className="engine floating" onClick={() => modal('settings')}>
                    <Activity size={15} />
                    {r.solver !== 'physics' ? engines[r.solver] : ''} {r.endpoint ? r.connection : ''}
                  </button>
                )}
                {!webgl && <small className="notice">WebGL unavailable · Flowsheet mode</small>}
                {!diagram && p.live && <Axis />}
                {p.live && <Playback r={r} />}
                {!p.live && (
                  <div className="mode-note">
                    Steady state · {diagram ? 'Drag symbols to move' : 'Drag to orbit'}
                  </div>
                )}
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
              {p.live ? (
                <KPIs r={r} us={us} open={() => setView('Trends')} />
              ) : (
                <DesignStats
                  p={p}
                  results={results}
                  us={us}
                  add={() => {
                    flow('PFD')
                    browse(true)
                  }}
                  open={() => setView('Calculations')}
                />
              )}
            </>
          ) : p.live ? (
            <Analysis view={view} r={r} us={us} playback={<Playback r={r} />} project={p} />
          ) : (
            <NetworkTable
              p={p}
              results={results}
              us={us}
              calc={view === 'Calculations'}
              open={(id) => {
                select(id)
                setView('Simulator')
              }}
            />
          )}
        </div>
        {view === 'Simulator' && u && inspector && !focus && (
          <Inspector
            key={u.id}
            u={u}
            p={p}
            results={results}
            run={r}
            us={us}
            select={select}
            hide={() => show(false)}
            streams={() => setView('Streams')}
            save={update}
            edit={() => editing(u)}
            explode={() => modal('explode')}
            remove={() => modal('remove')}
          />
        )}
      </main>
      {(dialog === 'settings' || dialog === 'help') && (
        <Preferences r={r} us={us} change={change} close={close} help={dialog === 'help'} live={p.live} />
      )}
      {dialog === 'projects' && <Projects db={db} close={close} edit={(next) => db.save(next)} />}
      {edit && <EditUnit unit={edit} close={() => editing(null)} save={update} />}
      {dialog === 'explode' && u && (
        <Suspense fallback={<div className="loading floating">Loading assembly…</div>}>
          <Explode u={u} webgl={webgl} close={close} />
        </Suspense>
      )}
      {dialog === 'remove' && u && (
        <Modal title={'Remove ' + u.tag + '?'} close={close}>
          <p>
            {p.live
              ? 'This creates a steady-state copy without this unit or the live reflux loop. The original live project stays saved.'
              : 'This removes the unit and disconnects its lines. Undo is available in the flowsheet.'}
          </p>
          <div className="row actions">
            <button onClick={close}>Cancel</button>
            <button className="primary danger" onClick={remove}>
              Remove equipment
            </button>
          </div>
        </Modal>
      )}
      {dialog === 'copy' && (
        <Modal title="Create an editable network" close={close}>
          <p>
            The new project uses the current setpoints and four fixed stage temperatures. The condenser and
            drum handle net product without a reflux loop. The live case and its ML models stay in the
            original project.
          </p>
          <div className="row actions">
            <button onClick={close}>Cancel</button>
            <button className="primary" onClick={() => db.save(openLoop(p), true)}>
              Create copy
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}
function App() {
  const db = useProjects()
  const [webgl] = useState(webGLAvailable)
  const [us, change] = useState(false)
  if (!db.active) return <span className="loading">Opening projects…</span>
  return <Session db={db} p={db.active} webgl={webgl} us={us} change={change} key={db.active.id} />
}
createRoot(document.getElementById('root')!).render(<App />)
