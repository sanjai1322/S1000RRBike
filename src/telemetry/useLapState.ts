/**
 * useLapState.ts — the one live lap-state instance.
 *
 * Owned once at the top of the tree (App.tsx) and passed down, exactly like
 * `useScrollProgress` and `useInteractionBridge`. Calling it twice would give
 * the rig and the HUD two different machines.
 *
 * Imports nothing from `three` or `@react-three/*` on purpose: the telemetry
 * HUD lives in the content layer, which is not allowed to import from
 * `components/three/`. The rig (which does import three) writes into this;
 * the HUD reads from it.
 *
 * State lives in a ref, never in React state. A `setState` per frame would
 * re-render the whole tree and re-key the `<Environment>` — the exact
 * PMREM-per-frame trap that cost 11fps in Prompt 02.
 *
 * ============================================================================
 * Everything in here is SIMULATED. See lapTrace.ts.
 * ============================================================================
 */

import { useMemo, useRef } from 'react'
import { buildHeatCurve, sampleCurve, HEAT_MODEL } from './brakeHeat'
import type { HeatCurve, HeatModel } from './brakeHeat'
import { makeLapSample, sampleLap } from './lapTrace'
import type { LapSample } from './lapTrace'

/** The live machine state, read by the rig and by the HUD. */
export interface LapState extends LapSample {
  /** Normalised front disc temperature, 0–1. */
  frontDiscTemp: number
  /** Normalised rear disc temperature, 0–1. */
  rearDiscTemp: number
  /**
   * 0 = fully settled (inspect mode: upright, idle, cold-ish).
   * 1 = fully running the lap.
   * Damped, so entering and leaving inspect mode is a continuous transition
   * rather than a snap.
   */
  lapBlend: number
  /** True when the values are frozen because reduced motion is on. */
  reducedMotion: boolean
}

export interface LapController {
  state: React.RefObject<LapState>
  /** The precomputed thermal lookup. Exposed for reporting and leva. */
  heat: HeatCurve
  /**
   * Advances the live state. Called ONCE per frame, by MachineRig, from
   * inside useFrame.
   *
   * @param progress  scroll progress, 0–1
   * @param delta     seconds since the previous frame (already clamped)
   * @param settled   true while inspect mode wants the machine level and idle
   * @param reduced   reduced-motion preference
   */
  update: (progress: number, delta: number, settled: boolean, reduced: boolean) => LapState
}

/** The state a settled (inspect-mode) machine holds: level, idling, cold. */
const SETTLED: Omit<LapSample, 'progress'> = {
  speedKph: 0,
  throttle01: 0,
  brake01: 0,
  leanDeg: 0,
  gear: 0,
  rpm: 1150,
}

function makeState(): LapState {
  return {
    ...makeLapSample(),
    ...SETTLED,
    frontDiscTemp: 0,
    rearDiscTemp: 0,
    lapBlend: 1,
    reducedMotion: false,
  }
}

/** How fast the lap settles into / out of inspect mode. */
const SETTLE_DAMPING = 2.8

/**
 * Disc temperature held under reduced motion.
 *
 * Fixed, not sampled: a temperature that changed chapter to chapter would make
 * the discs brighten and dim as the user scrolled, which is the pulsing that
 * reduced motion exists to prevent. Zero also keeps the emissive at exactly
 * zero, so nothing reaches the bloom pass. The HUD reads the same value, so
 * the readout and the machine still agree with each other.
 */
const REDUCED_DISC_TEMP = 0

/** Frame-rate independent exponential approach. Same maths as THREE.MathUtils.damp. */
function damp(current: number, target: number, lambda: number, dt: number): number {
  return target + (current - target) * Math.exp(-lambda * dt)
}

export function useLapState(model: HeatModel = HEAT_MODEL): LapController {
  const state = useRef<LapState>(makeState())

  // Built once. ~1 ms for 1024 samples × 8 substeps × 2 discs.
  const heat = useMemo(() => {
    const curve = buildHeatCurve(model)
    if (import.meta.env.DEV) {
      console.log(
        `[lap] thermal curve precomputed — raw front peak ${curve.rawFrontPeak.toFixed(3)}, ` +
          `raw rear peak ${curve.rawRearPeak.toFixed(3)}, front peak at progress ` +
          `${curve.frontPeakProgress.toFixed(3)} (normalised to ${model.peakTemp}). SIMULATED.`,
      )
    }
    return curve
  }, [model])

  // Reused across frames — the sampler writes into it rather than allocating.
  const scratch = useRef<LapSample>(makeLapSample())

  const update = (progress: number, delta: number, settled: boolean, reduced: boolean): LapState => {
    const s = state.current
    s.reducedMotion = reduced

    const raw = sampleLap(progress, scratch.current)

    // Inspect mode settles the machine to level and idle so the user inspects a
    // stationary object. Damped rather than snapped, and driven from ONE blend
    // factor so nothing can settle at a different rate to anything else.
    const targetBlend = settled ? 0 : 1
    s.lapBlend = reduced ? targetBlend : damp(s.lapBlend, targetBlend, SETTLE_DAMPING, delta)
    if (Math.abs(s.lapBlend - targetBlend) < 0.001) s.lapBlend = targetBlend
    const b = s.lapBlend

    s.progress = raw.progress
    s.speedKph = SETTLED.speedKph + (raw.speedKph - SETTLED.speedKph) * b
    s.throttle01 = SETTLED.throttle01 + (raw.throttle01 - SETTLED.throttle01) * b
    s.brake01 = SETTLED.brake01 + (raw.brake01 - SETTLED.brake01) * b
    s.leanDeg = SETTLED.leanDeg + (raw.leanDeg - SETTLED.leanDeg) * b
    s.rpm = SETTLED.rpm + (raw.rpm - SETTLED.rpm) * b
    // Gear is discrete: it reads as neutral only once the machine has actually
    // stopped, not partway through the blend.
    s.gear = b < 0.5 ? SETTLED.gear : raw.gear

    // Temperature comes from the precomputed table, never integrated here.
    // Sampling a lookup is exactly reversible under scrubbing; integrating is
    // not. See brakeHeat.ts.
    s.frontDiscTemp = reduced ? REDUCED_DISC_TEMP : sampleCurve(heat.front, raw.progress) * b
    s.rearDiscTemp = reduced ? REDUCED_DISC_TEMP : sampleCurve(heat.rear, raw.progress) * b

    return s
  }

  return { state, heat, update }
}
