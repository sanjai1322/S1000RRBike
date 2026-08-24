# Camera Report — Scroll Choreography

Camera only. No page content, typography or chapter copy. The seven spacer
sections in `App.tsx` exist purely to give ScrollTrigger real document height
(7 × 100dvh = 6300px at 1600×900) and are intentionally empty.

## Measured performance

**During scrub, not at rest.** Measured by driving the full journey
(waypoints 0 → 6, ~1.25s per leg) while sampling every `requestAnimationFrame`
delta. Chrome, 1600×900, `dpr` clamped `[1,2]`.

| Metric | Value |
|---|---|
| Average during scrub | **77.0 fps** (12.99 ms) |
| Median frame | **12.8 ms** |
| p95 frame | **15.7 ms** |
| Worst frame | **18.1 ms** |
| Frames over 33 ms (dropped) | **0** of 579 |
| Draw calls (peak, during scrub) | **84** |

Idle sits at 65–68 fps. Scrubbing is *faster* than idle here, which is not a
mistake: the bounded `<Environment>` capture (24 frames, keyed on the light
config) runs at load and then stops, so a settled scene and a scrubbing one do
the same per-frame work.

**Draw calls stayed at 84 throughout the scrub.** That is the number that
matters for the PMREM warning in the brief — a re-keyed `<Environment>` would
have shown up immediately as a draw-call spike and a frame-time cliff. It did
not, because per-waypoint look deltas are restricted to `post.*` and `fog.*` and
applied imperatively (see below).

Mobile (375×812, mobile GLB): 74 fps at the intro framing.

## Architecture

Choreography is data. `src/scroll/waypoints.ts` is the only file containing
camera values; there is not one `gsap.to()` on a camera anywhere in the project.

- **`waypoints.ts`** — seven typed waypoints. Positions are spherical
  (azimuth/elevation/distance) measured from the bike's front direction, taken
  from `manifest.frontAxis`. Targets are `manifest.cameraTargets` keys resolved
  to world centroids at runtime.
- **`useScrollProgress.ts`** — Lenis with `autoRaf: false`, driven from
  `gsap.ticker`; `ScrollTrigger.update` driven from Lenis's scroll event;
  `gsap.ticker.lagSmoothing(0)`. Exactly one animation loop.
- **`useCameraRig.ts`** — builds the scrubbed timeline inside `gsap.context()`
  and exposes `desired` / `current` state plus the damping step.
- **`CameraRig.tsx`** — owns the camera, runs the frame loop, handles the
  OrbitControls handoff.
- **`lookAppliers.ts`** — imperative setters registered by `Effects.tsx`.
- **`ScrollHUD.tsx`** — dev-only, updates by writing text into refs from its own
  rAF loop. A HUD that `setState`d at 60fps would re-render the scene tree and
  re-key the `<Environment>`; it would cost more than the scene it measures.

### Two-layer motion

GSAP scrub writes into a plain mutable object; `useFrame` damps the camera
toward it with `THREE.MathUtils.damp`, which is frame-rate independent (a naive
`lerp(a, b, 0.1)` converges about twice as fast at 144fps as at 60fps, so the
site would literally feel different on different machines). Position, target,
FOV and look deltas each have their own coefficient, all on leva. Target damping
defaults slower than position (2.1 vs 3.2) — a target that lags behind the move
is most of what reads as weight.

FOV is interpolated across every move (29.1° at FINAL to 45.9° at PERFORMANCE),
so each transition carries a lens change as well as a move.

## The OrbitControls handoff

This was the hardest part, and the first implementation was wrong in a way worth
recording.

**The bug.** Handing control over the moment scroll enters the interactive band
freezes the rig's camera writes — so the camera never travels to waypoint 06 at
all. It stalls wherever waypoint 05 left it and the user takes over from a frame
they were never shown. Measured: camera sat at `(-1.42, 0.48, 1.78)` when
waypoint 06 wanted `(-2.65, 1.33, -1.42)`.

**The fix.** Separate "scroll says we are here" (`inBand`) from "the camera has
arrived, so the user may drive" (`armed`). While in band but not yet armed, the
rig keeps driving; control arms only once the camera has converged (within
0.06 units of the desired position and 0.5° of the desired FOV). Verified: the
camera now reaches `(-2.62, 1.34, -1.47)` — waypoint 06's computed position —
*then* arms.

**Leaving.** No blend factor is needed. The damping layer always interpolates
from `current`, so writing the user's camera back into `current` via
`syncFromWorld()` makes the return continuous by construction. Azimuth is
unwrapped to the nearest equivalent angle so the camera never spins the long way
round.

**Measured continuity.** Sampled every frame across the exit while the user's
camera sat at `(0.47, 0.68, -3.05)`:

- max per-frame position jump: **0.096 units**, at the exit frame
- for scale, a snap to waypoint 06 would have been a ~3-unit single-frame jump
- the camera moved continuously to `(2.43, 1.55, -2.35)`, waypoint 06's exact
  computed position, over ~2.2 s

**Constraints** (leva-tunable): polar 58–88° so the user cannot get under the
floor or look down from the sky; azimuth ±70° centred on *wherever the rig
arrived*, not a fixed world axis, so the allowed range always brackets the
composition; distance 1.9–5.5 so they cannot get inside the engine or lose the
bike. `enablePan` is off — panning breaks the framing with nothing to recover it.
A leva "reset orbit" button re-centres.

## Waypoints that fought the geometry

### TECHNOLOGY — wrong side of the bike (fixed)

Framed at azimuth 26° (front three-quarter, matching the other waypoints), the
instrument cluster is completely invisible: the windscreen sits between camera
and dials, and the shot is dominated by the tank. **The cluster faces rearward,
toward the rider.** Moved to azimuth 163° — effectively the rider's viewpoint,
looking forward and down over the tank. The TFT display and its colour graphics
now read clearly, which is the one framing where the emissive accents pay off.

Remaining imperfection: at this distance the surrounding fairing and tank
interior are bright, because those are the asset's white-albedo non-paint
materials (the dark-band albedo compression from Prompt 02 applies only to
`paintMaterials`). The cluster is legible and focal, but the frame is lighter
than the rest of the sequence. Extending the band compression to more material
groups would fix it — that is a look change, not a camera one, so I have left it.

### `distance` did not mean what it should for close-ups (fixed)

All placements originally orbited the bike's bounds centre. That is right for
wide shots, but for a close-up of the headlight it means the real
camera-to-subject distance depends on the target offset, and the number stops
being tunable — DESIGN at `distance: 1.28` was actually ~1.9 units from the
headlight.

Added `orbitAround: 'bounds' | 'target'` as waypoint data. DESIGN and TECHNOLOGY
orbit their target, so `distance` means "how far from the thing I am looking at".
The orbit centre is interpolated like everything else, so switching pivots
between waypoints reads as one continuous move rather than a jump.

### Portrait viewports crop the composition (fixed)

The waypoint FOVs are composed for 16:9. On a 9:19.5 phone a fixed vertical FOV
narrows the horizontal field enough to crop a 2 m motorcycle down to its front
wheel.

Widening the FOV to preserve horizontal field needs ~82°, which both hits a sane
clamp and introduces exactly the wide-angle distortion the brief rejects. So the
camera **backs off** instead — `distance × (16/9 ÷ aspect)^0.5`, capped at 2.1×.
The lens character is preserved (FOV stays 31° at the intro on mobile).

That change then exposed a second bug: pushing the camera back moved it beyond
the fog range and faded the bike almost to black. Fog distances are now scaled by
the same factor, which is why fog is applied in `CameraRig` (the only place that
knows the aspect factor) rather than in the generic look applier.

## Bugs found and fixed along the way

1. **Look deltas never animated.** `waypointToVars` emitted
   `{'look.post.bloom.intensity': 0.9}` against the rig state. GSAP treats a
   vars key as a literal property name — it does not walk dot-paths — so this
   created a flat property nothing read, and every per-waypoint lighting delta
   silently did nothing. Fixed by tweening `desired.look` as its own target,
   whose keys really are `post.bloom.intensity`. Verified after the fix: fog far
   now animates 6.05 → 5.26 → 4.66 → 8.47 across intro/design/technology/interactive.
2. **Reduced motion ran the whole journey.** `scrub: false` does not mean "no
   scrubbing" — it makes the timeline *play* on enter, so the camera animated
   off to the last waypoint regardless of scroll position. The timeline is now
   always scrubbed; reduced motion instead overrides `desired` with the active
   waypoint's discrete values each frame.
3. **Both GLBs were downloaded.** `Bike.tsx` preloaded desktop *and* mobile
   unconditionally — 8.75 MB of desktop model pulled onto phones that never
   render it. Now a single `pickBikeVariant()` drives both the preload and the
   component. Verified on a 375×812 viewport: only `s1000rr-mobile.glb`
   (6.5 MB) is requested.

## Accessibility and mobile

- **`prefers-reduced-motion`** — Lenis smoothing disabled (`lerp: 1`), camera
  resolves to one discrete position per section, damping bypassed. Verified with
  a dev-only `?reducedMotion=1` override (the OS setting cannot be toggled from
  inside the page, and the branch was too important to ship unverified): jumping
  to waypoint 03 lands at `(-0.16, 1.26, -0.16)` with **0.0000 drift** afterwards
  — snapped, not eased.
- **No scroll hijacking.** Lenis smooths the wheel but never blocks it; there is
  no pinning and no section snapping, so keyboard scrolling (Space, PageUp/Down,
  Home/End) and native scrollbar dragging all work normally.
- **Touch** — `syncTouch: false`, so Lenis does not fight native momentum, which
  is the usual cause of "scroll feels broken" on iOS.
- **Mobile GLB** below 820px, or coarse pointer with low DPR.

## Leak check

`gsap.context()` scopes every tween and ScrollTrigger; `ctx.revert()` on unmount
plus an explicit `trigger.kill()`, `lenis.destroy()` and `gsap.ticker.remove()`
in the scroll hook's cleanup.

Verified against the app's real module instances (a dynamic `import('gsap')` from
the console resolves to a *different* Vite dep instance and reports zero — worth
knowing before trusting such a check):

| | ScrollTriggers | Tweens | Ticker fns |
|---|---|---|---|
| Baseline | 2 | 15 | 2 |
| After 6 waypoint jumps + 2 `ScrollTrigger.refresh()` | 2 | 15 | 2 |
| After a forced HMR update of `Scene.tsx` | 2 | 15 | 2 |

No growth. Two triggers is correct: one measuring the document in
`useScrollProgress`, one scrubbing the rig timeline. 15 tweens is 6 segments ×
2 targets (camera + look) + 2 seed `set`s + the timeline itself.

Canvas count stayed at **1** throughout, and `window.__scene` remained the same
live instance — the canvas mounts once and never remounts, including across HMR.

## Verified waypoint positions

| # | id | camera position | FOV | mode |
|---|---|---|---|---|
| 0 | intro | −1.84, 1.00, −2.37 | 31.0 | scroll |
| 1 | specifications | −2.03, 1.09, −1.61 | 30.0 | scroll |
| 2 | design | −0.34, 0.65, −1.52 | 37.8 | scroll |
| 3 | technology | −0.17, 1.26, −0.16 | 41.9 | scroll |
| 4 | performance | −1.15, 0.36, 1.54 | 45.9 | scroll |
| 5 | interactive | −2.68, 1.32, −1.38 | 34.3 | **INTERACTIVE** |
| 6 | final | 2.40, 1.55, −2.41 | 29.1 | scroll |

Waypoint 0 reproduces the Prompt 02 hero frame exactly. It resolves against the
manifest's `bounds.center` (via the `BOUNDS_TARGET` key) rather than the
`hero` cameraTarget, because `look.ts`'s tuned target offset is measured from the
bounds centre and the bodyshell centroid differs from it by ~0.013 units — enough
to not be "verbatim".

## Debug affordances (dev-only)

- **HUD** — progress, active waypoint id, segment, local progress, mode, live
  camera position/target, FOV, fps, plus a progress bar.
- **leva** — `camera rig` (four damping coefficients + interactive radius),
  `interactive limits` (polar/azimuth/distance), `waypoints` (jump buttons for
  all seven + reset orbit).
- **Console** — `__goto(i, immediate)`, `__scrollState()`, `__camReadout()`,
  `__ST`, `__gsap`, `__scene`, `__gl`.
- **URL** — `?reducedMotion=1`.
