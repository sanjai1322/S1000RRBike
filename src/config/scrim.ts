/**
 * scrim.ts — the contrast scrim, as data.
 *
 * ---------------------------------------------------------------------------
 * WHY THIS FILE EXISTS: THE SEAM
 *
 * Each chapter used to own its own `::before` gradient, `inset: 0` of its own
 * 100vh box. A gradient that is still at full strength when it reaches the
 * edge of that box terminates in a one-pixel cliff, because the box clips it.
 *
 * Measured, at 1600×900, scanning scrim alpha down a vertical line:
 *
 *   at a waypoint (progress 0.34)   max step per pixel = 0.0000
 *   between waypoints (0.20–0.30)   max step per pixel = 0.9661
 *   between waypoints (0.78–0.86)   max step per pixel = 0.9427
 *
 * and the Y of that step tracked the section boundary scrolling up the
 * viewport (685 → 469 → 415 → 361 → 253 → 145 px as progress went 0.20 → 0.30).
 *
 * Ablation confirmed it: disabling the SPECIFICATIONS gradient moved the cliff
 * to x=1400 (the DESIGN side); disabling DESIGN left the specs cliff at x=200;
 * disabling BOTH gave 0.0000 everywhere. Two chapters, two scrims, two hard
 * edges at two different box boundaries, and an undarkened strip between them.
 *
 * ---------------------------------------------------------------------------
 * THE FIX
 *
 * One globally-owned scrim element, fixed to the viewport, outside the
 * chapters. Chapters never paint a scrim again. Each chapter declares the
 * geometry it WANTS here, as data, and the global scrim interpolates
 * numerically between the current pair as scroll moves between them.
 *
 * Interpolation is numeric on the stops, not an opacity crossfade of two
 * layers. That distinction matters and is not stylistic: stacking two
 * semi-transparent layers composites as `a₁·o₁ + a₂·o₂·(1 − a₁·o₁)`, so two
 * layers that each want 0.90 produce 0.70 at the midpoint — the scrim would go
 * *weaker* exactly halfway through a transition, which is where the contrast
 * measurement is most marginal. Interpolating the stops gives exactly
 * `a₁·(1−t) + a₂·t` and holds contrast across the whole transition.
 *
 * Because the scrim is a single viewport-fixed element, there is no box
 * boundary to clip against, and therefore no cliff to produce.
 */

/** Which viewport edge the darkness is anchored to. */
export type ScrimEdge = 'left' | 'right' | 'bottom'

/**
 * One directional ramp.
 *
 * Stops are matched to the width of the block the chapter actually puts there,
 * not chosen by eye — a ramp that reaches full strength at the frame edge but
 * decays *across* the text leaves the far end of every line exposed. `hold` is
 * how far the ramp stays near full strength before it starts releasing.
 */
export interface ScrimRamp {
  /** Alpha at the anchored edge. */
  near: number
  /** Alpha at `hold`. */
  mid: number
  /** Fraction of the viewport across which the ramp holds near full strength. */
  hold: number
  /** Fraction at which the ramp reaches zero. */
  end: number
}

/** A chapter's complete scrim request. Absent edges contribute nothing. */
export type ScrimSpec = Partial<Record<ScrimEdge, ScrimRamp>>

const NONE: ScrimRamp = { near: 0, mid: 0, hold: 0.3, end: 0.6 }

/**
 * Per-chapter scrim geometry, keyed by waypoint id.
 *
 * Values carried over from the per-chapter gradients they replace, which were
 * themselves derived from measurement rather than taste — see the notes on
 * each. What is new is that they now live in one place and interpolate.
 */
export const SCRIM_SPECS: Record<string, ScrimSpec> = {
  // Type on the left.
  intro: {
    left: { near: 0.92, mid: 0.86, hold: 0.38, end: 0.64 },
  },

  // Heading top-left, numerals along the bottom edge — needs both.
  specifications: {
    left: { near: 0.84, mid: 0.5, hold: 0.24, end: 0.5 },
    bottom: { near: 0.9, mid: 0.62, hold: 0.26, end: 0.54 },
  },

  /**
   * Design is the hardest frame on the site: its subject IS a light source,
   * and the headlight plus its bloom clips to 1.0 across a wide band, so a
   * 0.82/62% ramp still left the theme list at 1.01:1. Holding 0.93 to about a
   * third of the width and releasing by 58% keeps the lamp itself completely
   * unveiled while the type sits on near-black.
   */
  design: {
    right: { near: 0.95, mid: 0.93, hold: 0.32, end: 0.58 },
  },

  technology: {
    left: { near: 0.92, mid: 0.86, hold: 0.38, end: 0.64 },
  },

  performance: {
    right: { near: 0.95, mid: 0.93, hold: 0.32, end: 0.58 },
  },

  // Heading top-left, control bar along the bottom.
  interactive: {
    left: { near: 0.9, mid: 0.82, hold: 0.3, end: 0.58 },
    bottom: { near: 0.88, mid: 0.5, hold: 0.22, end: 0.42 },
  },

  final: {
    left: { near: 0.9, mid: 0.7, hold: 0.28, end: 0.58 },
    bottom: { near: 0.86, mid: 0.5, hold: 0.24, end: 0.44 },
  },
}

/**
 * Narrow viewports.
 *
 * Below 720px every chapter bottom-anchors below the machine, so all chapters
 * want the same shape and there is nothing to interpolate — which also means
 * the seam cannot exist here by construction. Kept in the same system rather
 * than special-cased in CSS so there is exactly one scrim implementation.
 */
export const MOBILE_SPEC: ScrimSpec = {
  bottom: { near: 0.94, mid: 0.86, hold: 0.34, end: 0.86 },
}

export const MOBILE_QUERY = '(max-width: 720px)'

/** Linear blend of two ramps. */
function lerpRamp(a: ScrimRamp, b: ScrimRamp, t: number): ScrimRamp {
  return {
    near: a.near + (b.near - a.near) * t,
    mid: a.mid + (b.mid - a.mid) * t,
    hold: a.hold + (b.hold - a.hold) * t,
    end: a.end + (b.end - a.end) * t,
  }
}

/**
 * Blends two chapter specs.
 *
 * Every edge is resolved for both sides, with a zero-alpha ramp standing in
 * for an edge a chapter does not ask for. That is what lets shape, position,
 * direction AND strength all crossfade: a chapter with only a left ramp
 * blending into one with only a right ramp passes smoothly through a state
 * where both are present at partial strength, rather than one switching off as
 * the other switches on.
 */
export function blendSpecs(a: ScrimSpec, b: ScrimSpec, t: number): ScrimSpec {
  const out: ScrimSpec = {}
  for (const edge of ['left', 'right', 'bottom'] as ScrimEdge[]) {
    const ra = a[edge] ?? NONE
    const rb = b[edge] ?? NONE
    const r = lerpRamp(ra, rb, t)
    if (r.near > 0.001 || r.mid > 0.001) out[edge] = r
  }
  return out
}

/** CSS gradient direction for an edge. `to X` puts stop 0% at the OPPOSITE side. */
const DIRECTION: Record<ScrimEdge, string> = {
  left: 'to right',
  right: 'to left',
  bottom: 'to top',
}

/**
 * Renders a spec to a CSS `background-image` value.
 *
 * Rounded deliberately: the caller compares the produced string against the
 * previous one and only writes when it differs, so a slow scrub repaints a few
 * times a second instead of sixty.
 */
export function specToCss(spec: ScrimSpec): string {
  const layers: string[] = []
  for (const edge of ['bottom', 'left', 'right'] as ScrimEdge[]) {
    const r = spec[edge]
    if (!r) continue
    const near = r.near.toFixed(3)
    const mid = r.mid.toFixed(3)
    const hold = (r.hold * 100).toFixed(1)
    const end = (r.end * 100).toFixed(1)
    layers.push(
      `linear-gradient(${DIRECTION[edge]}, rgba(0,0,0,${near}) 0%, ` +
        `rgba(0,0,0,${mid}) ${hold}%, rgba(0,0,0,0) ${end}%)`,
    )
  }
  return layers.length ? layers.join(', ') : 'none'
}

// ---------------------------------------------------------------------------
// Presence
// ---------------------------------------------------------------------------

/**
 * How chapter legibility is scheduled across a segment.
 *
 * The requirement is that the outgoing chapter reaches zero BEFORE the
 * incoming one becomes legible, so only one chapter can ever be read at a
 * time. These four numbers are the schedule, in segment-local units:
 *
 *   outgoing holds full presence to OUT_START, reaches 0 at OUT_END
 *   incoming stays at 0 until IN_START, reaches full at IN_END
 *
 * OUT_END < IN_START is the guarantee, and the gap between them is a genuine
 * dead band where neither chapter is on screen and the machine is alone in
 * frame. That gap is the point, not an accident.
 */
export const PRESENCE = {
  OUT_START: 0.3,
  OUT_END: 0.46,
  IN_START: 0.54,
  IN_END: 0.72,
} as const

const smoothstep = (t: number) => {
  const x = t < 0 ? 0 : t > 1 ? 1 : t
  return x * x * (3 - 2 * x)
}

/**
 * Presence for the two chapters bounding the current segment.
 * `local` is 0–1 between them.
 */
export function presenceFor(local: number): { from: number; to: number } {
  const { OUT_START, OUT_END, IN_START, IN_END } = PRESENCE
  const from =
    local <= OUT_START ? 1 : 1 - smoothstep((local - OUT_START) / (OUT_END - OUT_START))
  const to = local <= IN_START ? 0 : smoothstep((local - IN_START) / (IN_END - IN_START))
  return { from, to }
}
