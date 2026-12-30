import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  X,
  Plus,
  Trash2,
  Boxes,
  Pencil,
  Copy,
  Download,
  Upload,
  FolderOpen,
  Search,
  ArrowLeft,
  ChevronRight,
  FilePlus2,
  GripVertical,
} from 'lucide-react'
import { saveFile } from '../run'
import { createProject, importProject, templates, uid, type Project, type Template } from './projects'
import { definition, kinds, type Kind, type Unit } from './catalog'
import type { Database } from './storage'
import { SymbolIcon } from './Symbols'

export function Modal({
  title,
  close,
  children,
  wide = '',
}: {
  title: string
  close: () => void
  children: ReactNode
  wide?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog
      className={'studio-modal ' + wide}
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="modal-in">
        <div className="row modal-title">
          <h2>{title}</h2>
          <button className="icon" aria-label="Close" onClick={close}>
            <X size={19} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function downloadProject(p: Project) {
  saveFile(p.name.replace(/[^a-zA-Z0-9_-]+/g, '-') + '.flux.json', JSON.stringify(p, null, 2))
}
export function Projects({
  db,
  close,
  edit,
}: {
  db: Database
  close: () => void
  edit: (p: Project) => void
}) {
  const [mode, setMode] = useState<'list' | 'create' | 'edit' | 'delete'>('list')
  const [picked, pick] = useState(db.active!)
  const [filter, search] = useState('')
  const [error, warn] = useState('')
  const [hover, over] = useState(false)
  const [template, setTemplate] = useState<Template>('blank')
  const file = useRef<HTMLInputElement>(null)
  function create(t: Template) {
    setTemplate(t)
    pick(createProject(t, t === 'blank' ? 'Untitled project' : templates[t][0]))
  }
  async function load(f?: File) {
    if (!f) return
    try {
      if (f.size > 1_000_000) throw Error('Choose a project smaller than 1 MB.')
      const next = importProject(await f.text())
      db.save(next, true)
      close()
    } catch (e) {
      warn(
        e instanceof SyntaxError || e instanceof TypeError
          ? 'Select a valid Flux project JSON file.'
          : (e as Error).message,
      )
    }
  }
  const visible = db.all.filter((p) =>
    [p.name, p.description].join(' ').toLowerCase().includes(filter.toLowerCase()),
  )
  return (
    <Modal
      title={
        { list: 'Projects', create: 'New project', edit: 'Project details', delete: 'Delete project?' }[mode]
      }
      wide="project-modal"
      close={close}
    >
      {mode === 'list' ? (
        <>
          <p>Saved on this browser. Export a project to back it up or open it on another device.</p>
          <div className="row list-head">
            <label className="search-bar">
              <Search />
              <input
                type="search"
                placeholder="Find a project"
                value={filter}
                onChange={(e) => search(e.target.value)}
              />
            </label>
            <button
              className="primary"
              onClick={() => {
                create('blank')
                setMode('create')
              }}
            >
              <Plus />
              New project
            </button>
          </div>
          <div className="project-list">
            {visible.map((p) => (
              <div className="project-row" key={p.id}>
                <button
                  className="project-name"
                  onClick={() => {
                    db.choose(p.id)
                    close()
                  }}
                >
                  <FolderOpen />
                  <span>
                    <strong>{p.name}</strong>
                    <small>
                      {p.live ? 'Live CDU' : 'Steady state'} · {p.units.length} units ·{' '}
                      {new Date(p.updated).toLocaleDateString()}
                    </small>
                  </span>
                </button>
                <div className="row">
                  {db.active!.id === p.id && <small className="open-pill">Open</small>}
                  <button
                    className="icon"
                    aria-label={'Edit ' + p.name}
                    title="Edit project"
                    onClick={() => {
                      pick(p)
                      setMode('edit')
                    }}
                  >
                    <Pencil />
                  </button>
                  <button
                    className="icon"
                    aria-label={'Duplicate ' + p.name}
                    title="Duplicate"
                    onClick={() => {
                      db.save({ ...p, id: uid(), name: p.name.slice(0, 52) + ' · Copy' }, true)
                      close()
                    }}
                  >
                    <Copy />
                  </button>
                  <button
                    className="icon"
                    aria-label={'Export ' + p.name}
                    title="Export project"
                    onClick={() => downloadProject(p)}
                  >
                    <Download />
                  </button>
                  <button
                    className="icon danger"
                    aria-label={'Delete ' + p.name}
                    title="Delete project"
                    onClick={() => {
                      pick(p)
                      setMode('delete')
                    }}
                  >
                    <Trash2 />
                  </button>
                </div>
              </div>
            ))}
            {!visible.length && <p>No projects match this search.</p>}
          </div>
          <input
            hidden
            type="file"
            ref={file}
            accept=".json"
            onChange={(e) => {
              void load(e.target.files?.[0])
              e.target.value = ''
            }}
          />
          <button
            className={'dropbox ' + (hover ? 'hover' : '')}
            onClick={() => file.current?.click()}
            onDragOver={(e) => {
              e.preventDefault()
              over(true)
            }}
            onDragLeave={() => over(false)}
            onDrop={(e) => {
              e.preventDefault()
              over(false)
              void load(e.dataTransfer.files[0])
            }}
          >
            <Upload />
            Import or drop a .flux.json project
          </button>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </>
      ) : mode === 'delete' ? (
        <>
          <p>
            Delete <b>{picked.name}</b> and its saved equipment, connections and settings from this browser?
          </p>
          <div className="row actions">
            <button onClick={() => setMode('list')}>Cancel</button>
            <button
              className="primary danger"
              onClick={() => {
                db.remove(picked.id)
                setMode('list')
              }}
            >
              Delete project
            </button>
          </div>
        </>
      ) : (
        <form
          className="studio-form"
          onSubmit={(e) => {
            e.preventDefault()
            const next = { ...picked, name: picked.name.trim() }
            if (mode === 'create') db.save(next, true)
            else edit(next)
            close()
          }}
        >
          {mode === 'create' && (
            <div className="templates">
              {(Object.keys(templates) as Template[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  className={t === template ? 'selected' : ''}
                  onClick={() => create(t)}
                >
                  {t === 'blank' ? <FilePlus2 /> : <Boxes />}
                  <span>
                    {templates[t][0]}
                    <small>{templates[t][1]}</small>
                  </span>
                </button>
              ))}
            </div>
          )}
          <label>
            Project name
            <input
              required
              maxLength={60}
              value={picked.name}
              onChange={(e) => pick({ ...picked, name: e.target.value })}
            />
          </label>
          <label>
            Description
            <textarea
              rows={2}
              maxLength={500}
              value={picked.description}
              onChange={(e) => pick({ ...picked, description: e.target.value })}
            />
          </label>
          <div className="row actions">
            <button type="button" onClick={() => setMode('list')}>
              <ArrowLeft size={15} />
              Projects
            </button>
            <button className="primary" disabled={!picked.name.trim()}>
              {mode === 'create' ? 'Create project' : 'Save changes'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  )
}
export function EditUnit({ unit, save, close }: { unit: Unit; save: (u: Unit) => void; close: () => void }) {
  const [u, set] = useState(unit),
    [error, warn] = useState('')
  return (
    <Modal title="Edit equipment data" close={close} wide="edit-modal">
      <form
        className="studio-form"
        onSubmit={(e) => {
          e.preventDefault()
          try {
            save({ ...u, name: u.name.trim(), tag: u.tag.toUpperCase() })
            close()
          } catch (err) {
            warn((err as Error).message)
          }
        }}
      >
        <div className="form-pair">
          <label>
            Equipment tag
            <input
              required
              maxLength={14}
              value={u.tag}
              onChange={(e) => set({ ...u, tag: e.target.value })}
            />
          </label>
          <label>
            Equipment name
            <input
              required
              maxLength={48}
              value={u.name}
              onChange={(e) => set({ ...u, name: e.target.value })}
            />
          </label>
        </div>
        <label>
          Notes
          <textarea
            placeholder="Service, assumptions or operating notes"
            value={u.note}
            maxLength={500}
            onChange={(e) => set({ ...u, note: e.target.value })}
          />
        </label>
        <h3>Outlet data</h3>
        <p>
          Line specifications are illustrative. Edit service, nominal diameter and class as required for the
          drawing.
        </p>
        {u.lines.map((l, i) => (
          <div className="line-edit" key={i}>
            {(['tag', 'service', 'spec'] as const).map((k) => (
              <label key={k}>
                {k === 'tag' ? 'Stream ID' : k === 'service' ? 'Service' : 'Piping spec'}
                <input
                  aria-label={k + ' ' + (i + 1)}
                  required
                  maxLength={k === 'tag' ? 14 : k === 'service' ? 40 : 36}
                  value={l[k]}
                  onChange={(e) =>
                    set({
                      ...u,
                      lines: u.lines.map((v, j) =>
                        j === i
                          ? { ...v, [k]: k === 'tag' ? e.target.value.toUpperCase() : e.target.value }
                          : v,
                      ),
                    })
                  }
                />
              </label>
            ))}
          </div>
        ))}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <div className="row actions">
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button className="primary" disabled={!u.name.trim()}>
            Save data
          </button>
        </div>
      </form>
    </Modal>
  )
}
export function Library({ live, add, close }: { live: boolean; add: (k: Kind) => void; close: () => void }) {
  const [filter, search] = useState(''),
    [category, group] = useState('All types')
  const available = kinds.filter((k) => {
    const d = definition(k)
    return (
      (category === 'All types' || d.group === category) &&
      (k.replaceAll('_', ' ') + ' ' + d.name + ' ' + d.group).toLowerCase().includes(filter.toLowerCase())
    )
  })
  return (
    <div className="unit-library">
      <div className="row">
        <h3>
          <Boxes />
          Unit library
        </h3>
        <button title="Close library" aria-label="Close library" className="icon" onClick={close}>
          <X size={17} />
        </button>
      </div>
      <p>
        {live
          ? 'Adding a unit creates an editable, open-loop copy. Your live project stays saved.'
          : 'Drag onto the drawing or select to add.'}
      </p>
      <label className="search-bar">
        <Search />
        <input
          type="search"
          placeholder="Search equipment"
          value={filter}
          onChange={(e) => search(e.target.value)}
        />
      </label>
      <select aria-label="Equipment category" value={category} onChange={(e) => group(e.target.value)}>
        {['All types', ...new Set(kinds.map((k) => definition(k).group))].map((g) => (
          <option key={g}>{g}</option>
        ))}
      </select>
      <div className="library-items">
        {available.map((k) => {
          const d = definition(k)
          return (
            <button
              key={k}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData('application/x-flux-unit', k)
                e.dataTransfer.effectAllowed = 'copy'
              }}
              onClick={() => add(k)}
            >
              <GripVertical size={14} />
              <SymbolIcon shape={d.shape} />
              <span>
                {d.name}
                <small>{d.group}</small>
              </span>
              <ChevronRight size={14} />
            </button>
          )
        })}
        {!available.length && <p>No matching unit. Try another category.</p>}
      </div>
    </div>
  )
}
