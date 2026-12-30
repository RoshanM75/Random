import { useEffect, useMemo, useRef, useState } from 'react'
import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { SVGRenderer } from 'three/addons/renderers/SVGRenderer.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { RotateCcw, Scan, Box, Move3d } from 'lucide-react'
import { assembly } from './assemblies'
import { Modal } from '../studio/Dialogs'
import { type Unit } from '../studio/catalog'
type Action = 'in' | 'out' | 'fit'
type Pick = (id: string, part: number) => void
type Options = {
  units: Unit[]
  webgl: boolean
  selected: string
  pick: Pick
  actions: React.MutableRefObject<((a: Action) => void) | null>
  labels?: boolean
  spread?: number
  highlight?: number
  parts?: (items: string[]) => void
}
export function Workshop({
  units,
  webgl,
  selected,
  pick,
  actions,
  labels = true,
  spread,
  highlight = -1,
  parts,
}: Options) {
  const mount = useRef<HTMLDivElement>(null)
  const exploded = spread !== undefined
  const callback = useRef(pick)
  callback.current = pick
  const apply = useRef<(s: number, f: number, id: string, labels: boolean) => void>(() => {})
  useEffect(() => {
    const holder = mount.current!
    const scene = new T.Scene(),
      camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 3000)
    const renderer = webgl ? new T.WebGLRenderer({ antialias: true, alpha: true }) : new SVGRenderer()
    let env: T.WebGLRenderTarget | undefined
    if (renderer instanceof T.WebGLRenderer) {
      renderer.setPixelRatio(Math.min(devicePixelRatio, 1.7))
      const room = new RoomEnvironment(),
        pm = new T.PMREMGenerator(renderer)
      env = pm.fromScene(room, 0.025)
      scene.environment = env.texture
      scene.environmentIntensity = 0.84
      room.dispose()
      pm.dispose()
    }
    holder.appendChild(renderer.domElement)
    const dom = renderer.domElement
    const orbit = new OrbitControls(camera, dom as HTMLElement)
    orbit.maxPolarAngle = exploded ? Math.PI : 1.5
    const light = new T.DirectionalLight(0xfff4e6, 2.05)
    light.position.set(-5, 9, 7)
    const rim = new T.DirectionalLight(0xbadcff, 1.52)
    rim.position.set(2, 4, -6)
    scene.add(light, rim, new T.AmbientLight(0xdce6fe, 0.86))
    const modules = units.map((u) => {
      const group = new T.Group()
      const components = assembly(u, !exploded || !webgl)
      components.forEach((p) => group.add(p.mesh))
      const box = new T.Box3().setFromObject(group)
      const base = -box.min.y
      if (!exploded) {
        group.position.set(u.x * 6.15, base, u.y * 6.8)
        const skid = new T.Mesh(
          new T.BoxGeometry(5.35, 0.2, 4.13),
          new T.MeshStandardMaterial({ color: 0x44515c }),
        )
        skid.position.y = -base - 0.1
        group.add(skid)
      }
      scene.add(group)
      const tag = document.createElement('button')
      tag.className = 'skid-label'
      tag.textContent = u.tag
      tag.title = u.name
      tag.onclick = () => callback.current(u.id, -1)
      if (!exploded) holder.appendChild(tag)
      return {
        u,
        group,
        components,
        tag,
        anchor: new T.Vector3(group.position.x, box.max.y + base + 0.68, group.position.z),
      }
    })
    if (exploded) parts?.(modules[0].components.map((a) => a.title))
    if (!exploded) {
      const grid = new T.GridHelper(650, 325, 0x30404e, 0x283039)
      grid.position.y = -0.24
      scene.add(grid)
      for (const target of modules)
        target.u.inputs.forEach((port, j) => {
          const from = modules.find((v) => v.u.id === port?.split('/')[0])
          if (!from || !port) return
          const i = +port.split('/')[1]
          const a = from.group.position.clone(),
            b = target.group.position.clone()
          a.y = 0.79 + i * 0.22
          b.y = 0.88 + j * 0.28
          const side = b.x >= a.x ? 1 : -1
          const mid = a.x + side * 2.61
          const curve = new T.CatmullRomCurve3(
            [a, new T.Vector3(mid, a.y, a.z), new T.Vector3(mid, b.y, b.z), b].filter(
              (v, i, arr) => !i || v.distanceTo(arr[i - 1]) > 0.01,
            ),
            false,
            'catmullrom',
            0.12,
          )
          scene.add(
            new T.Mesh(
              new T.TubeGeometry(curve, 50, 0.093, 10),
              new T.MeshStandardMaterial({ color: i % 2 ? 0xe88c3f : 0xc8d0d8 }),
            ),
          )
        })
    }
    const bounds = new T.Box3()
    modules.forEach((m) => bounds.expandByObject(m.group))
    const center = bounds.getCenter(new T.Vector3()),
      dim = bounds.getSize(new T.Vector3())
    if (exploded) center.set(0, 0, 0)
    const wide = modules[0].components.some((pt) => Math.abs(pt.offset.x) > 2)
    const draw = () => {
      camera.updateMatrixWorld()
      renderer.render(scene, camera)
      if (!exploded)
        modules.forEach((m) => {
          const v = m.anchor.clone().project(camera)
          m.tag.style.left = 50 * (1 + v.x) + '%'
          m.tag.style.top = 50 * (1 - v.y) + '%'
        })
    }
    function fit() {
      const w = Math.max(1, holder.clientWidth),
        h = Math.max(1, holder.clientHeight)
      renderer.setSize(w, h)
      camera.left = -w / 2
      camera.right = w / 2
      camera.top = h / 2
      camera.bottom = -h / 2
      const broad = exploded ? (wide ? 11.8 : 7.2) : dim.x + 0.48 * dim.z + 2
      const high = exploded ? (wide ? 7.1 : 11.7) : dim.y + 0.4 * dim.z + 0.14 * dim.x + 2.3
      camera.zoom = Math.min(w / broad, h / high)
      orbit.minZoom = camera.zoom * 0.4
      orbit.maxZoom = camera.zoom * 10
      camera.position
        .copy(center)
        .add(new T.Vector3(exploded ? 10 : 14, exploded ? 7 : 16, 35).normalize().multiplyScalar(480))
      orbit.target.copy(center)
      orbit.update()
      camera.updateProjectionMatrix()
      draw()
    }
    actions.current = (a) => {
      if (a === 'fit') return fit()
      camera.zoom = T.MathUtils.clamp(camera.zoom * (a === 'in' ? 1.25 : 0.8), orbit.minZoom, orbit.maxZoom)
      camera.updateProjectionMatrix()
      draw()
    }
    const observer = new ResizeObserver(fit)
    observer.observe(holder)
    orbit.addEventListener('change', draw)
    const ray = new T.Raycaster(),
      down = new T.Vector2()
    function begin(e: PointerEvent) {
      down.set(e.clientX, e.clientY)
    }
    function end(e: PointerEvent) {
      if (down.distanceTo(new T.Vector2(e.clientX, e.clientY)) > 5) return
      const rect = dom.getBoundingClientRect()
      ray.setFromCamera(
        new T.Vector2(
          (2 * (e.clientX - rect.left)) / rect.width - 1,
          1 - (2 * (e.clientY - rect.top)) / rect.height,
        ),
        camera,
      )
      const hit = ray.intersectObjects(scene.children, true).find((x) => x.object.userData.unit)
      if (hit) callback.current(hit.object.userData.unit, hit.object.userData.part)
    }
    holder.addEventListener('pointerdown', begin)
    holder.addEventListener('pointerup', end)
    let raf = 0
    apply.current = (s, f, id, labels) => {
      for (const m of modules) {
        m.tag.className = 'skid-label ' + (id === m.u.id ? 'active' : '')
        m.tag.hidden = !labels
        m.components.forEach(({ mesh, offset }, i) => {
          mesh.position.copy(offset).multiplyScalar(s)
          const focus = exploded && f === i
          mesh.material.color.set(exploded && f !== -1 && !focus ? 0x727b83 : 0xffffff)
          mesh.material.emissive.set(focus ? 0x406d0b : 0x000000)
        })
      }
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(draw)
    }
    fit()
    return () => {
      cancelAnimationFrame(raf)
      observer.disconnect()
      orbit.dispose()
      holder.removeEventListener('pointerdown', begin)
      holder.removeEventListener('pointerup', end)
      scene.traverse((o) => {
        if (o instanceof T.Mesh || o instanceof T.GridHelper) {
          o.geometry.dispose()
          if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose())
          else o.material.dispose()
        }
      })
      env?.dispose()
      if (renderer instanceof T.WebGLRenderer) renderer.dispose()
      holder.replaceChildren()
      actions.current = null
    }
  }, [units, webgl, exploded, actions, parts])
  useEffect(() => {
    apply.current(spread ?? 0, highlight, selected, labels)
  }, [spread, highlight, selected, labels, units])
  return <div className="workshop" ref={mount} />
}
export function Explode({ u, webgl, close }: { u: Unit; webgl: boolean; close: () => void }) {
  const [separation, set] = useState(90),
    [focus, select] = useState(-1),
    [parts, list] = useState<string[]>([])
  const units = useMemo(() => [u], [u])
  const actions = useRef<((a: Action) => void) | null>(null)
  const toggle = (i: number) => select(i === focus ? -1 : i)
  return (
    <Modal title={u.tag + ' · ' + u.name} close={close} wide="explode-modal">
      <div className="part-stage">
        <div className="part-canvas">
          <Workshop
            units={units}
            webgl={webgl}
            selected={u.id}
            pick={(_, i) => toggle(i)}
            actions={actions}
            spread={separation / 100}
            highlight={focus}
            parts={list}
          />
          <button
            className="icon floating"
            title="Fit assembly"
            aria-label="Fit assembly"
            onClick={() => actions.current?.('fit')}
          >
            <Scan size={17} />
          </button>
          <small>Drag to orbit · Scroll to zoom</small>
        </div>
        <div className="components">
          <h3>Assembly</h3>
          {parts.map((title, i) => (
            <button key={title} onClick={() => toggle(i)} className={focus === i ? 'active' : ''}>
              <span>{String(i + 1).padStart(2, '0')}</span>
              {title}
            </button>
          ))}
          <p>Illustrative parts. Select a component to highlight it.</p>
        </div>
      </div>
      <div className="part-slider">
        <button onClick={() => set(0)}>
          <Box />
          Assemble
        </button>
        <input
          type="range"
          aria-label="Part separation"
          min="0"
          max="100"
          value={separation}
          onChange={(e) => set(Number(e.target.value))}
          style={{ background: 'linear-gradient(to right,var(--lime) ' + separation + '%,#374049 0)' }}
        />
        <button onClick={() => set(100)}>
          <Move3d />
          Explode
        </button>
        <button
          className="icon"
          title="Reset assembly"
          aria-label="Reset assembly"
          onClick={() => {
            set(90)
            select(-1)
            actions.current?.('fit')
          }}
        >
          <RotateCcw />
        </button>
      </div>
    </Modal>
  )
}
