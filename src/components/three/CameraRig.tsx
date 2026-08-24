/**
 * CameraRig.tsx — owns the camera.
 *
 * Reads scroll progress, damps the camera toward the scrubbed rig state, and
 * hands control to OrbitControls at the interactive waypoint. No camera value
 * appears in this file: everything comes from waypoints.ts via useCameraRig.
 */

/* eslint-disable react-hooks/immutability --
   This component's body is a useFrame loop. useFrame runs outside React's
   render/commit cycle, on the renderer's clock, and its whole job is to mutate
   long-lived imperative objects — the camera, OrbitControls, scene.fog — and to
   read per-frame state out of refs. The React compiler rules do not model that
   boundary, so they fire on essentially every line of the loop. Disabled
   deliberately and only for this file. */

import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import { OrbitControls, PerspectiveCamera } from '@react-three/drei'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import { useManifest } from '../../hooks/useManifest'
import type { LookConfig } from '../../config/look'
import { dampRigState, useCameraRig } from '../../scroll/useCameraRig'
import type { RigDamping } from '../../scroll/useCameraRig'
import { BOUNDS_TARGET, interactiveIndex, WAYPOINTS } from '../../scroll/waypoints'
import { applyLookDeltas } from '../../scroll/lookAppliers'
import type { ScrollController } from '../../scroll/useScrollProgress'
import { useBikeRoot, useBikeTargets } from './Bike'

export interface InteractiveLimits {
  /** Degrees from vertical. Keeps the user above the floor and out of the sky. */
  minPolarDeg: number
  maxPolarDeg: number
  /** Degrees either side of the interactive waypoint's azimuth. */
  azimuthRangeDeg: number
  minDistance: number
  maxDistance: number
}

export interface CameraReadout {
  position: [number, number, number]
  target: [number, number, number]
  fov: number
  interactive: boolean
}

interface CameraRigProps {
  look: LookConfig
  scroll: ScrollController
  damping: RigDamping
  limits: InteractiveLimits
  /** How close to the interactive waypoint before control is handed over. */
  interactiveRadius: number
  /** Written every frame for the HUD; never triggers a re-render. */
  readout?: React.RefObject<CameraReadout | null>
  /** Bumped by leva's reset button to re-centre the user's orbit. */
  resetSignal?: number
  /**
   * Free inspect mode. Folded into the SAME `inBand` / `armed` handoff below
   * rather than being a second mechanism — see the comment at the handoff.
   */
  inspect?: boolean
  /** Turns off live target tracking, so the static manifest values can be A/B'd. */
  liveTargets?: boolean
}

const DEG = Math.PI / 180

/**
 * Aspect ratio the waypoints were composed against (16:9).
 *
 * Narrower viewports crop a landscape composition of a 2 m long motorcycle
 * down to a front wheel, so they need compensating. Two options: widen the FOV,
 * or pull the camera back. Widening to fully preserve horizontal FOV needs ~82°
 * on a 9:19.5 phone, which both hits a sane clamp and introduces exactly the
 * wide-angle distortion the brief rejects. Backing off instead keeps the lens
 * character intact, so that is what happens here.
 *
 * The exponent softens it: full linear compensation frames the bike accurately
 * but leaves it small and lost in the frame.
 */
const REFERENCE_ASPECT = 16 / 9
const ASPECT_FALLOFF = 0.5
const MAX_DISTANCE_SCALE = 2.1

function distanceScaleForAspect(aspect: number): number {
  if (aspect >= REFERENCE_ASPECT) return 1
  return Math.min(MAX_DISTANCE_SCALE, Math.pow(REFERENCE_ASPECT / aspect, ASPECT_FALLOFF))
}

export function CameraRig({
  look,
  scroll,
  damping,
  limits,
  interactiveRadius,
  readout,
  resetSignal = 0,
  inspect = false,
  liveTargets = true,
}: CameraRigProps) {
  const manifest = useManifest()
  const scene = useThree((s) => s.scene)
  const size = useThree((s) => s.size)
  const cameraRef = useRef<THREE.PerspectiveCamera>(null)
  const controlsRef = useRef<OrbitControlsImpl>(null)

  /**
   * Live Object3D refs for every manifest camera target, resolved against the
   * RENDERED bike (not gltf.scene — see useBikeTargets).
   *
   * The manifest's centroids were computed with the machine at rest and
   * upright. Once it leans 54° and the forks compress 60 mm, those numbers
   * point at empty space: at peak lean the swingarm centroid is roughly 0.29 m
   * from where the manifest says it is. Targets are therefore re-resolved from
   * live world positions every frame, with the manifest's centroid used only
   * as the rest-pose OFFSET so each waypoint's framing is preserved exactly.
   */
  const bikeTargets = useBikeTargets()
  const bikeRoot = useBikeRoot()
  /**
   * Each target's manifest centroid expressed in that node's own LOCAL space,
   * captured once from the node's rest world matrix.
   *
   * Storing the centroid locally rather than storing a world-space offset is
   * what makes the correction exact under rotation as well as translation:
   * pushing the local point back out through the node's live world matrix
   * gives where that centroid has actually gone, however the node moved.
   */
  const restLocal = useRef<Record<string, THREE.Vector3>>({})
  const scratchA = useRef(new THREE.Vector3())
  const scratchB = useRef(new THREE.Vector3())
  const deltaFrom = useRef(new THREE.Vector3())
  const deltaTo = useRef(new THREE.Vector3())

  const rig = useCameraRig({
    manifest,
    look,
    reducedMotion: scroll.state.current.reducedMotion,
  })

  // `inBand` is "scroll says we are at the interactive waypoint".
  // `armed` is "the camera has actually arrived, so the user may now drive".
  // They are not the same: handing over the instant the band is entered freezes
  // the camera wherever the previous waypoint left it, and the user never sees
  // waypoint 06's framing at all.
  const wasInBand = useRef(false)
  const armed = useRef(false)
  const targetVec = useRef(new THREE.Vector3())
  const desiredPos = useRef(new THREE.Vector3())
  const lastReset = useRef(resetSignal)

  const interactiveIdx = interactiveIndex()
  const interactiveWp = WAYPOINTS[interactiveIdx]

  /**
   * Capture rest-space centroids as soon as the targets resolve.
   *
   * This runs in an effect on mount, before MachineRig has moved anything of
   * consequence: the rig's lean starts damped from 0, its fork spring starts
   * at 0, and wheel phase starts at 0, so the pose at capture time is the rest
   * pose to well under a millimetre.
   */
  useEffect(() => {
    const keys = Object.keys(bikeTargets)
    if (!keys.length) return
    const next: Record<string, THREE.Vector3> = {}
    const inv = new THREE.Matrix4()
    for (const key of keys) {
      const node = bikeTargets[key]
      const entry = manifest.cameraTargets[key]
      if (!node || !entry) continue
      node.updateWorldMatrix(true, false)
      inv.copy(node.matrixWorld).invert()
      next[key] = new THREE.Vector3(...entry.centroid).applyMatrix4(inv)
    }
    restLocal.current = next
  }, [bikeTargets, manifest])

  // Warn once if a waypoint animates something that forces an env re-capture.
  useEffect(() => {
    const risky = /^(env|key|rim|fill|bounce)\./
    const offenders = new Set<string>()
    for (const wp of WAYPOINTS) {
      for (const path of Object.keys(wp.look ?? {})) if (risky.test(path)) offenders.add(path)
    }
    if (offenders.size) {
      console.warn(
        `[CameraRig] waypoint deltas touch ${[...offenders].join(', ')} — these re-key the ` +
          '<Environment> and run a PMREM convolution every frame.',
      )
    }
  }, [])

  /** Centres the orbit limits on wherever the rig currently sits. */
  const armControls = (controls: OrbitControlsImpl) => {
    const c = rig.current.current
    controls.target.set(c.targetX, c.targetY, c.targetZ)
    const frontPhase = manifest.frontAxis === '-Z' ? 180 : 0
    controls.minAzimuthAngle = (frontPhase + c.azimuth - limits.azimuthRangeDeg) * DEG
    controls.maxAzimuthAngle = (frontPhase + c.azimuth + limits.azimuthRangeDeg) * DEG
    controls.minPolarAngle = limits.minPolarDeg * DEG
    controls.maxPolarAngle = limits.maxPolarDeg * DEG
    controls.minDistance = limits.minDistance
    controls.maxDistance = limits.maxDistance
    controls.update()
  }

  /**
   * How far a waypoint's subject has actually moved from its rest pose.
   *
   * Returns a world-space delta to add to the interpolated target. Zero for
   * explicit coordinate targets (a fixed point in space is meant to stay
   * fixed) and zero whenever live tracking is off or the node has not
   * resolved yet, so the behaviour degrades to the previous static one rather
   * than to something wrong.
   */
  const subjectDelta = (wp: (typeof WAYPOINTS)[number], out: THREE.Vector3): THREE.Vector3 => {
    out.set(0, 0, 0)
    if (!liveTargets || typeof wp.target !== 'string') return out

    if (wp.target === BOUNDS_TARGET) {
      // No node owns the bounds centre, so it rides the bike root's transform
      // — which is exactly where lean and the tyre-shoulder lift live.
      if (!bikeRoot) return out
      const c = manifest.bounds.center
      scratchA.current.set(c[0], c[1], c[2])
      scratchB.current.copy(scratchA.current).applyMatrix4(bikeRoot.matrixWorld)
      return out.copy(scratchB.current).sub(scratchA.current)
    }

    const node = bikeTargets[wp.target]
    const local = restLocal.current[wp.target]
    const entry = manifest.cameraTargets[wp.target]
    if (!node || !local || !entry) return out

    scratchB.current.copy(local).applyMatrix4(node.matrixWorld)
    return out.copy(scratchB.current).sub(scratchA.current.set(...entry.centroid))
  }

  useFrame((_, rawDelta) => {
    const camera = cameraRef.current
    const controls = controlsRef.current
    if (!camera) return

    // A backgrounded tab returns with a huge delta that would teleport the
    // camera in a single step.
    const delta = Math.min(rawDelta, 1 / 20)
    const s = scroll.state.current
    const reduced = s.reducedMotion

    // Reduced motion: resolve to the nearest waypoint and hold it, rather than
    // interpolating continuously between them. The scrubbed timeline still
    // runs, but its output is overwritten here every frame, so the camera has
    // exactly one discrete position per section.
    if (reduced) rig.applyWaypointToDesired(s.activeIndex)

    // FREE INSPECT MODE — deliberately NOT a second handoff mechanism.
    //
    // Turning inspect on pins the rig's desired state to the interactive
    // waypoint and forces `inBand` true. Everything downstream is the machinery
    // that was already built and proven for chapter 06: the SETTLING branch
    // waits for the camera to actually converge on that framing before it arms,
    // so the user takes over from a composed frame rather than from wherever
    // they happened to be scrolled; and leaving takes the same
    // `syncFromWorld()` path out, so control returns continuously.
    //
    // Pinning `desired` is also what makes entry safe from a close-up chapter.
    // Arming at chapter 02's 0.86 m framing would hand OrbitControls a distance
    // outside its own 1.9–5.5 m limits and it would snap the camera outward.
    // Settling to the interactive waypoint first means the limits always match
    // where the camera already is.
    if (inspect) rig.applyWaypointToDesired(interactiveIdx)

    const inBand =
      inspect ||
      (!!interactiveWp && Math.abs(s.progress - interactiveWp.progress) < interactiveRadius)

    // --- handoff, both directions ----------------------------------------
    if (!inBand && wasInBand.current) {
      // LEAVING: write the user's camera back into the damped state. No blend
      // factor needed — damping already interpolates from `current`, and
      // `current` is now exactly where the user left the camera.
      if (controls && armed.current) rig.syncFromWorld(camera.position, controls.target)
      armed.current = false
    }

    if (inBand && !armed.current) {
      // SETTLING: still rig-driven. Arm only once the camera has actually
      // converged on the waypoint, so the user takes over from the composed
      // frame rather than from wherever the last move happened to end.
      const aspectScale = distanceScaleForAspect(size.width / size.height)
      const d = rig.desired.current
      const [dx, dy, dz] = rig.positionFor(
        aspectScale === 1 ? d : { ...d, distance: d.distance * aspectScale },
      )
      desiredPos.current.set(dx, dy, dz)
      const converged =
        camera.position.distanceTo(desiredPos.current) < 0.06 &&
        Math.abs(rig.current.current.fov - rig.desired.current.fov) < 0.5
      if (converged && controls) {
        armControls(controls)
        armed.current = true
      }
    }

    if (controls && armed.current && resetSignal !== lastReset.current) {
      lastReset.current = resetSignal
      rig.snapToDesired()
      const [px, py, pz] = rig.positionFor(rig.current.current)
      camera.position.set(px, py, pz)
      armControls(controls)
    }

    const userDriving = inBand && armed.current
    if (controls && controls.enabled !== userDriving) {
      controls.enabled = userDriving
      document.body.classList.toggle('orbit-mode', userDriving)
    }

    wasInBand.current = inBand

    // --- drive -------------------------------------------------------------
    if (userDriving) {
      // The user owns position and target. Keep FOV and the look deltas on the
      // rig so lighting still resolves to this waypoint while they orbit, and
      // mirror their target into rig state so the HUD stays truthful and the
      // handoff back starts from real values.
      const c = rig.current.current
      if (controls) {
        c.targetX = controls.target.x
        c.targetY = controls.target.y
        c.targetZ = controls.target.z
        // While the user drives, the controls' target IS the look-at point —
        // no live subject correction, or the camera would drift under their
        // hands as the machine settles.
        targetVec.current.copy(controls.target)
      }
      c.fov = THREE.MathUtils.damp(c.fov, rig.desired.current.fov, damping.fov, delta)
      for (const key in rig.desired.current.look) {
        c.look[key] = THREE.MathUtils.damp(
          c.look[key] ?? rig.desired.current.look[key],
          rig.desired.current.look[key],
          damping.look,
          delta,
        )
      }
      if (Math.abs(camera.fov - c.fov) > 0.001) {
        camera.fov = c.fov
        camera.updateProjectionMatrix()
      }
    } else {
      dampRigState(rig.current.current, rig.desired.current, damping, delta, reduced)

      const c = rig.current.current
      // Narrow viewports back the camera off rather than widening the lens.
      const aspectScale = distanceScaleForAspect(size.width / size.height)
      const [px, py, pz] = rig.positionFor(
        aspectScale === 1 ? c : { ...c, distance: c.distance * aspectScale },
      )
      camera.position.set(px, py, pz)

      // --- live subject tracking ------------------------------------------
      // The damped target is the manifest's REST centroid. Add how far the
      // real subject has moved since, interpolated across the same waypoint
      // pair and by the same `local` fraction the timeline is using — so a
      // transition between two waypoints with different subjects blends their
      // corrections instead of snapping between them.
      const dFrom = subjectDelta(WAYPOINTS[s.segmentIndex], deltaFrom.current)
      const dTo = subjectDelta(
        WAYPOINTS[Math.min(s.segmentIndex + 1, WAYPOINTS.length - 1)],
        deltaTo.current,
      )
      const u = reduced ? 0 : s.local
      targetVec.current.set(
        c.targetX + dFrom.x + (dTo.x - dFrom.x) * u,
        c.targetY + dFrom.y + (dTo.y - dFrom.y) * u,
        c.targetZ + dFrom.z + (dTo.z - dFrom.z) * u,
      )
      camera.lookAt(targetVec.current)

      if (Math.abs(camera.fov - c.fov) > 0.001) {
        camera.fov = c.fov
        camera.updateProjectionMatrix()
      }
    }

    // --- animated look deltas, applied imperatively ------------------------
    applyLookDeltas(rig.current.current.look)

    // Fog is handled here rather than in the generic applier because it has to
    // track the aspect distance compensation: pushing the camera back on a
    // portrait viewport without moving the fog with it drops the whole machine
    // into the fade.
    const fog = scene.fog as THREE.Fog | null
    if (fog) {
      const scale = distanceScaleForAspect(size.width / size.height)
      const animated = rig.current.current.look
      fog.near = (animated['fog.near'] ?? look.fog.near) * scale
      fog.far = (animated['fog.far'] ?? look.fog.far) * scale
    }

    if (readout) {
      readout.current = {
        position: [camera.position.x, camera.position.y, camera.position.z],
        // The point actually looked at, including the live subject correction,
        // so the HUD stays truthful about where the camera is pointed.
        target: [targetVec.current.x, targetVec.current.y, targetVec.current.z],
        fov: camera.fov,
        interactive: userDriving,
      }
    }
  })

  return (
    <>
      <PerspectiveCamera
        ref={cameraRef}
        makeDefault
        fov={look.camera.fov}
        near={look.camera.near}
        far={look.camera.far}
      />
      {/* Always mounted, enabled imperatively — toggling this through React
          state would re-render the tree on every handoff. */}
      <OrbitControls
        ref={controlsRef}
        enabled={false}
        enableDamping
        dampingFactor={0.075}
        enablePan={false}
        makeDefault={false}
      />
    </>
  )
}
