import { Component, useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { buildPlant, type Layer } from './factory'
import { type Tag, equipment, tags } from '../units'
import type { Result } from '../model/plant'

type CameraAction = 'in' | 'out' | 'fit'
type Props = {
  select: (tag: Tag) => void
  selected: Tag
  layer: Layer
  labels: boolean
  data: Result
  speed: number
  names?: Record<string, { tag: string; name: string }>
  cameraAction: React.MutableRefObject<((a: CameraAction) => void) | null>
}
// Anchor on the physical shell, then offset labels in screen space.
const anchors: Record<Tag, [number, number, number, number, number]> = {
  'C-101': [-0.95, 9.55, 0.03, -75, -37],
  'TK-101': [-6.68, 2.14, 3.68, -85, -27],
  'H-101': [-5.59, 6.39, -2.46, -68, -42],
  'E-101': [6.91, 4.43, -2.53, 34, -67],
  'P-101': [-1.6, 1.2, 3.32, -18, 81],
  'V-101': [7.46, 1.84, 1.93, 97, -19],
}
const position = new T.Vector3(12.8, 15.65, 30)
const center = new T.Vector3(0, 4.42, 0)
const groundShader = {
  vertexShader: `varying vec3 world;
    void main(){vec4 p=modelMatrix*vec4(position,1.);world=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}`,
  fragmentShader: `varying vec3 world;
    float grid(vec2 v){
      vec2 d=abs(fract(v-.5)-.5)/fwidth(v);
      return 1.-min(min(d.x,d.y),1.);
    }
    void main() {
      float r=length(world.xz);
      float g=grid(world.xz)*.095+grid(world.xz*.2)*.08;
      vec3 col=mix(vec3(.118,.142,.16),vec3(.055,.066,.078),smoothstep(2.,24.,r));
      col+=vec3(.63,.72,.78)*g*(1.-smoothstep(6.,26.,r));
      vec2 q=abs(world.xz)-vec2(8.7,4.6);
      float ao=length(max(q,0.));
      col*=.42+.58*smoothstep(.0,1.7,ao);
      gl_FragColor=vec4(col,1.);
    }`,
}

function World({
  select,
  data,
  speed,
  layer,
  cameraAction,
  markers,
}: Props & { markers: React.RefObject<HTMLDivElement | null> }) {
  const { camera, gl, size, scene } = useThree()
  const model = useMemo(buildPlant, [])
  const dots = useRef<T.InstancedMesh>(null)
  const control = useRef<OrbitControls | null>(null)
  const v = useMemo(() => new T.Vector3(), [])
  const transform = useMemo(() => new T.Matrix4(), [])
  const progress = useRef(0)
  const travel = useRef(new Map<Tag, number>())
  useEffect(() => {
    const env = new RoomEnvironment(),
      pmrem = new T.PMREMGenerator(gl)
    const rt = pmrem.fromScene(env, 0.025)
    scene.environment = rt.texture
    scene.environmentIntensity = 0.83
    env.dispose()
    pmrem.dispose()
    return () => {
      scene.environment = null
      rt.dispose()
      model.dispose()
    }
  }, [gl, scene, model])
  useLayoutEffect(() => {
    const cam = camera as T.OrthographicCamera
    const orbit = new OrbitControls(cam, gl.domElement)
    orbit.maxPolarAngle = 1.49
    orbit.minPolarAngle = 0.13
    orbit.enableDamping = true
    orbit.dampingFactor = 0.12
    orbit.zoomSpeed = 0.82
    const mobile = size.width < 550
    const z = Math.min(size.width / (mobile ? 23.3 : 22.3), (size.height - (mobile ? 108 : 48)) / 16.9)
    const shift = (mobile ? 2 : 24) / z
    orbit.minZoom = z * 0.52
    orbit.maxZoom = z * 4.5
    const fit = () => {
      cam.position.copy(position)
      orbit.target.copy(center)
      orbit.target.y -= shift
      cam.position.y -= shift
      cam.zoom = z
      cam.updateProjectionMatrix()
      orbit.update()
    }
    fit()
    control.current = orbit
    cameraAction.current = (a) => {
      if (a === 'fit') return fit()
      cam.zoom = T.MathUtils.clamp(cam.zoom * (a === 'in' ? 1.22 : 1 / 1.22), orbit.minZoom, orbit.maxZoom)
      cam.updateProjectionMatrix()
    }
    return () => {
      orbit.dispose()
      cameraAction.current = null
    }
  }, [gl, camera, cameraAction, size.width, size.height])
  useEffect(() => {
    model.paint(layer, data)
    // Sight glass indicates relative feed loading, not a dynamic material inventory.
    model.level.scale.y = (1.92 * data.settings.feed_th) / 400
    model.level.position.y = 0.59 + model.level.scale.y / 2
  }, [model, layer, data])
  useFrame((_, dt) => {
    control.current?.update()
    camera.updateMatrixWorld()
    const mobile = size.width < 550
    const scale = Math.min(1, size.width / 800, size.height / 540)
    const axis = document.querySelector<SVGSVGElement>('.axis')
    if (axis) {
      const axes = [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ]
      axes.forEach((a, i) => {
        v.set(...(a as [number, number, number])).transformDirection(camera.matrixWorldInverse)
        const el = axis.children[i]
        el.querySelector('line')!.setAttribute('x2', String(35 + v.x * 24))
        el.querySelector('line')!.setAttribute('y2', String(38 - v.y * 24))
        el.querySelector('text')!.setAttribute('x', String(35 + v.x * 32))
        el.querySelector('text')!.setAttribute('y', String(42 - v.y * 32))
      })
    }
    const visible: { x: number; y: number }[] = []
    if (markers.current)
      for (const tag of tags) {
        const el = markers.current.querySelector<HTMLElement>('[data-id="' + tag + '"]')
        if (!el) continue
        const [a, b, c, dx, dy] = anchors[tag]
        v.set(a, b, c).project(camera)
        const x = ((v.x + 1) * size.width) / 2,
          y = ((1 - v.y) * size.height) / 2
        let tx = T.MathUtils.clamp(x + dx * scale, 39, size.width - 39),
          ty = T.MathUtils.clamp(y + dy * scale, mobile ? 62 : 67, size.height - 36)
        if (mobile) {
          if (tag === 'H-101') {
            tx = x - 42
            ty = y - 23
          }
          if (tag === 'V-101') {
            tx = x - 14
            ty = y + 39
          }
          if (tag === 'C-101') {
            tx = x + 60
            ty = y - 16
          }
          if (tag === 'P-101') {
            tx = x - 32
            ty = y + 33
          }
          tx = T.MathUtils.clamp(tx, 30, size.width - 33)
        }
        const hidden =
          x < 0 ||
          x > size.width ||
          y < 0 ||
          y > size.height ||
          visible.some(
            (p) => Math.abs(tx - p.x) < (mobile ? 53 : 78) && Math.abs(ty - p.y) < (mobile ? 23 : 30),
          )
        el.style.visibility = hidden ? 'hidden' : 'visible'
        if (!hidden) {
          visible.push({ x: tx, y: ty })
          el.style.transform = 'translate(' + x + 'px,' + y + 'px)'
          const line = el.firstElementChild! as HTMLElement
          line.style.width = Math.hypot(ty - y, tx - x) + 'px'
          line.style.transform = 'rotate(' + Math.atan2(ty - y, tx - x) + 'rad)'
          const btn = el.lastElementChild! as HTMLElement
          btn.style.transform = 'translate(-50%,-50%) translate(' + (tx - x) + 'px,' + (ty - y) + 'px)'
        }
      }
    const flow = (speed * data.settings.feed_th) / 250
    progress.current += Math.min(0.1, dt) * flow
    for (const fan of model.fans) fan.rotation.y = progress.current * 1.7
    if (dots.current) {
      let i = 0
      for (const id of tags) {
        const rate =
          id === 'E-101'
            ? data.streams[9].mass_flow_kgh
            : id === 'V-101'
              ? data.streams[11].mass_flow_kgh
              : data.settings.feed_th * 1000
        travel.current.set(id, (travel.current.get(id) ?? 0) + (Math.min(0.1, dt) * speed * rate) / 250000)
      }
      for (const path of model.paths) {
        const length = path.curve.getLength()
        const count = Math.max(1, Math.floor(length / 2.4))
        for (let j = 0; j < count; j++) {
          path.curve.getPointAt(((travel.current.get(path.tag)! * 1.35) / length + j / count) % 1, v)
          const radius = layer === 'Flow rate' ? 0.19 : 0.133
          transform.makeScale(radius, radius, radius).setPosition(v)
          dots.current.setMatrixAt(i++, transform)
        }
      }
      dots.current.count = i
      dots.current.instanceMatrix.needsUpdate = true
    }
  })
  return (
    <>
      <hemisphereLight intensity={0.89} color="#e3efff" groundColor="#a5b3c2" />
      <directionalLight
        position={[-6, 16, 9]}
        intensity={2.15}
        color="#fff3dd"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-14}
        shadow-camera-right={14}
        shadow-camera-top={14}
        shadow-camera-bottom={-14}
        shadow-bias={-0.0003}
        shadow-normalBias={0.018}
        shadow-radius={3}
      />
      <directionalLight position={[5, 10, -10]} intensity={1.75} color="#c4ddff" />
      <mesh rotation-x={-Math.PI / 2} position-y={-0.47}>
        <planeGeometry args={[500, 500]} />
        <shaderMaterial {...groundShader} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={-0.46} receiveShadow>
        <planeGeometry args={[120, 120]} />
        <shadowMaterial transparent opacity={0.27} />
      </mesh>
      <primitive
        object={model.root}
        onClick={(e: { delta: number; object: T.Mesh; instanceId?: number; stopPropagation: () => void }) => {
          if (e.delta > 4) return
          const unit = e.object.userData.tag ?? e.object.userData.parts?.[e.instanceId ?? -1]?.tag
          if (unit) {
            e.stopPropagation()
            select(unit)
          }
        }}
      />
      <instancedMesh ref={dots} args={[undefined, undefined, 180]} frustumCulled={false}>
        <sphereGeometry args={[1, 9, 6]} />
        <meshBasicMaterial color="#c1ff64" toneMapped={false} />
      </instancedMesh>
    </>
  )
}
class Fallback extends Component<{ children: ReactNode; backup: ReactNode }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? this.props.backup : this.props.children
  }
}
export default function Plant(props: Props) {
  const markers = useRef<HTMLDivElement>(null)
  const fallback = (
    <>
      <small className="notice">3D unavailable · Select Flowsheet</small>
    </>
  )
  return (
    <Fallback backup={fallback}>
      <Canvas
        orthographic
        dpr={[1, 1.75]}
        camera={{ position, near: 0.1, far: 240 }}
        shadows="soft"
        gl={{ antialias: true, alpha: false, toneMapping: T.NoToneMapping }}
        fallback={fallback}
        onCreated={({ gl }) => {
          gl.shadowMap.autoUpdate = false
          gl.shadowMap.needsUpdate = true
        }}
      >
        <World {...props} markers={markers} />
      </Canvas>
      <div ref={markers} className="markers" hidden={!props.labels}>
        {tags.map((id) => (
          <div data-id={id} key={id} className={'marker ' + (id === props.selected ? 'chosen' : '')}>
            <i />
            <button title={props.names?.[id]?.name ?? equipment[id].name} onClick={() => props.select(id)}>
              {props.names?.[id]?.tag ?? id}
            </button>
          </div>
        ))}
      </div>
    </Fallback>
  )
}
