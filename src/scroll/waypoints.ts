/**
 * waypoints.ts — the camera journey, as data.
 *
 * This file is the single source of truth for the choreography. Adding a
 * waypoint, reordering the journey or retiming a section is a pure edit here;
 * no component contains camera values, and there is not a single `gsap.to()`
 * outside the rig that builds its timeline from this array.
 *
 * Positions are spherical — (azimuth, elevation, distance) measured from the
 * bike's FRONT direction, which comes from `manifest.frontAxis` at runtime,
 * exactly like the light rig in Lighting.tsx. Cartesian coordinates would break
 * if the model's orientation ever changed; spherical does not.
 *
 * Targets are manifest `cameraTargets` keys. They resolve to that node's
 * world-space centroid at runtime, so no node name or coordinate is duplicated
 * here.
 */

import { HERO_WAYPOINT } from '../config/look'
import type { Vec3 } from '../config/look'
import type { FinishId } from '../config/finishes'

/**
 * A partial override of numeric leaves in LookConfig, addressed by dot-path.
 *
 * PERFORMANCE CONSTRAINT — read before adding entries. The <Environment>
 * capture is bounded at 24 frames and keyed on a signature of the light values.
 * Animating anything under `env.*`, `key.*`, `rim.*`, `fill.*` or `bounce.*`
 * re-triggers a full PMREM convolution every frame and drops the scene to
 * ~11fps (measured in Prompt 02). Restrict deltas to values that are applied
 * imperatively and need no re-capture: `post.*` and `fog.*`.
 *
 * The interpolator itself is generic — it will interpolate any numeric leaf.
 * The applier warns (once) if a path would require an environment re-capture.
 */
export type LookDelta = Record<string, number>

/**
 * Special target key: the bike's overall bounds centre, rather than a
 * cameraTargets node. This is the origin the light rig and look.ts's hero
 * target offset are both measured from, so waypoint 01 uses it to reproduce
 * the tuned static frame exactly.
 */
export const BOUNDS_TARGET = 'bounds' as const

export interface Waypoint {
  id: string
  /** Position on the 0–1 scroll timeline. Must be ascending across the array. */
  progress: number
  /** Camera placement relative to the bike's front direction. */
  placement: {
    azimuthDeg: number
    elevationDeg: number
    distance: number
  }
  /**
   * What the camera orbits, and therefore what `distance` is measured from.
   *
   * 'bounds' (default) orbits the bike's overall centre — right for wide shots
   * of the whole machine, and what look.ts's hero framing assumes.
   * 'target' orbits the resolved target itself, so `distance` means "how far
   * from the thing I am looking at". Close-ups need this: orbiting the bounds
   * centre while looking at the headlight makes the real subject distance vary
   * with the target offset, and the number stops being tunable.
   */
  orbitAround?: 'bounds' | 'target'
  /**
   * A key in `manifest.cameraTargets`, or an explicit world-space point.
   * Strings resolve to that node's centroid.
   */
  target: string | Vec3
  /** Offset applied after target resolution, in metres. Frames the subject. */
  targetOffset?: Vec3
  fov: number
  /** GSAP ease used for the segment arriving AT this waypoint. */
  ease: string
  /** Hands camera control to the user while this waypoint is active. */
  interactive?: boolean
  /** Partial overrides of look.ts numeric leaves, by dot-path. */
  look?: LookDelta
  /** Optional paint finish for this waypoint */
  finish?: FinishId
}

/**
 * The seven-stop journey.
 *
 * Timing is deliberately uneven: the INTRO→SPECIFICATIONS move is small and
 * slow so that DESIGN and PERFORMANCE read as large by comparison, and
 * INTERACTIVE gets a wide, flat band so the user has room to stop and orbit
 * without immediately scrolling out of it.
 */
export const WAYPOINTS: Waypoint[] = [
  {
    // 01 — INTRO. The tuned hero framing from look.ts, verbatim, so progress 0
    // is pixel-identical to the static frame from Prompt 02.
    id: 'intro',
    progress: 0,
    placement: {
      azimuthDeg: HERO_WAYPOINT.azimuthDeg,
      elevationDeg: HERO_WAYPOINT.elevationDeg,
      distance: HERO_WAYPOINT.distance,
    },
    target: BOUNDS_TARGET,
    targetOffset: HERO_WAYPOINT.target,
    fov: HERO_WAYPOINT.fov,
    ease: 'none',
    finish: '02_blue',
  },

  {
    // 02 — SPECIFICATIONS. Deliberately small: a modest push in and a few
    // degrees of rotation. Restraint here is what makes DESIGN feel like a
    // real move rather than more of the same.
    id: 'specifications',
    progress: 0.16,
    placement: { azimuthDeg: 52, elevationDeg: 11, distance: 2.62 },
    target: 'hero',
    targetOffset: [0.3, 0.0, -0.12],
    fov: 30,
    ease: 'power1.inOut',
    look: {
      'post.vignette.darkness': 1.1,
    },
    finish: '02_blue',
  },

  {
    // 03 — DESIGN. Travel to the front fairing: close, low, aggressive, with
    // the headlight as the focal point. This is where the authored headlight
    // emissive earns its place, so bloom comes up and the vignette tightens.
    id: 'design',
    progress: 0.34,
    placement: { azimuthDeg: 18, elevationDeg: -4, distance: 0.86 },
    orbitAround: 'target',
    target: 'headlight',
    targetOffset: [0.06, -0.02, 0.05],
    fov: 38,
    ease: 'power2.inOut',
    look: {
      'post.bloom.intensity': 0.95,
      'post.bloom.luminanceThreshold': 0.82,
      'post.vignette.darkness': 1.2,
      'fog.far': 5.2,
    },
    finish: '01_red',
  },

  {
    // 04 — TECHNOLOGY. Around and above to the cockpit, looking down into the
    // cluster. The only framing where dials/tacho emissives are visible, so
    // the bloom threshold drops to let the cluster read as lit.
    id: 'technology',
    progress: 0.52,
    // Azimuth is near 180 because the cluster faces REARWARD, toward the
    // rider. Approaching from the front (low azimuth) puts the windscreen
    // between the camera and the dials and frames the tank instead.
    //
    // REFRAMED (Prompt 08). The cluster was small and sat low with the
    // top-right two-thirds of frame empty — bottom-heavy. Pulled in from
    // 0.95 → 0.72 m, elevation lowered 26° → 18° so the cluster rises into
    // the upper-middle of frame (less steep = subject higher in the image),
    // lens tightened 32° → 28°, and a small +Y target offset puts the
    // instrument display centre-top with the switchgear as context beneath.
    placement: { azimuthDeg: 168, elevationDeg: 18, distance: 0.72 },
    orbitAround: 'target',
    target: 'dials',
    targetOffset: [0.0, 0.05, -0.02],
    fov: 28,
    ease: 'power2.inOut',
    look: {
      'post.bloom.intensity': 1.05,
      'post.bloom.luminanceThreshold': 0.7,
      'post.vignette.darkness': 1.25,
      'fog.far': 4.6,
    },
    finish: '02_blue',
  },

  {
    // 05 — PERFORMANCE. Pull wide and low behind the rear of the machine:
    // swingarm, rear disc and rear wheel dominate. The most aggressive
    // composition of the sequence, and the widest lens.
    id: 'performance',
    progress: 0.7,
    placement: { azimuthDeg: 143, elevationDeg: -7, distance: 1.95 },
    target: 'swingarm',
    targetOffset: [0.0, 0.02, 0.1],
    fov: 46,
    ease: 'power2.inOut',
    look: {
      'post.bloom.intensity': 0.8,
      'post.vignette.darkness': 1.15,
      'fog.far': 6.5,
    },
    finish: '04_olive',
  },

  {
    // 06 — INTERACTIVE. A neutral, balanced orbit position — level, mid
    // distance, nothing foreshortened — because the user takes over here and
    // whatever they do next should start from somewhere unopinionated.
    id: 'interactive',
    progress: 0.86,
    placement: { azimuthDeg: 62, elevationDeg: 14, distance: 3.1 },
    target: 'hero',
    targetOffset: [0.0, 0.0, 0.0],
    fov: 34,
    ease: 'power1.inOut',
    interactive: true,
    look: {
      'post.bloom.intensity': 0.7,
      'post.vignette.darkness': 0.95,
      'fog.far': 8.5,
    },
  },

  {
    // 07 — FINAL. Full machine, but swung around to the opposite shoulder from
    // the intro and slightly higher, so it reads as arrival rather than
    // returning to where we started.
    id: 'final',
    progress: 1,
    placement: { azimuthDeg: -46, elevationDeg: 16, distance: 3.5 },
    target: 'hero',
    targetOffset: [-0.34, 0.04, 0.06],
    fov: 29,
    ease: 'power2.inOut',
    look: {
      'post.bloom.intensity': 0.72,
      'post.vignette.darkness': 1.0,
      'fog.far': 7.5,
    },
    finish: '03_white',
  },
]

/** Every look dot-path any waypoint touches. Used to build the tween proxy. */
export function collectLookPaths(waypoints: Waypoint[] = WAYPOINTS): string[] {
  const paths = new Set<string>()
  for (const wp of waypoints) {
    if (!wp.look) continue
    for (const key of Object.keys(wp.look)) paths.add(key)
  }
  return [...paths]
}

/** Index of the waypoint that hands control to the user, or -1. */
export function interactiveIndex(waypoints: Waypoint[] = WAYPOINTS): number {
  return waypoints.findIndex((wp) => wp.interactive)
}

/**
 * Which pair of waypoints a global progress value falls between, and how far
 * along that pair it is.
 */
export function resolveSegment(progress: number, waypoints: Waypoint[] = WAYPOINTS) {
  const p = Math.min(1, Math.max(0, progress))
  let index = 0
  for (let i = 0; i < waypoints.length - 1; i++) {
    if (p >= waypoints[i].progress) index = i
  }
  const from = waypoints[index]
  const to = waypoints[Math.min(index + 1, waypoints.length - 1)]
  const span = to.progress - from.progress
  const local = span > 0 ? Math.min(1, Math.max(0, (p - from.progress) / span)) : 0
  // The "active" waypoint is whichever end of the pair is nearer.
  const activeIndex = local < 0.5 ? index : Math.min(index + 1, waypoints.length - 1)
  return { index, from, to, local, activeIndex, active: waypoints[activeIndex] }
}
