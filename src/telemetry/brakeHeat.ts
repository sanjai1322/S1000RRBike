/**
 * brakeHeat.ts — brake disc temperature, precomputed across the lap.
 *
 * ============================================================================
 * SIMULATED. Derived from the simulated trace in lapTrace.ts. Not measured,
 * not manufacturer data. Any surface displaying a temperature from here must
 * carry the SIMULATED LAP label.
 * ============================================================================
 *
 * WHY THIS IS PRECOMPUTED, NOT INTEGRATED PER FRAME
 *
 * Thermal inertia needs an integral: temperature at any point depends on the
 * whole history of braking before it. The obvious implementation is to
 * integrate in `useFrame` — and it breaks the moment the page is scrubbed:
 *
 *   1. Scrubbing backwards would keep ADDING heat. Running the integration in
 *      reverse does not un-heat, because cooling is not the inverse of
 *      heating; you would arrive back at the top of the page with glowing
 *      discs.
 *   2. The same scroll position would show a different temperature on every
 *      pass, depending on how fast the user got there. Two people looking at
 *      chapter 04 would see different frames.
 *   3. It would be frame-rate dependent unless carefully damped.
 *
 * So the integration runs ONCE, at module load, over the trace's own progress
 * axis, and the result is a lookup table sampled by progress. Deterministic,
 * exactly reversible, and a table read per frame instead of an integration
 * step. Roughly 1 ms of work at startup for 1024 samples × 2 discs.
 *
 * The integration is over PROGRESS, not seconds. That is the honest framing:
 * the lap is parameterised by scroll, so scroll is its time axis.
 */

import { makeLapSample, sampleLap } from './lapTrace'

/** Tunables for the thermal model. Bound to leva by Scene.tsx. */
export interface HeatModel {
  /**
   * Heat added per unit progress at full brake and full speed.
   * Energy into a disc goes as brake force × road speed, so the source term
   * is `brake01 × (v / vRef)`, not brake pressure alone — dragging the brake
   * at walking pace does almost nothing, which is correct.
   */
  heatRate: number
  /** Newton cooling coefficient at zero road speed (still air). */
  coolRateStatic: number
  /** Extra cooling coefficient at reference speed (forced airflow). */
  coolRateAirflow: number
  /**
   * Share of braking energy taken by the FRONT disc. A superbike's front
   * brake does the overwhelming majority of the work under hard braking.
   * At 0.74 the rear disc peaks at 0.51 — a clear deep red beside the front's
   * orange-white — while the front still takes three quarters of the energy.
   */
  frontBias: number
  /**
   * Rear disc thermal mass relative to front. The rear rotor is smaller
   * (0.118 m outer radius vs 0.161 m, measured from the GLB) so it both heats
   * and cools faster for the same energy.
   */
  rearMassRatio: number
  /** The curve is renormalised so its front-disc peak lands exactly here. */
  peakTemp: number
}

export const HEAT_MODEL: HeatModel = {
  heatRate: 26,
  coolRateStatic: 1.6,
  coolRateAirflow: 5.2,
  frontBias: 0.74,
  rearMassRatio: 0.55,
  peakTemp: 1,
}

/** Speed the source and cooling terms are normalised against. */
const REFERENCE_SPEED_KPH = 210

/** Samples across 0–1. 1024 gives ~0.001 progress resolution. */
const RESOLUTION = 1024

export interface HeatCurve {
  front: Float32Array
  rear: Float32Array
  /** The raw integrated front peak, before renormalisation. Diagnostic. */
  rawFrontPeak: number
  rawRearPeak: number
  /** Progress at which the front disc is hottest. */
  frontPeakProgress: number
}

/**
 * Integrates the thermal model across the trace.
 *
 * dT/dp = heatRate · brake · (v/vRef) / mass  −  T · (coolStatic + coolAir·(v/vRef)) / mass
 *
 * The lap starts cold (T = 0 at progress 0), which is the correct state for
 * chapter 00: a machine that has not braked yet.
 */
export function buildHeatCurve(model: HeatModel = HEAT_MODEL): HeatCurve {
  const front = new Float32Array(RESOLUTION)
  const rear = new Float32Array(RESOLUTION)
  const sample = makeLapSample()

  // A finer step than the output resolution: the integration is where the
  // accuracy has to be, and it is cheap.
  const SUBSTEPS = 8
  const dp = 1 / ((RESOLUTION - 1) * SUBSTEPS)

  let tf = 0
  let tr = 0
  let p = 0

  for (let i = 0; i < RESOLUTION; i++) {
    for (let s = 0; s < SUBSTEPS; s++) {
      sampleLap(p, sample)
      const v = Math.max(0, sample.speedKph) / REFERENCE_SPEED_KPH
      const brake = Math.max(0, Math.min(1, sample.brake01))
      const power = model.heatRate * brake * v
      const cool = model.coolRateStatic + model.coolRateAirflow * v

      // Explicit Euler. With dp ≈ 1.2e-4 and the largest coefficient ~26, the
      // step is four orders of magnitude inside the stability limit.
      tf += (power * model.frontBias - tf * cool) * dp
      tr += ((power * (1 - model.frontBias) - tr * cool) / model.rearMassRatio) * dp

      if (tf < 0) tf = 0
      if (tr < 0) tr = 0
      p += dp
    }
    front[i] = tf
    rear[i] = tr
  }

  let rawFrontPeak = 0
  let frontPeakIndex = 0
  let rawRearPeak = 0
  for (let i = 0; i < RESOLUTION; i++) {
    if (front[i] > rawFrontPeak) {
      rawFrontPeak = front[i]
      frontPeakIndex = i
    }
    if (rear[i] > rawRearPeak) rawRearPeak = rear[i]
  }

  // Renormalise so the front peak lands on `peakTemp` regardless of how the
  // trace is edited. Without this, retiming the lap would silently move the
  // disc above or below the bloom threshold and the hero effect would either
  // vanish or leak into every frame. The rear is scaled by the SAME factor,
  // not to its own peak, so the front/rear relationship is preserved.
  const scale = rawFrontPeak > 1e-6 ? model.peakTemp / rawFrontPeak : 0
  for (let i = 0; i < RESOLUTION; i++) {
    front[i] *= scale
    rear[i] *= scale
  }

  return {
    front,
    rear,
    rawFrontPeak,
    rawRearPeak,
    frontPeakProgress: frontPeakIndex / (RESOLUTION - 1),
  }
}

/** Linear sample of a precomputed curve at a progress value. */
export function sampleCurve(curve: Float32Array, progress: number): number {
  const p = progress < 0 ? 0 : progress > 1 ? 1 : progress
  const x = p * (curve.length - 1)
  const i = Math.floor(x)
  if (i >= curve.length - 1) return curve[curve.length - 1]
  const t = x - i
  return curve[i] + (curve[i + 1] - curve[i]) * t
}

/**
 * Blackbody-style emissive ramp, as a function of normalised temperature.
 *
 * Steel does not go from black to orange linearly. It stays visually black
 * well past the point where it is genuinely hot, then comes up through deep
 * red, cherry red, orange, and toward orange-white. The `gate` term below is
 * what reproduces that: below `glowStart` the disc emits nothing at all, which
 * is also what keeps a cold disc from leaking into the bloom pass.
 */
export interface HeatRamp {
  /** Temperature below which the disc emits nothing. */
  glowStart: number
  /** Emissive intensity at temperature 1.0. */
  peakIntensity: number
  /** Shapes the intensity curve above glowStart. >1 delays the onset. */
  gamma: number
  /** Roughness of a cold disc. */
  roughCold: number
  /** Roughness at peak heat — hot metal is a different surface. */
  roughHot: number
}

export const HEAT_RAMP: HeatRamp = {
  glowStart: 0.16,
  peakIntensity: 4.6,
  gamma: 1.55,
  roughCold: 0.22,
  roughHot: 0.46,
}

/** Colour stops for the ramp, in sRGB hex, from first visible glow to peak. */
export const HEAT_COLOR_STOPS: { at: number; hex: string }[] = [
  { at: 0.0, hex: '#000000' },
  { at: 0.22, hex: '#3d0602' },
  { at: 0.42, hex: '#8e1703' },
  { at: 0.62, hex: '#d2410a' },
  { at: 0.82, hex: '#ff7a1c' },
  { at: 1.0, hex: '#ffc46b' },
]

/**
 * Emissive intensity for a temperature.
 * Returns 0 below `glowStart` — exactly zero, not a small number, so a cold
 * disc contributes nothing to the bloom pass at all.
 */
export function heatIntensity(temp01: number, ramp: HeatRamp = HEAT_RAMP): number {
  if (temp01 <= ramp.glowStart) return 0
  const t = (temp01 - ramp.glowStart) / (1 - ramp.glowStart)
  return ramp.peakIntensity * Math.pow(Math.max(0, Math.min(1, t)), ramp.gamma)
}

/** Roughness for a temperature. Hot metal scatters more than cold. */
export function heatRoughness(temp01: number, ramp: HeatRamp = HEAT_RAMP): number {
  const t = Math.max(0, Math.min(1, temp01))
  return ramp.roughCold + (ramp.roughHot - ramp.roughCold) * t
}

/**
 * Indicative disc temperature in °C, for the readout.
 *
 * SIMULATED, like everything else derived from lapTrace.ts. The normalised
 * 0–1 curve is the real state the renderer uses; this mapping exists so the
 * HUD can show a number in units a person recognises rather than a bare
 * fraction. The range is the plausible operating band for a steel rotor:
 * ambient-warm at rest, up to hard-track temperature at the apex.
 *
 * It lives here, in the telemetry layer, and not in the HUD — a lap value
 * rendered by a component would be a lap value living outside the telemetry
 * modules, which is exactly what the architecture forbids.
 */
export const DISC_TEMP_C = { ambient: 38, peak: 655 }

export function discCelsius(temp01: number): number {
  const t = Math.max(0, Math.min(1, temp01))
  return DISC_TEMP_C.ambient + (DISC_TEMP_C.peak - DISC_TEMP_C.ambient) * t
}
