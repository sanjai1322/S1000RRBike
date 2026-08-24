/**
 * lapTrace.ts — the lap, as data.
 *
 * ============================================================================
 * THIS TELEMETRY IS SIMULATED. It is not a recorded lap, it is not logged from
 * a real machine, and it is not manufacturer data. It is a hand-authored
 * keyframe trace whose only purpose is to drive the animation and the readout.
 * Every surface that displays a value from this file must label it SIMULATED.
 * The verified BMW specifications shown in the chapters are a separate, factual
 * thing and are not derived from here.
 * ============================================================================
 *
 * This file is the single source of truth for lap behaviour, exactly as
 * `waypoints.ts` is for the camera. No component contains a speed, a lean
 * angle, a gear or an rpm. If a lap value appears anywhere else, it is a bug.
 *
 * The trace is indexed by SCROLL PROGRESS (0–1), not by time, so scrubbing
 * backwards is exact and the same scroll position always produces the same
 * machine state. That determinism is also why brake heat is precomputed over
 * this trace rather than integrated per frame — see brakeHeat.ts.
 *
 * Keyframe progress values are aligned to `waypoints.ts` but the two files are
 * independent: waypoints.ts is on the do-not-modify list and the lap adapts to
 * the camera, never the reverse.
 *
 * PLAUSIBILITY: the trace is kept inside the machine's real envelope so the
 * simulation never contradicts the verified figures in the chapters — 212 hp
 * @ 14,500 rpm, 113 Nm @ 11,000 rpm, 306 km/h top speed. Peak simulated speed
 * is 210 km/h and peak simulated rpm is 14,100, both comfortably within it.
 */

/** One sampled instant of the simulated lap. */
export interface LapFrame {
  /** Scroll progress this keyframe sits at, 0–1. Must ascend across the array. */
  progress: number
  speedKph: number
  /** Throttle opening, 0–1. */
  throttle01: number
  /** Front brake pressure, 0–1. */
  brake01: number
  /** Lean angle in degrees. Positive leans the machine toward −X ("left"). */
  leanDeg: number
  /** 0 = neutral. Discrete: interpolation holds, it does not blend. */
  gear: number
  rpm: number
}

/**
 * The lap.
 *
 * Chapter marks (from waypoints.ts) are 0.00 intro, 0.16 specifications,
 * 0.34 design, 0.52 technology, 0.70 performance, 0.86 interactive, 1.00 final.
 * Keyframes between them carry the shape — an upshift is a real rpm drop, a
 * brake application is a real deceleration — because a trace that only has
 * values at the chapter marks animates like a slideshow.
 *
 * LEAN DIRECTION. Positive lean tips the machine toward −X. Both cornering
 * chapters (technology at azimuth 163°, performance at 143°) place the camera
 * on the −X side, so a single left-hand corner leans the machine *toward* the
 * lens in both — the composition the waypoints were framed for. See
 * LAP_REPORT.md for the azimuth arithmetic.
 */
export const LAP_TRACE: LapFrame[] = [
  // --- 00 INTRO (0.00) — stationary, idling, discs cold ---------------------
  { progress: 0.0, speedKph: 0, throttle01: 0, brake01: 0, leanDeg: 0, gear: 0, rpm: 1150 },
  { progress: 0.04, speedKph: 0, throttle01: 0.07, brake01: 0, leanDeg: 0, gear: 0, rpm: 2600 },
  { progress: 0.06, speedKph: 0, throttle01: 0, brake01: 0, leanDeg: 0, gear: 0, rpm: 1150 },

  // --- 01 SPECIFICATIONS (0.16) — launch and accelerate, upright ------------
  { progress: 0.08, speedKph: 9, throttle01: 0.86, brake01: 0, leanDeg: 0, gear: 1, rpm: 6800 },
  { progress: 0.105, speedKph: 62, throttle01: 1, brake01: 0, leanDeg: 0, gear: 1, rpm: 13900 },
  { progress: 0.113, speedKph: 67, throttle01: 1, brake01: 0, leanDeg: 0, gear: 2, rpm: 10600 },
  { progress: 0.135, speedKph: 112, throttle01: 1, brake01: 0, leanDeg: 0, gear: 2, rpm: 14100 },
  { progress: 0.143, speedKph: 118, throttle01: 1, brake01: 0, leanDeg: 0, gear: 3, rpm: 10900 },
  { progress: 0.16, speedKph: 158, throttle01: 1, brake01: 0, leanDeg: 0, gear: 3, rpm: 13100 },

  // --- into 02 DESIGN (0.34) — shut off, brake down to pit-lane speed -------
  { progress: 0.185, speedKph: 174, throttle01: 0.9, brake01: 0, leanDeg: 0, gear: 4, rpm: 11200 },
  { progress: 0.205, speedKph: 181, throttle01: 0.35, brake01: 0, leanDeg: 0, gear: 4, rpm: 11700 },
  { progress: 0.235, speedKph: 141, throttle01: 0, brake01: 0.58, leanDeg: 0, gear: 3, rpm: 10400 },
  { progress: 0.265, speedKph: 88, throttle01: 0, brake01: 0.64, leanDeg: 0, gear: 2, rpm: 8600 },
  { progress: 0.295, speedKph: 42, throttle01: 0, brake01: 0.46, leanDeg: 0, gear: 1, rpm: 6200 },
  { progress: 0.32, speedKph: 18, throttle01: 0.08, brake01: 0.1, leanDeg: 0, gear: 1, rpm: 3100 },
  // Chapter 02 is the headlight close-up. Pit-lane crawl: low gear, no lean.
  { progress: 0.34, speedKph: 11, throttle01: 0.1, brake01: 0, leanDeg: 0, gear: 1, rpm: 2400 },

  // --- 03 TECHNOLOGY (0.52) — rolling into a corner, moderate lean ----------
  { progress: 0.365, speedKph: 27, throttle01: 0.33, brake01: 0, leanDeg: 5, gear: 1, rpm: 5200 },
  { progress: 0.4, speedKph: 58, throttle01: 0.56, brake01: 0, leanDeg: 14, gear: 2, rpm: 7400 },
  { progress: 0.44, speedKph: 96, throttle01: 0.7, brake01: 0, leanDeg: 26, gear: 3, rpm: 8800 },
  { progress: 0.48, speedKph: 118, throttle01: 0.63, brake01: 0, leanDeg: 31, gear: 3, rpm: 10100 },
  { progress: 0.52, speedKph: 126, throttle01: 0.58, brake01: 0, leanDeg: 28, gear: 3, rpm: 10600 },

  // --- 04 PERFORMANCE (0.70) — the signature frame --------------------------
  // Drive out, a short straight, then the heaviest braking of the lap trailing
  // all the way to maximum lean. Brake and lean peak together because that is
  // what trail-braking to an apex actually is, and it is what puts peak disc
  // temperature and peak lean in the same frame.
  { progress: 0.545, speedKph: 138, throttle01: 0.76, brake01: 0, leanDeg: 21, gear: 4, rpm: 9600 },
  { progress: 0.58, speedKph: 176, throttle01: 1, brake01: 0, leanDeg: 7, gear: 4, rpm: 11800 },
  { progress: 0.605, speedKph: 205, throttle01: 1, brake01: 0, leanDeg: 0, gear: 5, rpm: 11000 },
  { progress: 0.625, speedKph: 210, throttle01: 0.3, brake01: 0, leanDeg: 0, gear: 5, rpm: 11300 },
  { progress: 0.645, speedKph: 179, throttle01: 0, brake01: 0.96, leanDeg: 6, gear: 4, rpm: 10800 },
  { progress: 0.665, speedKph: 132, throttle01: 0, brake01: 1, leanDeg: 25, gear: 3, rpm: 9900 },
  { progress: 0.685, speedKph: 94, throttle01: 0, brake01: 0.84, leanDeg: 44, gear: 2, rpm: 8400 },
  // PEAK LEAN. 54° is the largest angle at which the machine's hard parts still
  // clear the ground plane once the derived tyre-shoulder lift is applied —
  // 27 mm of clearance, measured over all 264,712 vertices. See LAP_REPORT.md.
  { progress: 0.7, speedKph: 78, throttle01: 0.06, brake01: 0.58, leanDeg: 54, gear: 2, rpm: 7600 },

  // --- 05 INTERACTIVE (0.86) — settling, upright, cooling -------------------
  { progress: 0.725, speedKph: 88, throttle01: 0.44, brake01: 0, leanDeg: 47, gear: 2, rpm: 8100 },
  { progress: 0.76, speedKph: 112, throttle01: 0.66, brake01: 0, leanDeg: 31, gear: 3, rpm: 8900 },
  { progress: 0.8, speedKph: 124, throttle01: 0.4, brake01: 0.14, leanDeg: 15, gear: 3, rpm: 9400 },
  { progress: 0.835, speedKph: 82, throttle01: 0.08, brake01: 0.36, leanDeg: 4, gear: 2, rpm: 7200 },
  // Upright and calm: the user takes over here and should be handed a machine
  // that is level and quiet, not one mid-corner.
  { progress: 0.86, speedKph: 48, throttle01: 0.07, brake01: 0.1, leanDeg: 0, gear: 2, rpm: 5200 },

  // --- 06 FINAL (1.00) — accelerating away ----------------------------------
  { progress: 0.885, speedKph: 54, throttle01: 0.32, brake01: 0, leanDeg: 0, gear: 2, rpm: 5600 },
  { progress: 0.925, speedKph: 89, throttle01: 0.9, brake01: 0, leanDeg: 0, gear: 3, rpm: 8600 },
  { progress: 0.96, speedKph: 142, throttle01: 1, brake01: 0, leanDeg: 0, gear: 4, rpm: 10200 },
  { progress: 1.0, speedKph: 196, throttle01: 1, brake01: 0, leanDeg: 0, gear: 5, rpm: 11400 },
]

/** The channels that get smooth interpolation. `gear` is deliberately absent. */
const SMOOTH_KEYS = ['speedKph', 'throttle01', 'brake01', 'leanDeg', 'rpm'] as const
type SmoothKey = (typeof SMOOTH_KEYS)[number]

/**
 * Monotone cubic Hermite tangents (Fritsch–Carlson).
 *
 * Why not linear: linear interpolation between keyframes gives the trace
 * visible corners — speed changes slope instantly at every keyframe, which
 * reads as a stepper motor rather than a machine. Real telemetry is smooth.
 *
 * Why not Catmull-Rom: it overshoots. On this data that means brake01 above
 * 1.0 going into the peak, negative speed on the way down to the pit-lane
 * crawl, and a lean angle beyond the verified ground-clearance limit — all
 * invented values that were never authored. Fritsch–Carlson is smooth AND
 * provably stays within the authored range between two keyframes, so the
 * interpolated trace can never claim something the data does not.
 */
function monotoneTangents(xs: number[], ys: number[]): number[] {
  const n = xs.length
  if (n < 2) return new Array(n).fill(0)

  const slopes: number[] = []
  for (let i = 0; i < n - 1; i++) {
    const h = xs[i + 1] - xs[i]
    slopes.push(h === 0 ? 0 : (ys[i + 1] - ys[i]) / h)
  }

  const m: number[] = new Array(n)
  m[0] = slopes[0]
  m[n - 1] = slopes[n - 2]
  for (let i = 1; i < n - 1; i++) {
    // A local extremum must have a flat tangent, or the curve overshoots it.
    m[i] = slopes[i - 1] * slopes[i] <= 0 ? 0 : (slopes[i - 1] + slopes[i]) / 2
  }

  for (let i = 0; i < n - 1; i++) {
    if (slopes[i] === 0) {
      m[i] = 0
      m[i + 1] = 0
      continue
    }
    const a = m[i] / slopes[i]
    const b = m[i + 1] / slopes[i]
    const s = a * a + b * b
    if (s > 9) {
      const t = 3 / Math.sqrt(s)
      m[i] = t * a * slopes[i]
      m[i + 1] = t * b * slopes[i]
    }
  }
  return m
}

interface CompiledChannel {
  ys: number[]
  ms: number[]
}

interface CompiledTrace {
  xs: number[]
  channels: Record<SmoothKey, CompiledChannel>
  gears: number[]
}

function compile(trace: LapFrame[]): CompiledTrace {
  for (let i = 1; i < trace.length; i++) {
    if (trace[i].progress <= trace[i - 1].progress) {
      throw new Error(
        `lapTrace: keyframe ${i} (progress ${trace[i].progress}) does not ascend past ` +
          `keyframe ${i - 1} (progress ${trace[i - 1].progress}).`,
      )
    }
  }
  const xs = trace.map((k) => k.progress)
  const channels = {} as Record<SmoothKey, CompiledChannel>
  for (const key of SMOOTH_KEYS) {
    const ys = trace.map((k) => k[key])
    channels[key] = { ys, ms: monotoneTangents(xs, ys) }
  }
  return { xs, channels, gears: trace.map((k) => k.gear) }
}

const COMPILED = compile(LAP_TRACE)

/** Binary search for the segment containing `p`. */
function segmentIndex(xs: number[], p: number): number {
  let lo = 0
  let hi = xs.length - 1
  if (p <= xs[0]) return 0
  if (p >= xs[hi]) return hi - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (xs[mid] <= p) lo = mid
    else hi = mid
  }
  return lo
}

function hermite(x0: number, x1: number, y0: number, y1: number, m0: number, m1: number, x: number) {
  const h = x1 - x0
  if (h === 0) return y0
  const t = (x - x0) / h
  const t2 = t * t
  const t3 = t2 * t
  return (
    (2 * t3 - 3 * t2 + 1) * y0 +
    (t3 - 2 * t2 + t) * h * m0 +
    (-2 * t3 + 3 * t2) * y1 +
    (t3 - t2) * h * m1
  )
}

/** A sampled instant of the lap. `progress` is what it was sampled at. */
export interface LapSample {
  progress: number
  speedKph: number
  throttle01: number
  brake01: number
  leanDeg: number
  gear: number
  rpm: number
}

/**
 * Samples the trace at a scroll progress.
 *
 * Writes into `out` rather than allocating, because this runs once per frame
 * and a per-frame object allocation is a per-frame GC contribution.
 */
export function sampleLap(progress: number, out: LapSample): LapSample {
  const p = progress < 0 ? 0 : progress > 1 ? 1 : progress
  const { xs, channels, gears } = COMPILED
  const i = segmentIndex(xs, p)
  const x0 = xs[i]
  const x1 = xs[i + 1]

  out.progress = p
  for (const key of SMOOTH_KEYS) {
    const c = channels[key]
    out[key] = hermite(x0, x1, c.ys[i], c.ys[i + 1], c.ms[i], c.ms[i + 1], p)
  }
  // Gear is a discrete state, not a quantity: holding the previous keyframe's
  // value is what makes an upshift read as an upshift. Interpolating it would
  // display "gear 2.4", which is not a thing.
  out.gear = gears[i]
  return out
}

/** A zeroed sample, for allocating a reusable buffer. */
export function makeLapSample(): LapSample {
  return { progress: 0, speedKph: 0, throttle01: 0, brake01: 0, leanDeg: 0, gear: 0, rpm: 0 }
}

/** Peak values across the whole trace. Used for HUD bar scaling and reporting. */
export const LAP_PEAKS = {
  speedKph: Math.max(...LAP_TRACE.map((k) => k.speedKph)),
  rpm: Math.max(...LAP_TRACE.map((k) => k.rpm)),
  leanDeg: Math.max(...LAP_TRACE.map((k) => Math.abs(k.leanDeg))),
  gear: Math.max(...LAP_TRACE.map((k) => k.gear)),
}

/**
 * The label every surface showing a value from this file must carry.
 * Exported as a constant so it cannot drift between the HUD and anywhere else.
 */
export const SIMULATED_LABEL = 'SIMULATED LAP'
