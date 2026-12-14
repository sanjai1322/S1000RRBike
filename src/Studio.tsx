import { Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { applyProps, Canvas, useFrame, useThree } from '@react-three/fiber'
import { Vector3, Spherical, MathUtils } from 'three'
import { ContactShadows, OrbitControls } from '@react-three/drei'
import { type OrbitControls as Orbit } from 'three-stdlib'
import gsap from 'gsap'
import { Bike, pickBikeVariant } from './components/three/Bike'
import { MachineRig } from './components/three/MachineRig'
import { Lighting } from './components/three/Lighting'
import { useLapState } from './telemetry/useLapState'
import { HEAT_RAMP } from './telemetry/brakeHeat'
import { RIG_AMPLITUDES } from './config/rig'
import { LOOK, orbitPosition } from './config/look'
import { FINISHES, type Finish } from './config/finishes'
import { preloadManifest } from './hooks/useManifest'
import './Studio.css'

preloadManifest()
const variant = pickBikeVariant()
const look = {
  ...LOOK,
  env: { ...LOOK.env, resolution: 256, frames: 3 },
  paint: { ...LOOK.paint, darkFloor: 0.54, darkCeil: 0.9 },
}
const views = [
  { label:'Front', angle:0 },
  { label:'Side', angle:90 },
  { label:'Rear', angle:180 },
  { label:'Reset view', angle:49 },
]

function Camera({ view, ready, zoom }: {view: typeof views[number], ready:boolean, zoom:number}) {
  const controls = useRef<Orbit>(null)
  const {camera, size, invalidate} = useThree()
  useLayoutEffect(() => {
    const control = controls.current!
    const distance = Math.max(3.55, 4.28 * size.height / size.width)
    const target = new Vector3(0, .58, 0)
    const destination = new Vector3(...orbitPosition({
      azimuthDeg: view.angle + (ready ? 0 : -16), elevationDeg:10, distance
    }, [0,0,0], '-Z'))
    const place = (offset:Vector3) => {
      camera.position.copy(target).add(offset)
      control.target.copy(target)
      control.update()
      invalidate()
    }
    if (!ready || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      place(destination)
      return
    }
    // Interpolate around the bike so a front-to-rear move never crosses the tank.
    const current = new Spherical().setFromVector3(camera.position.clone().sub(target))
    const end = new Spherical().setFromVector3(destination)
    const turn = MathUtils.euclideanModulo(end.theta-current.theta+Math.PI,2*Math.PI)-Math.PI
    const offset = new Vector3()
    const motion = gsap.to(current, {
      theta: current.theta+turn, phi:end.phi, radius:end.radius,
      duration:1.05, ease:'power3.inOut',
      onUpdate:()=>place(offset.setFromSpherical(current))
    })
    const stop = () => { motion.kill() }
    control.addEventListener('start',stop)
    return () => {
      stop()
      control.removeEventListener('start',stop)
    }
  }, [camera, view, size.width, size.height, invalidate, ready])
  useLayoutEffect(()=>{
    applyProps(camera, { zoom })
    camera.updateProjectionMatrix()
    invalidate()
  }, [camera, zoom, invalidate])
  return <OrbitControls enableZoom={false} ref={controls} makeDefault enablePan={false} minDistance={1.5}
    maxDistance={Math.max(6,6*size.height/size.width)} minPolarAngle={.2} maxPolarAngle={1.65} />
}

type Playback = {
  finish: Finish
  playing: boolean
  onReady: () => void
  onEnd: () => void
  readout: React.RefObject<HTMLSpanElement|null>
}

function Machine({finish, playing, onReady, onEnd, readout}: Playback) {
  const lap = useLapState()
  const state = useRef({progress:0, reducedMotion:false})
  const invalidate = useThree(s=>s.invalidate)
  useEffect(() => {
    // The light probes and the initial shadow need a few renders to settle.
    let frames = 0
    const warm = () => {
      invalidate()
      if (++frames === 4) {
        gsap.ticker.remove(warm)
        onReady()
      }
    }
    gsap.ticker.add(warm)
    return () => gsap.ticker.remove(warm)
  }, [invalidate, onReady])

  useEffect(() => {
    if (!playing) return
    const tween = gsap.fromTo(state.current, {progress:0}, {
      progress:1, duration:23, ease:'none', onComplete:onEnd
    })
    return () => { tween.kill() }
  }, [playing, onEnd])

  useLayoutEffect(() => { invalidate() }, [finish, invalidate])

  useFrame(() => {
    if (!playing || !readout.current) return
    const s = lap.state.current
    readout.current.replaceChildren(Math.round(s.speedKph)+' km/h   ·   '+Math.round(s.rpm)+' rpm   ·   Gear '+(s.gear || 'N'))
  })
  return <>
    <Lighting look={look}/>
    <hemisphereLight intensity={0.8} color="#f1f6ff" groundColor="#6c737f"/>
    <directionalLight position={[-3,4,-2]} intensity={1.6}/>
    <Bike variant={variant} look={look} finish={finish}/>
    <MachineRig lap={lap} scroll={{ state }} amplitudes={RIG_AMPLITUDES} heatRamp={HEAT_RAMP}
      enabled settled={!playing}/>
    <ContactShadows key={playing ? 'lap' : 'still'} frames={playing ? Infinity : 2} scale={5} resolution={256} blur={1.6} opacity={0.85} far={0.65} />
  </>
}

const studioFinishes: Finish[] = [
  FINISHES[2], { ...FINISHES[1], tint:'#25282f', swatch:'#24262b', label:'Black metallic' },
  FINISHES[0], FINISHES[1], FINISHES[3],
]

export default function Studio({paint}: {paint:string}) {
  const [zoom,setZoom] = useState(1)
  const [finish,setFinish] = useState(studioFinishes[paint === 'white' ? 0 : paint === 'black' ? 1 : 2])
  const [view,setView] = useState(views[3])
  const [playing,setPlaying] = useState(false)
  const [ready,setReady] = useState(false)
  const [continuous,setContinuous] = useState(false)
  const readout = useRef<HTMLSpanElement>(null)
  const [events] = useState(()=>({
    onReady:()=>setReady(true),
    onEnd:()=>setPlaying(false),
  }))
  useEffect(()=>{
    if (playing) return
    const timer = setTimeout(()=>setContinuous(false),1800)
    return ()=>clearTimeout(timer)
  },[playing])
  return <div className="studio">
    <div className="studio-head">

      <p>{playing ? 'Simulated lap' : 'Drag to rotate'}</p>
    </div>
    <div className="viewport">
      <Canvas dpr={[1,1.6]} camera={{fov:30,near:.03,far:55}} frameloop={continuous ? 'always' : 'demand'}
        gl={{alpha:true, antialias:true}} fallback={<p>WebGL is unavailable in this browser.</p>}>
        <Camera view={view} ready={ready} zoom={zoom}/>
        <Suspense fallback={null}>
          <Machine finish={finish} playing={playing} {...events} readout={readout}/>
        </Suspense>
      </Canvas>
    </div>
    {!ready && <p className="loading">Loading 3D model…</p>}
    <div className="zoom">
      <button aria-label="Zoom in" disabled={zoom>=2} onClick={()=>setZoom(zoom+0.25)}>+</button>
      <button aria-label="Zoom out" disabled={zoom<=0.75} onClick={()=>setZoom(zoom-0.25)}>−</button>
    </div>
    <div className="studio-controls">
      <div className="paint">
        <div className="swatches">
          {studioFinishes.map(item=><button key={item.id} aria-label={item.label}
            title={item.label} aria-pressed={item===finish} onClick={()=>setFinish(item)}>
            <span style={{backgroundColor:item.swatch}}/>
          </button>)}
        </div>
        <span>{finish.label}</span>
      </div>
      <div className="views">
        {views.map(v=><button key={v.label} onClick={()=>{setView({...v}); setZoom(1)}}>{v.label}</button>)}
      </div>
      <button className="lap-button" disabled={!ready} onClick={()=>{
        setContinuous(true)
        setPlaying(!playing)
      }}>{playing ? 'Stop lap' : 'Play simulated lap'}</button>
    </div>
    {playing && <span className="readout" ref={readout}/>}
  </div>
}
