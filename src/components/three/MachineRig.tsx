/**
 * MachineRig.tsx — applies the simulated lap to the machine, every frame.
 *
 * Node transforms and material property writes only. No new draw calls, no new
 * materials, no new lights. The three groups it creates are empty Object3Ds
 * used as pivots; they render nothing.
 *
 * ---------------------------------------------------------------------------
 * HIERARCHY — WHAT THE ASSET ACTUALLY HAS, AND WHY THIS FILE REPAIRS IT
 *
 * Verified with scripts/analyse-rig.mjs: the GLB is COMPLETELY FLAT. Every
 * mesh-bearing node — bikedisc_f, bikedisc_r, wheel_lf.child, wheel_lr.child,
 * forks_l, swingarm, handlebars, chassis — is a direct sibling under one
 * parent. `wheel_lf.child` and `bikedisc_f` are NOT children of `forks_l`, and
 * `wheel_lr.child` / `bikedisc_r` are NOT children of `swingarm`.
 *
 * So compressing the forks by moving `forks_l` alone would leave the front
 * wheel and disc hanging in mid-air, and rotating the swingarm alone would
 * tear the rear wheel off the arm.
 *
 * Rather than carrying the orphans along with hand-composed matrices every
 * frame, this file builds the hierarchy the asset lacks — once, on mount:
 *
 *   steerPivot        (at the steering axis; carries the whole front end)
 *     ├── handlebars              — steers, does NOT compress (upper clamp)
 *     └── forkCarrier             — steers AND compresses
 *           ├── forks_l
 *           ├── wheel_lf.child
 *           └── bikedisc_f
 *
 *   swingarmPivot     (at the swingarm boss, NOT the node origin)
 *     ├── swingarm
 *     ├── wheel_lr.child
 *     └── bikedisc_r
 *
 * After that the per-frame work is two rotations and one translation instead
 * of eight matrix compositions, and the parts cannot come apart.
 *
 * ---------------------------------------------------------------------------
 * PIVOTS — CHECKED, NOT ASSUMED (scripts/analyse-rig.mjs sections 4, 5, 7, 8)
 *
 *   wheel_lf.child   origin (−0.001, 0.2898, −0.7388) vs bbox centre
 *                    (·, 0.2898, −0.7388) — delta 0.0000. Already at the axle.
 *   wheel_lr.child   delta 0.0000. Already at the axle.
 *   bikedisc_f       delta 0.0000. Already at the disc centre.
 *   bikedisc_r       delta 0.0000. Already at the disc centre.
 *   forks_l          translated, never rotated about its own origin — no pivot
 *                    needed, but it is reparented so it steers with the front.
 *   swingarm         origin (−0.024, 0.3966, 0.3902) is the arm's CENTROID.
 *                    The arm rotates about the boss at its forward end,
 *                    measured at Y 0.4162, Z −0.0301 — 0.42 m away. NEEDS A
 *                    PIVOT. Rotating about the origin would swing the axle
 *                    through an arc centred halfway along the arm.
 *   handlebars       origin (0.009, 0.8574, −0.5391) sits inside the bar
 *                    cluster, not on the steering axis. NEEDS A PIVOT.
 *
 * So: two nodes needed pivot wrapping (swingarm, handlebars), and four more
 * needed reparenting to stop them detaching. Four needed nothing.
 * ---------------------------------------------------------------------------
 */

import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { useManifest } from '../../hooks/useManifest'
import type { Manifest } from '../../hooks/useManifest'
import { RIG_GEOMETRY, leanLift } from '../../config/rig'
import type { RigAmplitudes } from '../../config/rig'
import { HEAT_COLOR_STOPS, heatIntensity, heatRoughness } from '../../telemetry/brakeHeat'
import type { HeatRamp } from '../../telemetry/brakeHeat'
import { DISC_HEAT_MATERIALS, RIG_NODE_NAMES, useBikeRoot } from './Bike'
import type { LapController } from '../../telemetry/useLapState'
import type { ScrollState } from '../../scroll/useScrollProgress'

const DEG = Math.PI / 180

/** Resolved live nodes from the RENDERED tree. Null until the bike mounts. */
interface RigNodes {
  root: THREE.Group
  frontWheel: THREE.Object3D
  rearWheel: THREE.Object3D
  frontDisc: THREE.Object3D
  rearDisc: THREE.Object3D
  forks: THREE.Object3D
  swingarm: THREE.Object3D
  handlebars: THREE.Object3D
  steerPivot: THREE.Group
  forkCarrier: THREE.Group
  swingarmPivot: THREE.Group
  /** Metres. Derived from the wheel node's manifest bbox — never a constant. */
  frontRadius: number
  rearRadius: number
}

/**
 * Moves `node` into `pivot`, preserving its world placement.
 *
 * `pivot` must already be positioned, unrotated and unscaled in the same
 * parent space `node` currently lives in — which is true for every call here,
 * because all the rig nodes are siblings under one unrotated, unscaled group.
 */
function reparent(node: THREE.Object3D, pivot: THREE.Group): void {
  if (node.parent === pivot) return
  node.position.sub(pivot.position)
  pivot.add(node)
}

/** Creates an empty pivot group at `localPosition` under `parent`. */
function makePivot(parent: THREE.Object3D, name: string, localPosition: THREE.Vector3): THREE.Group {
  const existing = parent.getObjectByName(name)
  if (existing) return existing as THREE.Group
  const g = new THREE.Group()
  g.name = name
  g.position.copy(localPosition)
  parent.add(g)
  return g
}

/** Wheel radius straight from the manifest's bounding box for that node. */
function wheelRadius(manifest: Manifest, key: string): number {
  const t = manifest.cameraTargets[key]
  if (!t) throw new Error(`MachineRig: manifest.cameraTargets has no "${key}"`)
  // The tyre is a body of revolution about X, so its Y extent IS its diameter.
  return (t.bbox.max[1] - t.bbox.min[1]) / 2
}

interface MachineRigProps {
  lap: LapController
  scroll: { state: React.RefObject<Pick<ScrollState, 'progress' | 'reducedMotion'> & Partial<Pick<ScrollState, 'active'>>> }
  amplitudes: RigAmplitudes
  heatRamp: HeatRamp
  /** True while inspect mode wants the machine level and idle. */
  settled: boolean
  /** Master enable, so the whole system can be A/B'd from leva. */
  enabled: boolean
}

export function MachineRig({
  lap,
  scroll,
  amplitudes,
  heatRamp,
  settled,
  enabled,
}: MachineRigProps) {
  const manifest = useManifest()
  const root = useBikeRoot()
  const nodes = useRef<RigNodes | null>(null)

  // Rest transforms, captured BEFORE anything is moved, so every frame writes
  // an absolute value rather than accumulating a delta. Accumulating drifts.
  const rest = useRef({
    forkCarrier: new THREE.Vector3(),
    steerQuat: new THREE.Quaternion(),
    /** Rear axle position relative to the swingarm pivot. */
    rearAxleY: 0,
    rearAxleZ: 0,
  })

  /** Fork travel state — a real spring, so the dive overshoots and settles. */
  const fork = useRef({ x: 0, v: 0 })
  /** Damped lean, so the machine takes up a new angle with weight. */
  const lean = useRef(0)
  const wheelPhase = useRef(0)

  const forkAxis = useMemo(
    () =>
      new THREE.Vector3(
        0,
        Math.cos(RIG_GEOMETRY.forkRakeDeg * DEG),
        Math.sin(RIG_GEOMETRY.forkRakeDeg * DEG),
      ),
    [],
  )
  const heatColor = useMemo(() => new THREE.Color(), [])
  const stopA = useMemo(() => new THREE.Color(), [])
  const stopB = useMemo(() => new THREE.Color(), [])

  // ------------------------------------------------------------------------
  // Build the hierarchy the asset lacks. Once, on mount.
  // ------------------------------------------------------------------------
  useLayoutEffect(() => {
    if (!root) return

    const get = (name: string): THREE.Object3D => {
      const o = root.getObjectByName(name)
      if (!o) throw new Error(`MachineRig: node "${name}" not found in the rendered bike.`)
      return o
    }

    const frontWheel = get(manifest.cameraTargets[RIG_NODE_NAMES.frontWheel].node)
    const rearWheel = get(manifest.cameraTargets[RIG_NODE_NAMES.rearWheel].node)
    const frontDisc = get(manifest.cameraTargets[RIG_NODE_NAMES.frontDisc].node)
    const rearDisc = get(manifest.cameraTargets[RIG_NODE_NAMES.rearDisc].node)
    const forks = get(manifest.cameraTargets[RIG_NODE_NAMES.forks].node)
    const swingarm = get(manifest.cameraTargets[RIG_NODE_NAMES.swingarm].node)
    // The one rig node with no camera target — see RIG_NODE_NAMES in Bike.tsx.
    const handlebars = get(RIG_NODE_NAMES.handlebarsNode)

    // All rig nodes share one parent (verified flat), so pivot positions are
    // expressed in that parent's space. The parent carries the ground offset
    // and no rotation or scale, so world Y − offset is the local Y.
    const bay = forks.parent
    if (!bay) throw new Error('MachineRig: fork node has no parent')
    const offsetY = bay.position.y

    const steerPivot = makePivot(
      bay,
      'rig__steerPivot',
      new THREE.Vector3(
        RIG_GEOMETRY.steeringPivot.x,
        RIG_GEOMETRY.steeringPivot.y - offsetY,
        RIG_GEOMETRY.steeringPivot.z,
      ),
    )
    // The fork carrier sits at the same point as the steer pivot: it exists to
    // hold the COMPRESSION translation separately from the STEER rotation, so
    // the handlebars steer without diving.
    const forkCarrier = makePivot(steerPivot, 'rig__forkCarrier', new THREE.Vector3())
    const swingarmPivot = makePivot(
      bay,
      'rig__swingarmPivot',
      new THREE.Vector3(0, RIG_GEOMETRY.swingarmPivot.y - offsetY, RIG_GEOMETRY.swingarmPivot.z),
    )

    // Front end. handlebars steers only; forks/wheel/disc steer and compress.
    reparent(handlebars, steerPivot)
    for (const n of [forks, frontWheel, frontDisc]) {
      reparent(n, steerPivot)
      reparent(n, forkCarrier)
    }
    // Rear end. The wheel and disc ride the arm.
    for (const n of [swingarm, rearWheel, rearDisc]) reparent(n, swingarmPivot)

    rest.current.forkCarrier.copy(forkCarrier.position)
    rest.current.steerQuat.copy(steerPivot.quaternion)
    // The rear axle's offset FROM the swingarm pivot. After reparenting, the
    // wheel's local position is exactly that offset, which is what the axle
    // drop below is computed from.
    rest.current.rearAxleY = rearWheel.position.y
    rest.current.rearAxleZ = rearWheel.position.z

    nodes.current = {
      root,
      frontWheel,
      rearWheel,
      frontDisc,
      rearDisc,
      forks,
      swingarm,
      handlebars,
      steerPivot,
      forkCarrier,
      swingarmPivot,
      frontRadius: wheelRadius(manifest, RIG_NODE_NAMES.frontWheel),
      rearRadius: wheelRadius(manifest, RIG_NODE_NAMES.rearWheel),
    }

    if (import.meta.env.DEV) {
      console.log(
        `[rig] hierarchy built — front radius ${nodes.current.frontRadius.toFixed(4)} m, ` +
          `rear ${nodes.current.rearRadius.toFixed(4)} m, fork rake ` +
          `${RIG_GEOMETRY.forkRakeDeg}°. Pivots wrapped: swingarm, handlebars. ` +
          'Reparented to stop detaching: forks_l, wheel_lf.child, bikedisc_f, ' +
          'wheel_lr.child, bikedisc_r.',
      )
    }
  }, [root, manifest])

  // Leaving the rig disabled must restore the machine, not freeze it mid-lean.
  useEffect(() => {
    if (enabled) return
    const n = nodes.current
    if (!n) return
    n.root.rotation.z = 0
    n.root.position.y = 0
    n.steerPivot.quaternion.copy(rest.current.steerQuat)
    n.forkCarrier.position.copy(rest.current.forkCarrier)
    n.swingarmPivot.rotation.x = 0
  }, [enabled])

  useFrame((_, rawDelta) => {
    const n = nodes.current
    if (!n || !enabled) return

    const delta = Math.min(rawDelta, 1 / 20)
    const s = scroll.state.current
    const reduced = s.reducedMotion

    // Reduced motion resolves the lap at the ACTIVE waypoint rather than at the
    // live scroll position, so the readout changes once per chapter instead of
    // continuously. Same discrete-state approach CameraRig uses.
    const progress = reduced ? (s.active?.progress ?? s.progress) : s.progress
    const state = lap.update(progress, delta, settled, reduced)

    // --- lean ---------------------------------------------------------------
    // Rotating the bike root about Z pivots it at world (0, 0) — which IS the
    // tyre contact line, because the ground offset was baked into the asset in
    // Prompt 01 and the root group sits at the origin.
    const clamp = RIG_GEOMETRY.maxSafeLeanDeg
    const wantLean = reduced
      ? 0
      : Math.max(-clamp, Math.min(clamp, state.leanDeg * amplitudes.leanScale))
    lean.current = reduced
      ? 0
      : THREE.MathUtils.damp(lean.current, wantLean, amplitudes.leanDamping, delta)

    n.root.rotation.z = lean.current * DEG

    // --- wheels and discs ---------------------------------------------------
    // omega = v / r, with r straight from the manifest bbox. Integrated over
    // TIME, not progress, deliberately: a machine parked at one scroll position
    // is still travelling, so its wheels must still turn. Wheel phase is not a
    // state anyone can read off the screen, so it does not need the
    // scrub-determinism that disc temperature does.
    const speedMs = Math.max(0, state.speedKph) / 3.6
    if (reduced) {
      wheelPhase.current = 0
    } else {
      wheelPhase.current -= (speedMs / n.frontRadius) * amplitudes.wheelRateScale * delta
    }
    const frontSpin = wheelPhase.current
    // Same road speed, different radius — the rear turns slower. Derived, not
    // copied: r_front / r_rear.
    const rearSpin = frontSpin * (n.frontRadius / n.rearRadius)

    n.frontWheel.rotation.x = frontSpin
    n.frontDisc.rotation.x = frontSpin
    n.rearWheel.rotation.x = rearSpin
    n.rearDisc.rotation.x = rearSpin

    // --- fork compression ---------------------------------------------------
    // Along the raked fork axis (24.65°, regressed from the fork tubes), not
    // straight down. A spring rather than a damp() so the dive overshoots and
    // settles the way a real fork does.
    const forkTarget = reduced
      ? 0
      : amplitudes.forkSag + amplitudes.forkTravel * Math.max(0, Math.min(1, state.brake01))
    const k = amplitudes.forkSettle * amplitudes.forkSettle
    const c = 2 * amplitudes.forkSettle * (1 - amplitudes.forkOvershoot)
    const f = fork.current
    f.v += (forkTarget - f.x) * k * delta - f.v * c * delta
    f.x += f.v * delta

    n.forkCarrier.position
      .copy(rest.current.forkCarrier)
      .addScaledVector(forkAxis, reduced ? 0 : f.x)

    // --- counter-steer ------------------------------------------------------
    // About the steering axis, which is the same raked axis the forks slide
    // along. The sign is deliberately opposite to intuition: you steer RIGHT to
    // fall LEFT. Kept small — this is a detail that reads as correct precisely
    // because nobody notices it.
    const leanFraction = clamp > 0 ? lean.current / clamp : 0
    const steer = reduced ? 0 : -amplitudes.counterSteerDeg * leanFraction * DEG
    n.steerPivot.quaternion.setFromAxisAngle(forkAxis, steer)

    // --- swingarm -----------------------------------------------------------
    // Squats under drive, extends under braking. About the boss at the arm's
    // forward end, not the node origin — see the pivot audit above.
    const swing = reduced
      ? 0
      : (amplitudes.swingarmSquatDeg * state.throttle01 -
          amplitudes.swingarmExtendDeg * state.brake01) *
        DEG
    n.swingarmPivot.rotation.x = swing

    // --- ground contact ----------------------------------------------------
    // Two separate things push the tyres through the floor, and both are
    // corrected here rather than by clamping the amplitudes down until the
    // problem is merely invisible.
    //
    // 1. LEAN. The tyres are square-shouldered cylinders with no crown radius,
    //    so rotating about the contact line drives the outer shoulder straight
    //    through the ground — 42 mm at peak lean. The measured lift rides the
    //    machine up onto its shoulder instead.
    //
    // 2. SWINGARM SQUAT. Rotating the arm about its pivot swings the rear axle
    //    through an arc 0.74 m long, so a 1.9° squat drops the axle 24 mm. On a
    //    real machine the axle stays put and the CHASSIS drops toward it; here
    //    the chassis is the fixed root, so the same relative motion has to come
    //    out as a lift of the whole machine. Without this the rear tyre sank
    //    24 mm into the floor under throttle — measured at chapters 02 and 03.
    const dy = rest.current.rearAxleY
    const dz = rest.current.rearAxleZ
    const axleY = dy * Math.cos(swing) - dz * Math.sin(swing)
    // Positive = the arc carried the axle downward.
    const axleDrop = Math.max(0, dy - axleY)

    // A vertical displacement inside the leaned machine projects onto world Y
    // by cos(lean), so the correction has to be scaled the same way.
    n.root.position.y = leanLift(lean.current) + axleDrop * Math.cos(lean.current * DEG)

    // --- brake disc heat ----------------------------------------------------
    applyDiscHeat(DISC_HEAT_MATERIALS.front, state.frontDiscTemp, heatRamp, heatColor, stopA, stopB)
    applyDiscHeat(DISC_HEAT_MATERIALS.rear, state.rearDiscTemp, heatRamp, heatColor, stopA, stopB)
  })

  return null
}

/**
 * Blackbody-ish ramp evaluated into `out`. No allocation: the three Colors are
 * owned by the component and reused every frame.
 */
function rampColor(temp01: number, out: THREE.Color, a: THREE.Color, b: THREE.Color): THREE.Color {
  const stops = HEAT_COLOR_STOPS
  let i = 0
  while (i < stops.length - 2 && temp01 > stops[i + 1].at) i++
  const lo = stops[i]
  const hi = stops[i + 1]
  const span = hi.at - lo.at
  const t = span <= 0 ? 0 : Math.max(0, Math.min(1, (temp01 - lo.at) / span))
  a.set(lo.hex)
  b.set(hi.hex)
  return out.copy(a).lerp(b, t)
}

/**
 * Writes temperature onto a disc's materials.
 *
 * NO LIGHT IS ADDED. This is emissive plus the existing bloom pass and nothing
 * else. A light here would change the `<Environment>` signature and re-trigger
 * a PMREM convolution every frame — the documented route back to 11fps.
 */
function applyDiscHeat(
  materials: THREE.MeshStandardMaterial[],
  temp01: number,
  ramp: HeatRamp,
  color: THREE.Color,
  a: THREE.Color,
  b: THREE.Color,
): void {
  if (!materials.length) return
  const t = Math.max(0, Math.min(1, temp01))
  const intensity = heatIntensity(t, ramp)
  const rough = heatRoughness(t, ramp)
  rampColor(t, color, a, b)

  for (const mat of materials) {
    mat.emissive.copy(color)
    mat.emissiveIntensity = intensity
    // Hot metal is not the same surface as cold metal: the oxide layer that
    // forms scatters, so the disc goes duller as it goes brighter.
    mat.roughness = rough
    // No needsUpdate: emissive, emissiveIntensity and roughness are all
    // uniforms, not defines. Setting needsUpdate here would recompile the
    // shader every frame.
  }
}
