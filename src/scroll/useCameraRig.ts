/**
 * useCameraRig.ts — turns scroll progress into camera motion.
 *
 * Two layers, deliberately:
 *
 *   1. A GSAP timeline, scrubbed by ScrollTrigger, writes into a plain mutable
 *      object (`desired`). Nothing here touches the camera. Per-waypoint eases
 *      come from the timeline, which is why `ease` lives in waypoints.ts.
 *   2. useFrame damps the *actual* camera toward `desired` with
 *      THREE.MathUtils.damp — frame-rate independent, unlike lerp(a, b, 0.1),
 *      which converges roughly twice as fast at 144fps as at 60fps and makes
 *      the site feel different on different machines.
 *
 * Layer 2 is what makes the motion feel heavy and mechanical. Scrubbing the
 * camera directly reads sharp and cheap. The damping coefficients are the
 * single strongest control over how the whole site feels, so they are on leva.
 */

import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { orbitPosition } from '../config/look'
import type { LookConfig, Vec3 } from '../config/look'
import { BOUNDS_TARGET, collectLookPaths, WAYPOINTS } from './waypoints'
import type { Waypoint } from './waypoints'
import type { Manifest } from '../hooks/useManifest'

/** The mutable state the timeline writes and the camera chases. */
export interface RigState {
  azimuth: number
  elevation: number
  distance: number
  targetX: number
  targetY: number
  targetZ: number
  /** What the camera orbits. Interpolated, so orbit origin can move smoothly. */
  centreX: number
  centreY: number
  centreZ: number
  fov: number
  /** Interpolated look overrides, keyed by dot-path. */
  look: Record<string, number>
}

export interface RigDamping {
  /** Higher = snappier. Position/orbit. */
  position: number
  /** Usually slower than position — a target that lags reads as weight. */
  target: number
  fov: number
  look: number
}

function getByPath(obj: unknown, path: string): number | undefined {
  const value = path.split('.').reduce<unknown>((acc, key) => {
    if (acc && typeof acc === 'object') return (acc as Record<string, unknown>)[key]
    return undefined
  }, obj)
  return typeof value === 'number' ? value : undefined
}

/**
 * Resolves a waypoint's target to a world-space point.
 * Strings are manifest `cameraTargets` keys; anything else is explicit.
 */
export function resolveTarget(wp: Waypoint, manifest: Manifest): Vec3 {
  let base: Vec3
  if (typeof wp.target === 'string') {
    if (wp.target === BOUNDS_TARGET) {
      // The bike's overall bounds centre — the same origin the light rig and
      // look.ts's hero target offset are measured from. Not a cameraTargets
      // key, but still straight from the manifest.
      base = manifest.bounds.center
    } else {
      const entry = manifest.cameraTargets[wp.target]
      if (!entry) {
        throw new Error(
          `waypoint "${wp.id}" targets "${wp.target}", which is not a key in manifest.cameraTargets ` +
            `(have: ${Object.keys(manifest.cameraTargets).join(', ')}, or "${BOUNDS_TARGET}")`,
        )
      }
      base = entry.centroid
    }
  } else {
    base = wp.target
  }
  const off = wp.targetOffset ?? [0, 0, 0]
  return [base[0] + off[0], base[1] + off[1], base[2] + off[2]]
}

/**
 * Waypoint values split into the two objects the timeline tweens.
 *
 * They are separate because GSAP treats a vars key as a literal property name —
 * it does not walk dot-paths. Emitting `{'look.post.bloom.intensity': 0.9}`
 * against the rig state creates a flat property of that name that nothing ever
 * reads, and the deltas silently never animate. Tweening `desired.look`
 * directly works because that object really does have `post.bloom.intensity`
 * as a key.
 */
function waypointToVars(wp: Waypoint, manifest: Manifest, paths: string[], look: LookConfig) {
  const target = resolveTarget(wp, manifest)
  const centre = wp.orbitAround === 'target' ? target : manifest.bounds.center
  const cam: Record<string, number> = {
    azimuth: wp.placement.azimuthDeg,
    elevation: wp.placement.elevationDeg,
    distance: wp.placement.distance,
    targetX: target[0],
    targetY: target[1],
    targetZ: target[2],
    centreX: centre[0],
    centreY: centre[1],
    centreZ: centre[2],
    fov: wp.fov,
  }
  // Any path a waypoint does not specify falls back to the base look value, so
  // deltas always animate back out rather than sticking.
  const lookVars: Record<string, number> = {}
  for (const path of paths) {
    lookVars[path] = wp.look?.[path] ?? getByPath(look, path) ?? 0
  }
  return { cam, look: lookVars }
}

export interface CameraRigOptions {
  manifest: Manifest
  look: LookConfig
  waypoints?: Waypoint[]
  /**
   * Skips damping and snaps to discrete waypoints.
   * Damping coefficients are not needed here — they are applied per-frame by
   * dampRigState in the render loop, not when the timeline is built.
   */
  reducedMotion: boolean
}

export interface CameraRig {
  /** Scroll-driven values. Written by the timeline, read by the frame loop. */
  desired: React.RefObject<RigState>
  /** The damped values actually applied to the camera. */
  current: React.RefObject<RigState>
  /** Recomputes the timeline (e.g. after the manifest resolves). */
  rebuild: () => void
  /**
   * Writes a world-space camera position/target back into `current`, so the
   * damping continues from wherever the user left the camera. Used by the
   * OrbitControls handoff.
   */
  syncFromWorld: (position: THREE.Vector3, target: THREE.Vector3) => void
  /** Spherical→world for the current damped state. */
  positionFor: (state: RigState) => Vec3
  /** Discards damping and jumps `current` to `desired`. Used by the reset. */
  snapToDesired: () => void
  /**
   * Writes one waypoint's values straight into `desired`, bypassing the
   * timeline. Used by the reduced-motion path, which resolves to discrete
   * per-section positions instead of continuous interpolation.
   */
  applyWaypointToDesired: (index: number) => void
}

export function useCameraRig({
  manifest,
  look,
  waypoints = WAYPOINTS,
  reducedMotion,
}: CameraRigOptions): CameraRig {
  const paths = useMemo(() => collectLookPaths(waypoints), [waypoints])
  const centre = manifest.bounds.center as Vec3
  const frontAxis = manifest.frontAxis

  const makeState = (): RigState => {
    const first = waypoints[0]
    const target = resolveTarget(first, manifest)
    const c = first.orbitAround === 'target' ? target : centre
    const lookState: Record<string, number> = {}
    for (const p of paths) lookState[p] = first.look?.[p] ?? getByPath(look, p) ?? 0
    return {
      azimuth: first.placement.azimuthDeg,
      elevation: first.placement.elevationDeg,
      distance: first.placement.distance,
      targetX: target[0],
      targetY: target[1],
      targetZ: target[2],
      centreX: c[0],
      centreY: c[1],
      centreZ: c[2],
      fov: first.fov,
      look: lookState,
    }
  }

  const desired = useRef<RigState>(makeState())
  const current = useRef<RigState>(makeState())
  const rebuildRef = useRef<() => void>(() => {})

  useEffect(() => {
    // gsap.context scopes every tween and ScrollTrigger created inside it, so
    // revert() on unmount guarantees nothing is left writing to a disposed
    // camera. A leaked scrubbing ScrollTrigger is the classic cause of a scene
    // that stutters "mysteriously" after a few hot reloads.
    const ctx = gsap.context(() => {
      const proxy = desired.current as unknown as Record<string, unknown>

      const tl = gsap.timeline({
        defaults: { overwrite: 'auto' },
        scrollTrigger: {
          trigger: document.documentElement,
          start: 0,
          end: () => ScrollTrigger.maxScroll(window),
          // Always scrubbed. `scrub: false` makes the timeline *play* on enter
          // instead of tracking scroll, which sends the camera off to the last
          // waypoint regardless of where the user actually is. The reduced
          // motion path is handled in CameraRig by overriding `desired` with
          // discrete waypoint values, not by changing how the timeline runs.
          scrub: true,
          invalidateOnRefresh: true,
        },
      })

      const lookProxy = desired.current.look

      // Seed at waypoint 0 so progress 0 is exactly the hero framing.
      const first = waypointToVars(waypoints[0], manifest, paths, look)
      tl.set(proxy, first.cam, 0)
      if (paths.length) tl.set(lookProxy, first.look, 0)

      for (let i = 1; i < waypoints.length; i++) {
        const prev = waypoints[i - 1]
        const wp = waypoints[i]
        const duration = Math.max(0.0001, wp.progress - prev.progress)
        const vars = waypointToVars(wp, manifest, paths, look)
        const ease = wp.ease
        tl.to(proxy, { ...vars.cam, duration, ease }, prev.progress)
        if (paths.length) tl.to(lookProxy, { ...vars.look, duration, ease }, prev.progress)
      }
    })

    rebuildRef.current = () => ScrollTrigger.refresh()
    return () => ctx.revert()
  }, [manifest, look, waypoints, paths, reducedMotion])

  const positionFor = (state: RigState): Vec3 =>
    orbitPosition(
      {
        azimuthDeg: state.azimuth,
        elevationDeg: state.elevation,
        distance: state.distance,
      },
      [state.centreX, state.centreY, state.centreZ],
      frontAxis,
    )

  /**
   * Converts a world position back into the rig's spherical parameters.
   * Azimuth is unwrapped to stay near the existing value, otherwise handing
   * back from OrbitControls can spin the camera the long way round.
   */
  const syncFromWorld = (position: THREE.Vector3, target: THREE.Vector3) => {
    // Measured against the rig's *current* orbit centre, not the bounds centre,
    // so the handoff back is exact even mid-transition between orbit origins.
    const c0 = current.current
    const dx = position.x - c0.centreX
    const dy = position.y - c0.centreY
    const dz = position.z - c0.centreZ
    const distance = Math.sqrt(dx * dx + dy * dy + dz * dz) || 0.001
    const elevation = THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(dy / distance, -1, 1)))

    // Inverse of orbitPosition: phi = frontPhase + azimuth, dir = (sin, cos).
    const phi = Math.atan2(dx, dz)
    const frontPhase = frontAxis === '-Z' ? Math.PI : 0
    let azimuth = THREE.MathUtils.radToDeg(phi - frontPhase)

    const prev = current.current.azimuth
    while (azimuth - prev > 180) azimuth -= 360
    while (azimuth - prev < -180) azimuth += 360

    const c = current.current
    c.azimuth = azimuth
    c.elevation = elevation
    c.distance = distance
    c.targetX = target.x
    c.targetY = target.y
    c.targetZ = target.z
  }

  const snapToDesired = () => {
    const c = current.current
    const d = desired.current
    c.azimuth = d.azimuth
    c.elevation = d.elevation
    c.distance = d.distance
    c.targetX = d.targetX
    c.targetY = d.targetY
    c.targetZ = d.targetZ
    c.fov = d.fov
    for (const key in d.look) c.look[key] = d.look[key]
  }

  const applyWaypointToDesired = (index: number) => {
    const wp = waypoints[Math.max(0, Math.min(waypoints.length - 1, index))]
    const vars = waypointToVars(wp, manifest, paths, look)
    const d = desired.current as unknown as Record<string, number>
    for (const key in vars.cam) d[key] = vars.cam[key]
    for (const key in vars.look) desired.current.look[key] = vars.look[key]
  }

  return {
    desired,
    current,
    rebuild: () => rebuildRef.current(),
    syncFromWorld,
    positionFor,
    snapToDesired,
    applyWaypointToDesired,
  }
}

/**
 * Frame-rate independent damping step for the whole rig state.
 * Returns nothing; mutates `current` toward `desired`.
 */
export function dampRigState(
  current: RigState,
  desired: RigState,
  damping: RigDamping,
  delta: number,
  immediate: boolean,
): void {
  const d = THREE.MathUtils.damp
  if (immediate) {
    current.azimuth = desired.azimuth
    current.elevation = desired.elevation
    current.distance = desired.distance
    current.targetX = desired.targetX
    current.targetY = desired.targetY
    current.targetZ = desired.targetZ
    current.centreX = desired.centreX
    current.centreY = desired.centreY
    current.centreZ = desired.centreZ
    current.fov = desired.fov
    for (const key of Object.keys(desired.look)) current.look[key] = desired.look[key]
    return
  }

  // Unwrap azimuth so a move across the ±180° seam takes the short way.
  let goal = desired.azimuth
  while (goal - current.azimuth > 180) goal -= 360
  while (goal - current.azimuth < -180) goal += 360

  current.azimuth = d(current.azimuth, goal, damping.position, delta)
  current.elevation = d(current.elevation, desired.elevation, damping.position, delta)
  current.distance = d(current.distance, desired.distance, damping.position, delta)

  current.targetX = d(current.targetX, desired.targetX, damping.target, delta)
  current.targetY = d(current.targetY, desired.targetY, damping.target, delta)
  current.targetZ = d(current.targetZ, desired.targetZ, damping.target, delta)

  // The orbit origin tracks with position, so a change of orbit centre reads
  // as one continuous move rather than the camera jumping to a new pivot.
  current.centreX = d(current.centreX, desired.centreX, damping.position, delta)
  current.centreY = d(current.centreY, desired.centreY, damping.position, delta)
  current.centreZ = d(current.centreZ, desired.centreZ, damping.position, delta)

  current.fov = d(current.fov, desired.fov, damping.fov, delta)

  for (const key of Object.keys(desired.look)) {
    current.look[key] = d(current.look[key] ?? desired.look[key], desired.look[key], damping.look, delta)
  }
}
