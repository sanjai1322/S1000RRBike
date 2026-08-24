# LAP_REPORT.md — Prompt 06, The Lap

The machine now runs a lap underneath the existing camera choreography. `waypoints.ts`
is untouched. Everything below was measured, not estimated; the tooling that produced
each number is named so it can be re-run.

**Honesty statement.** The telemetry is **simulated** — a hand-authored keyframe trace in
`src/telemetry/lapTrace.ts`, not a recording and not manufacturer data. It is labelled
`SIMULATED LAP` in the interface wherever a value from it appears, permanently and at the
same visual weight as the readings. The verified BMW specifications in the chapters
(212 hp @ 14,500 rpm, 113 Nm @ 11,000 rpm, 306 km/h) are factual, are unchanged, and are
not derived from the trace. The trace is deliberately kept inside that envelope — peak
simulated speed 210 km/h, peak simulated rpm 14,100 — so the simulation never contradicts
the facts.

---

## 1. Node-to-material mapping, as found

Enumerated from the GLB by `scripts/analyse-rig.mjs` (section 2), not from names.

`bmw_m1krr_engine` — 57,894 tris across **four** nodes:

| Node | Tris | What it actually is | Action |
|---|---|---|---|
| `chassis` | 43,687 | engine cases, frame | keeps shared material, `metalDark` |
| `swingarm` | 8,092 | swingarm | keeps shared material, `metalDark` |
| `forks_l` | 5,975 | fork tubes | **cloned** → `metalPolished` |
| `bikedisc_r` | 140 | rear disc carrier | **cloned** → `metalPolished`, rear heat target |

`bmw_m1krr_brakes` — 1,796 tris across **two** nodes. The prompt asked whether it covers
`bikedisc_f`: it does, and it also covers part of `bikedisc_r`.

| Node | Tris | Action |
|---|---|---|
| `bikedisc_f` | 1,284 | **cloned** → `metalPolished`, front heat target |
| `bikedisc_r` | 512 | keeps the shared material, which is now exclusive to it → rear heat target |

**Three clones total.** The role is already correct on both `bmw_m1krr_brakes` nodes, so
that clone exists purely so the two discs can hold *different temperatures* — and because
the material is used on exactly two nodes, cloning for the front leaves the original
exclusive to the rear, so one clone serves both discs.

Deliberately **not** cloned: `bmw_m1krr_gear`, which also straddles `bikedisc_r` (68 tris)
and `chassis` (34 tris). A fourth shader program for 68 triangles of disc bobbin is not
worth it, and at that size the surface is not resolvable in any waypoint framing.

Per-node overrides are now data, in `materialRoles.json` → `nodeOverrides`, with a `why`
on every entry. Runtime confirmation:

```
[materials] 3 per-node clone(s) bound:
  bikedisc_r · bmw_m1krr_engine → metalPolished (clone "bmw_m1krr_engine [bikedisc_r]")
  forks_l    · bmw_m1krr_engine → metalPolished (clone "bmw_m1krr_engine [forks_l]")
  bikedisc_f · bmw_m1krr_brakes → metalPolished (clone "bmw_m1krr_brakes [bikedisc_f]")
  heat targets - front: bmw_m1krr_brakes [bikedisc_f]
                 rear:  bmw_m1krr_engine [bikedisc_r], bmw_m1krr_brakes
```

**The three clones cost zero additional shader programs** (34 before, 34 after — §7). three
keys programs on shader *configuration*, and each clone's configuration matches its source.
The cost was a concern worth checking; it turned out not to be a cost at all.

---

## 2. Hierarchy findings — the asset is completely flat

This is the most consequential finding of the prompt.

`scripts/analyse-rig.mjs` section 1 shows **every** mesh-bearing node is a direct sibling
under one parent. `wheel_lf.child` and `bikedisc_f` are **not** children of `forks_l`;
`wheel_lr.child` and `bikedisc_r` are **not** children of `swingarm`.

So moving `forks_l` alone leaves the front wheel hanging in mid-air, and rotating
`swingarm` alone tears the rear wheel off the arm.

**How it was handled:** rather than carrying orphans along with hand-composed matrices
every frame, `MachineRig` builds the hierarchy the asset lacks — once, on mount:

```
rig__steerPivot            (on the steering axis)
  ├── handlebars           steers, does NOT compress (they are on the upper clamp)
  └── rig__forkCarrier     steers AND compresses
        ├── forks_l
        ├── wheel_lf.child
        └── bikedisc_f

rig__swingarmPivot         (at the swingarm boss, not the node origin)
  ├── swingarm
  ├── wheel_lr.child
  └── bikedisc_r
```

Verified live in the running scene:

```
rig__steerPivot    → [rig__forkCarrier, handlebars]
rig__forkCarrier   → [forks_l, wheel_lf.child, bikedisc_f]
rig__swingarmPivot → [swingarm, wheel_lr.child, bikedisc_r]
meshCount 67, duplicate uuids 0
```

Three empty `Object3D`s. No draw calls, no materials, no lights. Per-frame work is now two
rotations and one translation instead of eight matrix compositions, and the parts cannot
come apart.

---

## 3. Pivots — checked before animating

| Node | Origin vs rotation centre | Verdict |
|---|---|---|
| `wheel_lf.child` | origin (−0.001, 0.2898, −0.7388) vs bbox centre (·, 0.2898, −0.7388) — **delta 0.0000** | already at the axle, no wrap |
| `wheel_lr.child` | delta 0.0000 | already at the axle, no wrap |
| `bikedisc_f` | delta 0.0000 | already at the disc centre, no wrap |
| `bikedisc_r` | delta 0.0000 | already at the disc centre, no wrap |
| `forks_l` | translated, never rotated about its own origin | no wrap needed; reparented so it steers |
| `swingarm` | origin (−0.024, **0.3966**, **0.3902**) is the arm's **centroid**; the arm rotates about the boss at its forward end, measured at Y 0.4162, Z −0.0301 — **0.42 m away** | **WRAPPED** |
| `handlebars` | origin (0.009, 0.8574, −0.5391) sits inside the bar cluster, not on the steering axis | **WRAPPED** |

**Two nodes needed pivot wrapping. Four more needed reparenting to stop them detaching.
Four needed nothing.** The four wheels/discs would have been the easy ones to assume wrong;
they were the ones that were already right.

---

## 4. Fork axis — derived, and the prompt's premise corrected

The prompt asked to derive the fork axis "from the two fork nodes' relative positions".
**There is no second fork node.** The asset has one `forks_l` node covering the entire
front end; there is no `forks_u`. So that derivation was not available.

Derived instead from the fork **tubes** themselves — the `bmw_m1krr_engine` primitive of
`forks_l`, 5,975 tris — by slicing it into 24 horizontal bands and regressing the band
centroids (`analyse-rig.mjs` §6):

```
dz/dy = 0.4588  →  rake = 24.65° from vertical
unit axis (up the fork) = [0.0000, 0.9089, 0.4170]
```

**24.65° against the real S1000RR's 23.5° steering-head rake.** That 1.2° agreement is the
cross-check that the method worked — nothing in the pipeline knew the real figure.

Compression follows brake pressure through a real second-order spring
(`k = settle²`, `c = 2·settle·(1 − overshoot)`), so the dive overshoots and settles rather
than easing.

---

## 5. Peak lean, and whether the tyre clips

**Peak lean achieved: 54.0°** (measured live: `rootRotZ 53.92°` at progress 0.702).

### The tyre would have clipped badly, and why

The tyres are modelled as **square-shouldered cylinders with no crown radius** (front
0.120 m wide, rear 0.229 m). Rotating that about the contact line at X=0, Y=0 drives the
outer shoulder straight through the ground — **42 mm at 54°**. A real square-shouldered
tyre rides *up* onto its shoulder instead, so the lift is derived from the tyre geometry
itself: `lift(θ) = −min(rotated Y)` over all 4,003 tyre-only vertices, worst case of both
lean directions. Max interpolation error against the true geometry: **0.18 mm**.

### A second, larger cause found only by measuring

Sweeping the whole lap in the browser showed clipping at chapters **02 and 03**, where lean
is zero — so lean was not the cause. The **swingarm** was: rotating the arm about its pivot
swings the rear axle through an arc 0.74 m long, so 1.9° of squat drops the axle **24 mm**.
On a real machine the axle stays put and the chassis drops toward it; here the chassis is
the fixed root, so the same relative motion has to come back out as a lift of the whole
machine. `MachineRig` now computes that axle displacement analytically each frame and adds
`max(0, drop) · cos(lean)` to the root lift.

This is the bug that would have shipped invisibly: it never occurred at peak lean, only
under throttle, and only measurement found it.

### Result — full-lap sweep, 21 samples across progress 0 → 1

| Metric | Value |
|---|---|
| Samples clipping the ground | **0** |
| Worst tyre Y over the whole lap | **+0.0002 m** (contact patch stays planted) |
| Worst hard-part clearance | **+0.0309 m**, at peak lean, on the chassis |
| Max lean applied | **54.0°** |

Offline hard-part clearance for reference (`analyse-rig.mjs` §10, all 264,712 vertices):
54° → 27.4 mm, 56° → 16.4 mm, 58° → 3.7 mm, 60° → **−9.0 mm** (chassis through the floor).
`RIG_GEOMETRY.maxSafeLeanDeg = 54` is a hard clamp in the rig, so no amount of leva tuning
can put the machine through the ground.

### Residual, reported rather than hidden

Under heavy braking (progress ≈ 0.65, brake 98%) **both tyres sit ~16 mm above the ground**.
Fork compression moves the front wheel up the raked axis with the fork — which is what keeps
it attached, per the hierarchy fix — but the chassis does not dive to meet it, because a body
dive would push the rear tyre under. Nothing clips; the machine floats about 16 mm for a
moment. The correct fix is a chassis **pitch about the rear contact patch** rather than a
vertical lift, which is one extra rotation but interacts with the lean rotation's axis and
needs its own verification pass. Flagged deliberately instead of half-built.

---

## 6. Brake disc heat

Precomputed, never integrated in real time. `buildHeatCurve()` runs once at load — 1024
samples × 8 substeps × 2 discs, ~1 ms — and the rig samples a lookup. That makes scrubbing
exactly reversible and the same scroll position always show the same temperature.

Model: `dT/dp = heatRate·brake·(v/v_ref)/mass − T·(coolStatic + coolAir·(v/v_ref))/mass`.
Source term goes as brake force × road speed, so dragging the brake at walking pace does
almost nothing — which is correct. Front bias 0.74; rear thermal mass 0.55× (the rear rotor
is 0.118 m outer radius against the front's 0.161 m, measured), so it both heats and cools
faster.

The curve is renormalised so the front peak lands exactly on 1.0 regardless of how the trace
is edited. Without that, retiming the lap would silently move the disc across the bloom
threshold and the hero effect would either vanish or leak into every frame.

### Bloom threshold verification (threshold 0.9, exposure 1.15, bloom pre-tone-mapping)

Luminance = ramp colour (linear) × emissive intensity × exposure.

| Chapter | Front temp | Front luminance | Exceeds 0.9? |
|---|---|---|---|
| **00 intro** | 0.000 | **0.000** | **no** — emissive is exactly 0, nothing reaches the pass |
| 01 specifications | 0.000 | 0.000 | no |
| 02 design | 0.496 | 0.135 | no — visibly warm, does not bloom |
| 03 technology | 0.261 | 0.004 | no |
| **04 performance** | **0.990** | **3.135** | **YES** |
| 05 interactive | 0.742 | 0.848 | no — orange and cooling, just under |
| 06 final | 0.412 | 0.051 | no |

The front disc exceeds threshold over **13.2% of the lap (progress 0.668–0.851)**, centred
on the performance chapter. The rear peaks at 0.513 — a clear deep red beside the front's
orange-white — and never blooms, which is correct: deep-red steel genuinely does not throw
the light that orange-white steel does.

Cold-state confirmed live in inspect mode: every heat target reads `emissive #000000,
emissiveIntensity 0.000`. Exactly zero, not a small number.

**No light was added.** Emissive plus the existing bloom pass only. Roughness also tracks
temperature (0.22 cold → 0.46 hot) because hot metal is not the same surface as cold metal.

---

## 7. Performance — measured before and after on the same machine

`?lap=off` is a dev-only switch that renders the scene exactly as it was before this prompt
(no rig, no per-node clones), so before/after is two page loads apart rather than two
different builds. Identical 14 s full-page scrub, 1600×900.

| | Before (`?lap=off`) | After | Δ |
|---|---|---|---|
| Frames sampled | 945 | 925 | — |
| Median frame | 15.20 ms (**65.8 fps**) | 15.30 ms (**65.4 fps**) | +0.10 ms |
| Mean frame | 15.27 ms (65.5 fps) | 15.55 ms (64.3 fps) | +0.28 ms |
| p95 frame | 19.6 ms | 19.3 ms | −0.3 ms |
| p99 frame | 28.6 ms | 21.6 ms | −7.0 ms |
| **Draw calls** | **84** | **84** | **0** |
| **Triangles** | **313,216** | **313,216** | **0** |
| **Shader programs** | **34** | **34** | **0** |
| Geometries / textures | 104 / 100 | 104 / 100 | 0 |

**Cost: 0.10 ms per frame at the median — 0.6%.** No new draw calls, no new programs, no
`<Environment>` re-key, no `frames={Infinity}`.

Draw calls break down as 67 scene + 17 post passes (the bloom mip pyramid), confirmed by
instrumenting `gl.render` directly.

### Two measurement traps worth recording

1. **`PerfReporter` over-reports.** It logged "245 draw calls / 632,581 tris" after the
   change. Instrumenting `gl.render` per pass showed the real figure was 84 / 313,216 —
   identical to baseline. `gl.info.autoReset` is off and the reporter takes a 2-second
   `Math.max`, so when the compositor delivers frames faster than the reset runs, counters
   accumulate across renders. The profiler was wrong, not the scene.
2. **The preview pane throttles rAF to ~0.5 Hz when it lacks OS focus**, producing frame
   times pinned at exactly 2000 ms. The *pre-existing* build measured 0.7 fps under that
   condition. Every number in the table above was taken with the pane focused and shows
   zero throttle stalls.

---

## 8. Camera targets — resolved from live nodes

The prompt noted the manifest's centroids were computed at rest and would be wrong once the
machine moves. Two things had to be fixed.

**`useBikeTargets()` was resolving against `gltf.scene`, which is never rendered.** `<Bike>`
renders explicit JSX groups, not `<primitive object={scene}>`, so the refs it returned
pointed into a parsed graph whose transforms never move. It was also unused — `CameraRig`
read static manifest centroids. Harmless while the machine was a statue; useless the moment
it leans. It now resolves against the live rendered root, published by `<Bike>` through a
`useSyncExternalStore` subscription.

**Targets are corrected each frame** by storing each target's manifest centroid in that
node's own **local** space (captured once from its rest world matrix) and pushing it back
out through the node's live world matrix. That is exact under rotation as well as
translation, not just a world-space offset. `BOUNDS_TARGET` has no node, so it rides the
bike root's matrix — which is where lean and the lift live. Explicit coordinate targets are
left alone.

Corrections for the segment's two waypoints are interpolated by the same `local` fraction
the timeline uses, so a transition between waypoints with different subjects blends their
corrections rather than snapping. While the user drives in inspect mode the correction is
suppressed — the controls' target is the truth, and correcting it would drift the camera
under their hands.

`waypoints.ts` is unmodified. Verified: every waypoint still frames its subject at peak lean.

### One framing finding, with a lap change proposed (not a camera change)

At chapter 04 the camera sits low and behind the machine (azimuth 143°, elevation −7°). At
54° of lean the **rear** disc is clearly visible and glowing, but the **front** disc — the
one that actually blooms — is at the far end of the machine and occluded by bodywork. The
signature frame is therefore carried by the rear disc's deep red rather than by the front's
orange-white.

The frame reads well as it is: hard lean, glowing disc, telemetry alongside. But if the
front disc should be the hero there, the fix belongs in the lap, not the camera. Proposed
trace change: move the heaviest braking ~0.02 earlier (peak brake at ≈0.645 rather than
0.665) and hold more brake through the apex, so the **rear** temperature peaks at 0.70
rather than 0.703 and runs 0.6–0.65 instead of 0.513. That brightens the disc actually in
shot without touching a single camera value. Not applied — it is an art-direction call.

---

## 9. Telemetry HUD contrast, measured against the live render

Same method as `CONTENT_REPORT.md`: the rendered frame is read back from the drawing buffer,
each text element's bounding box is sampled, the **95th-percentile** luminance behind it
(not the mean — bright specks break legibility) is composited with the real alpha of the
panel's gradient at that pixel column, and contrast is WCAG relative luminance. Floors
4.5:1 normal, 3:1 large. Seven chapters × four viewports.

| Viewport | Elements | Worst chapter minimum | Failures |
|---|---|---|---|
| 1600 × 900 | 23 | 11.47:1 (specifications) | **0** |
| 1280 × 720 | 23 | 10.82:1 (technology) | **0** |
| 1096 × 626 | 23 | 9.79:1 (design) | **0** |
| 375 × 812 | 17 | 11.14:1 (design) | **0** |

Horizontal overflow: **0**.

### What the measurement caught

The first pass **failed**: 1600×900 was clean at 7.29:1 minimum, but 1280×720 showed
**3 failures with a minimum of 3.45:1**, under the floor. The cause was precisely the one
`CONTENT_REPORT.md` warned about — a gradient that decays *across* its own text. The panel's
`to left` gradient reached zero at the panel's left edge, which is exactly where the
instrument labels sit; they are the leftmost content in every row.

Fixed by moving the gradient onto a pseudo-element that extends **4.5 rem past the panel's
left edge**, so the ramp happens in dead space and every character sits on the near-full
strength part of it. Minimum went from 3.45:1 to 10.82:1 at that viewport, and no viewport
regressed.

### Placement

Bottom-right on desktop — chapter type is a left column capped at 34 rem, the rail is the
left edge, and the scroll indicator is bottom-left, so that quadrant is the only chrome-free
region. Two full-width, bottom-aligned blocks did collide (the final chapter's market
disclaimer and chapter 06's control panel); both now reserve `--telem-reserve`, declared
next to the panel that owns it. Verified at the final chapter: **24 px gap, no overlap**.
Below 720 px the chapters go bottom-anchored, so the panel moves to the top-right under the
nav and the reserve drops to zero.

Instrumentation, not a card: hairline rules, tabular numerals (without which the readout
jitters horizontally as digits change — the single thing that most makes a live gauge look
fake), wide-tracked mono labels. Updated by writing to DOM refs from one rAF loop; no
`setState` per frame.

---

## 10. Reduced motion

Verified with `?reducedMotion=1` at chapters 00, 02, 04 and 06:

| Check | Result |
|---|---|
| Wheel rotation over 700 ms | **0.000000 rad** at every chapter |
| Root lean rotation | **0.000°** at every chapter |
| Fork carrier travel | **0.00000 m** |
| Swingarm rotation | **0.00000 rad** |
| Disc emissive | **#000000 @ 0.00** at every chapter — fixed, not sampled |
| HUD values | still shown, and change **only per chapter** |

Disc temperature is held at a fixed value rather than sampled: a temperature that changed
chapter to chapter would make the discs brighten and dim as the user scrolled, which is the
pulsing reduced motion exists to prevent. The HUD reads the same held value, so the readout
and the machine still agree with each other rather than the panel claiming 650 °C beside a
black disc.

The lap is sampled at the **active waypoint's** progress rather than the live scroll
position, so the readout is discrete — the same approach `CameraRig` already uses. The HUD's
DOM writes are change-gated, so with a static input the loop touches no DOM at all.

---

## 11. Finishes and free inspect

Six finishes in `src/config/finishes.ts`. Stealth / Gloss / Satin are unchanged. Three are
real thin-film interference on `MeshPhysicalMaterial`:

| Finish | Iridescence | IOR | Thickness (nm) | Hue trajectory |
|---|---|---|---|---|
| **Nocturne** | 0.34 | 1.42 | 180–330 | blue → violet |
| **Ember** | 0.30 | 1.50 | 330–470 | amber → magenta |
| **Spectra** | 0.42 | 1.62 | 200–600 | full-band sweep |

Verified live on all four paint materials (all are `MeshPhysicalMaterial` — every one
carries `KHR_materials_clearcoat`, so GLTFLoader instantiates them as physical and the
fields are real):

```
vehicle_paint1                          iridescence 0.42  IOR 1.62  [200,600]
bmw_m1krr_livery [PRIMARY]              iridescence 0.42  IOR 1.62  [200,600]
vehicle_generic_smallspecmap [PRIMARY]  iridescence 0.42  IOR 1.62  [200,600]
vehicle_generic_smallspecmap [SECONDARY] iridescence 0.42 IOR 1.62  [200,600]
```

Art direction: strength caps at 0.42. The hue path is controlled by **thickness range**, not
by a colour picker, because that is what thin-film physics actually keys on. Every value
started at half its current setting and was raised only until the shift read at all — the
target is expensive multi-layer automotive paint, noticeable when you turn the machine and
nearly invisible when you don't, not an oil slick. All parameters are on leva.

Tint is applied through the existing paint branch exactly as specified —
`mat.color.setRGB(v, v, v).multiply(new THREE.Color(finish.tint))` — so the tuned dark-band
luminance is preserved and tint only modulates it. `#ffffff` is a true no-op, which the
three achromatic finishes use.

This also retires a documented limitation: `interactionBridge.ts` previously carried a long
note that true colour was not implementable because `Bike.tsx` hardcoded paint to achromatic
grey and was on the do-not-modify list. That restriction is gone.

**Free inspect** is a persistent toggle reachable from any chapter. It is **not** a second
handoff mechanism: it writes one boolean, which pins the rig's desired state to the
interactive waypoint and forces `inBand` true. The existing `inBand` / `armed` machinery
then does everything — the SETTLING branch waits for the camera to converge before arming,
and leaving takes the same `syncFromWorld()` path out.

Pinning `desired` is also what makes entry safe from a close-up chapter: arming at chapter
02's 0.86 m framing would hand OrbitControls a distance outside its own 1.9–5.5 m limits and
snap the camera outward. Settling first means the limits always match where the camera
already is.

Verified: entered from chapter 04 at 54° of lean, the machine settled to `lean 0.12°,
speed 0.2 km/h, lapBlend 0.002` — level and idle, as specified. The finish selector lives in
the inspect panel, and is the same `<FinishSelector>` component chapter 06 uses so the two
lists cannot drift apart.

---

## 12. Screenshots

In `shots/`, captured from the live render at 1600×900 via a dev-only `POST /__shot`
endpoint (`vite.config.ts`, `apply: 'serve'`, excluded from production builds).

| File | State |
|---|---|
| `chapter00-intro.jpg` | Stationary, idling, upright. Discs cold — 38 °C, emissive exactly 0. |
| `chapter02-design.jpg` | Headlight close-up, upright, pit-lane speed. Front disc visibly warm (0.496) and correctly **not** blooming. |
| `chapter04-performance.jpg` | 54° lean, 58% brake, 78 km/h, gear 2. Rear disc glowing orange. The signature frame. |
| `inspect-stealth.jpg` … `inspect-spectra.jpg` | Inspect mode, machine settled level, one per finish. |

---

## 13. Rules compliance

| Rule | Status |
|---|---|
| Telemetry labelled simulated, everywhere | `SIMULATED LAP` + "Not recorded data" permanent in the HUD head; banner comments in every telemetry module; `sr-only` description states it is not recorded data |
| Lap behaviour lives in `lapTrace.ts` as data | Yes. No speed, lean, gear or rpm appears in any component. The disc °C mapping lives in `brakeHeat.ts`, in the telemetry layer, not in the HUD |
| Verify pivots and hierarchy before animating | §2, §3 — done first, and it changed the design |
| Precompute the thermal curve | §6 — once at load, sampled thereafter |
| No new lights, no `<Environment>` re-key, no `frames={Infinity}` | None added; programs and draw calls unchanged (§7) |
| Do not modify `waypoints.ts` | Unmodified |
| Bad framing → report and propose a lap change | §8 — reported, lap change proposed, no camera value touched |

`tsc -b` clean. `eslint .` clean. `npm run build` succeeds.

### Interpolation note

The trace uses **monotone cubic Hermite** (Fritsch–Carlson), not linear and not Catmull-Rom.
Linear gives the trace visible corners at every keyframe — a stepper motor, not a machine.
Catmull-Rom overshoots, which on this data means `brake01` above 1.0 going into the peak,
negative speed on the way down to the pit-lane crawl, and lean beyond the verified
ground-clearance limit — all values that were never authored. Fritsch–Carlson is smooth and
provably stays inside the authored range, so the interpolated trace can never claim
something the data does not.

### Known pre-existing issue, not introduced here

`[look] no applier registered for animated path "_gsap"` warns once at load. GSAP writes a
`_gsap` bookkeeping property onto the tweened look proxy and `applyLookDeltas` iterates all
keys. Harmless and pre-dates this prompt; left alone as out of scope.
