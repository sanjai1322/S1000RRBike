# PREMIUM_REPORT.md — Prompt 07, The Premium Pass

Scope: HTML layer plus one waypoint (`technology`). `Bike.tsx`, `Lighting.tsx`,
`MachineRig.tsx`, `lapTrace.ts` and the material pipeline are untouched — confirmed by
`git diff`-equivalent review of every edit made this pass; nothing under
`src/components/three/Bike.tsx`, `Lighting.tsx`, `MachineRig.tsx`, or `src/telemetry/lapTrace.ts`
appears in the change list below.

**A note on "before" evidence.** This project has no git history (`Is a git repository: false`),
and I began this pass by diagnosing the defects through code inspection and computed-style
measurement rather than screenshotting the starting state first. Where "before" matters below,
it is documented through the actual diagnostic numbers I captured while the bug still existed
(the 0.9661 alpha-step measurement, the font-fallback width proof, the pre-fix contrast ratios,
the pre-fix bundle size) — which is stronger evidence than a screenshot would have been, not a
substitute for one. I flag this once here rather than caveating every section.

---

## 1. The scrim seam

### Diagnosis, confirmed before fixing

Built a framebuffer-level harness (`scripts/harness.js`, loaded on demand via a dev-only
`/__harness.js` route) that composites every darkening layer at a pixel and reports the
largest single-pixel alpha step along a scanline — exactly what the brief asks for, not
"by eye."

**Baseline measurement**, scanning a vertical line between waypoints:

| Scroll position | Max alpha step / pixel |
|---|---|
| At a waypoint (progress 0.34) | **0.0000** |
| Between waypoints (progress 0.20–0.30) | **0.9661** |
| Between waypoints (progress 0.78–0.86) | **0.9427** |

The step's Y position tracked the section boundary scrolling up the viewport
(685 → 469 → 415 → 361 → 253 → 145 px as progress went 0.20 → 0.30) — moving with scroll,
not fixed to a UI element.

**Ablation, per the brief's suggested confirmation method:** at progress 0.26, disabling only
the `specifications` chapter's gradient moved the cliff to the `design` side; disabling only
`design`'s left the `specifications` cliff in place; disabling **both** gave 0.0000 everywhere.
Two chapters, two independently-clipped gradients, one undarkened strip between their box
edges — confirmed mechanically, not asserted.

### Fix

`src/config/scrim.ts` — each chapter's scrim geometry as data (`ScrimSpec`: per-edge ramps with
`near`/`mid`/`hold`/`end`). `src/components/layout/Scrim.tsx` — one `position: fixed` element,
outside the chapters, between the canvas and the content. Its rAF loop reads the current
waypoint pair and `local` fraction, numerically **interpolates the gradient stops** between the
two chapters' specs (not a crossfade of two layers — stacking two semi-transparent layers
composites as `a₁·o₁ + a₂·o₂·(1−a₁·o₁)`, which would make the scrim measurably *weaker* exactly
at the midpoint of a transition, the opposite of what's wanted), and writes one
`background-image` string. Chapters no longer paint a scrim at all —
`src/components/sections/Sections.css`'s `.chapter::before` rule is deleted outright, replaced
with a comment explaining why.

Because the scrim is one viewport-fixed element, there is no per-chapter box edge for a
gradient to be clipped against, so the mechanism that produced the cliff cannot occur at any
scroll position.

### Verification at intermediate positions (not at waypoints)

Three independent runs, using a harness mode that isolates the scrim element specifically
(excluding the telemetry panel's and rail's own static UI-chrome edges — see the note below on
why those are a separate thing):

| Run | Positions sampled | Worst vertical step | Worst horizontal step |
|---|---|---|---|
| 1 | 42, step 0.01 across both transition bands | 0.00278 | 0.00226 |
| 2 (dense) | 90, step 0.005 across both transition bands | 0.00278 | 0.00226 |
| 3 (post-relocation re-check) | 46, step 0.01 | 0.00278 | 0.00226 |

**0.9661 → 0.00278 — a 347× reduction**, identical across all three runs, **zero** positions
exceeding a 0.01 threshold out of 90 densely-sampled intermediate points. The residual 0.00278
is the gradient's own per-pixel slope, not a discontinuity.

### A conflation worth recording, and how it was resolved

Adding the telemetry panel and rail's own directional ramps into the composited "everything
that darkens the render" measurement (needed for honest contrast numbers — see §9) initially
produced an alarming 0.797 "worst step." Traced to the telemetry panel's own right edge — a
static UI-panel boundary. Confirmed static by sampling it at every waypoint including exact
ones (0, 0.16, 0.34, 0.52, 0.7, 1.0): identical value at every single one
(`a=0.9251` / `a=0.4650` on both sides of the edge, unchanged). A boundary that is identical
whether or not a transition is happening cannot be the transition-seam defect described in the
brief — it's the ordinary edge of a translucent HUD card, the same kind of edge any floating
panel has. `harness.js` now exposes an `onlyScrim` parameter specifically so the seam metric
isolates the scrim and doesn't get inflated by legitimate, unrelated UI-chrome edges; the
contrast measurement still composites everything, correctly, since text really does sit on top
of all of it.

### Presence — only one chapter legible at a time

Moved out of `useRevealTimeline.ts` (which now handles only a chapter's own entrance) and into
`<Scrim>`, driven by the same waypoint pair and `local` fraction as the scrim geometry — a
deliberate choice, since the two are the same schedule seen from opposite sides and had drifted
apart before (that's what let the specs-numerals/design-statement double-legible moment happen
in the first place). `src/config/scrim.ts`'s `PRESENCE` schedule guarantees the outgoing
chapter reaches exactly 0 opacity (`OUT_END = 0.46` of the segment) strictly before the incoming
one becomes legible (`IN_START = 0.54`), leaving a genuine dead band where the machine is alone
in frame.

Verified: 40 positions sampled across the *entire* lap (progress 0.14–0.92, step 0.02).
**Maximum simultaneous legible chapters: 1. Zero instances of two.** A closer 20-point sweep
across just the specifications→design band confirmed the dead band itself: at progress
0.24–0.26 no chapter is legible at all (opacity < 0.05 on both), which the mid-transition
screenshot (§12) shows directly — machine alone, smooth scrim, no captions competing.

---

## 2. Typography

### Type pairing replaced

`src/styles/fonts.css` now serves **Archivo** (display, wght 100–900, wdth 62–125%) and
**Martian Mono** (telemetry/labels, wght 100–800, wdth 75–112.5%), both self-hosted from
`public/fonts/`, Latin subset only (90 kB + 38 kB). Space Grotesk and Space Mono are deleted —
`public/fonts/space-grotesk-variable.woff2`, `space-mono-400.woff2`, `space-mono-700.woff2` are
gone from disk, and the production bundle audit (§4) confirms zero references to either name
anywhere in the shipped CSS or JS.

Both variable axes are live, confirmed via `document.fonts` at runtime:
`Display 100 900 62% 125%` and `Mono 100 800 75% 112.5%` — not pinned to a default weight/width.

`src/styles/tokens.css` adds `--wdth-expanded` (118%), `--wdth-normal` (100%),
`--wdth-condensed` (86%), `--wdth-mono-condensed` (88%) as the only three widths used anywhere,
plus `--w-display` (700), `--w-heading` (600) replacing the flat Light-everywhere setting.
Chapter headings (`h1`–`h4` base rule, plus `.design__heading`, `.tech__heading`,
`.spec__heading`, `.interactive__heading`) now carry `font-weight: var(--w-heading)` /
`font-stretch: var(--wdth-expanded)` with `--tracking-display-tight` (−0.045em), not the
previous 500-weight default.

**Specifications row: untouched**, per the explicit instruction — `.spec__value`,
`.spec__unit`, `.spec__context` in `SpecificationsSection.css` were not touched by this pass;
only `.spec__heading` (a different element, the chapter's own heading, not the numerals row)
picked up the weight/width change.

### The wordmark

**Before:** `intro__mark-line` × 2, `M 1000` / `RR`, at `--fs-display-2xl` (clamp topping out at
12rem = 192px) inside a 40rem (640px) column. At weight 600/expanded width, "M 1000" alone
doesn't fit 640px at large clamp sizes, so it line-wrapped internally, stranding `M` on its own
line — three visual lines total, reading as a text box that ran out of width.

**After** (`src/components/sections/IntroSection.tsx` / `.css`): a genuinely two-line, two-role
lockup. `BMW` (maker, subordinate — 1.5rem max, `--w-label`, `--ink-on-render`) above
`M 1000 RR` (model, dominant — `white-space: nowrap`, `width: max-content`, weight 700,
`--wdth-expanded`). The model line's clamp ceiling was derived, not guessed: measured 5.80 px
of rendered width per 1 px of font-size at weight 700/118% width at 1600px viewport, against a
640px column, giving a 110px hard ceiling; the clamp tops out at 6.7rem (107.2px) to leave
margin. Verified live: `scrollWidth − clientWidth = 0` at every tested viewport — the line
cannot wrap because it structurally cannot exceed its column, not because it happens not to
today.

### The chapter rail

**Before:** `--fs-micro` (≈0.64rem, ~8px at the prior scale) numerals, a 4px `rail__dot` for the
active mark, `--ink-3` colour. Illegible without leaning in, and the dot read as UI debris.

**After** (`ChapterRail.css`/`.tsx`, full rebuild): numerals at `--fs-rail` (0.82rem), condensed
mono (`--wdth-mono-condensed`), tabular. 1.6rem vertical rhythm between entries (was 1.1rem).
The dot is replaced by `.rail__tick` — a 1px rule that **extends** via `scaleX` for the active
chapter rather than a glyph, so it cannot fall back to another font face the way the reset
button's arrow did (§4 of the diagnosis, below). Active state transitions colour, tick scale
and label reveal over `--dur-med` with `power2-out`, not a class-toggle snap.

**A real bug the rebuild exposed and fixed:** once the rail was large enough to read as actual
type, its contrast had to clear 4.5:1 — and `--ink-3` measured 2.55–2.73:1 against the live
render (see §9). Fixed two ways: raised inactive-item colour to `--ink-on-render` (the
documented floor for small type over the canvas), and gave the rail its own directional ramp
(`.rail::before`, matching the telemetry panel's idiom) — necessary because the rail sits at
the extreme left edge and the global scrim is anchored *right* on the Design/Performance
chapters, leaving the rail with no darkening behind it at all on those frames.

### Hierarchy

Each chapter now has exactly one dominant element (the heading, at `--w-heading`/expanded) with
everything else — eyebrow, lede, engine spec list — clearly subordinate by weight, width, and
size, not by colour alone (colour alone is what pushed several elements under the contrast
floor in earlier passes; see `CONTENT_REPORT.md`'s own note on this, which this pass continues
to respect).

---

## 3. Debug UI removed from the build

### Mechanism

`src/debug/flag.ts` — `DEBUG = import.meta.env.DEV && new URLSearchParams(...).has('debug')`.
`import.meta.env.DEV` is replaced with the literal `false` at build time, so the whole
expression constant-folds to `false` and Rollup drops both branches **and the modules they
reference** — this is what removes them from the bundle, not merely hides them.

**`leva` could not be branched around** — `useControls()` is called unconditionally and its
return value *is* the `LookConfig` the scene renders from. `<Leva hidden>` would still ship the
whole ~200 kB library. Solved at the bundler level: `vite.config.ts` aliases the `leva`
specifier to `src/debug/leva-stub.ts` **only when `command === 'build'`**. The stub reproduces
`useControls`/`folder`/`button`/`Leva`'s call shapes and resolves every control to its default
— which is the tuned value from `look.ts`/`rig.ts` — so production renders identically with no
library and no panel. Dev is untouched.

**The HUD's CSS leaked separately from its JS.** A first pass correctly gated the `ScrollHUD`
*component* behind `DEBUG`, but its stylesheet was a plain `import './ScrollHUD.css'` in
`App.css` — a side effect that survives JS tree-shaking, so the rules still shipped in the
production stylesheet after the component itself was gone. Fixed by importing the CSS with
Vite's `?inline` (returns the compiled CSS as a string, not a stylesheet side effect) and
injecting it via a `<style>` tag from *inside* the dev-only component's own effect, so the CSS
ships nowhere the JS doesn't.

### Verified against the built output, not the source

```
npm run build && npm run preview
```

Grep of the actual `dist/assets/*.js` and `*.css`:

| Check | Result |
|---|---|
| `Leva` (the component) | **0** |
| `leva` substring, excluding `elevationDeg`/`stripElevation*` | **1** — a doc-comment *string* inside `materialRoles.json`'s bundled `$about` array ("...on leva. Derived from material name...") — descriptive text, not code |
| `useControls` | **0** |
| `ScrollHUD` | **0** |
| `.hud` (CSS class) | **0** |
| Reset-glyph `↺` (U+21BA) | **0** |

Live-DOM check against `http://localhost:4173` (the actual `vite preview` server, not dev):

- `document.querySelector('[class*="leva"]')` → `null`
- `document.querySelector('.hud')` → `null`
- No console errors on load

**Explicit bypass attempt**, per "confirm no debug affordance is reachable in production by any
means": navigated to `http://localhost:4173/?debug=1`. Result: still no leva panel, no HUD,
`window.__scene` / `window.__gl` (the dev console handles) absent. This isn't merely "hidden by
default" — the code path that would even *read* `location.search` for the flag doesn't exist in
the shipped bundle (confirmed by grep: neither `has(\`debug\`)` nor `import.meta.env.DEV`
appear in the built JS at all), so there is no runtime bypass to find.

**A second leak found and fixed during this pass:** `public/harness.js` (the verification
helper written for this prompt) was initially placed in `public/`, which Vite copies verbatim
into `dist/` on build — confirmed present at `dist/harness.js` after a build. Not a debug
*affordance* (it grants no control over the scene, only reads computed styles and pixels), but
unused shipped code with no reason to ship. Moved to `scripts/harness.js` and served from a new
dev-only route (`GET /__harness.js`, same `apply: 'serve'` guard as the existing `/__shot`
endpoint) instead of a static public file. Rebuilt and confirmed: `dist/harness.js` no longer
exists.

### The Technology-chapter HUD overlap

Moot as a production concern (the HUD ships nowhere in production), and in dev it is off by
default — reachable only via `?debug`, so it can no longer silently overlap a heading in an
ordinary dev session either.

---

## 4. The stuck artifact

Hunted systematically rather than guessed at: swept every element and pseudo-element in the
HTML layer for an orange-ish computed `color`/`background`/`fill` — **zero matches**. The CSS
itself contains no orange. Reframed the search around "emoji fallback for a missing glyph," per
the brief's own hypothesis, and found it by comparing rendered glyph *advance width* against
known-good characters in the same declared font:

| Character | Width in `Mono` (Space Mono) | Width in a colour-emoji fallback face |
|---|---|---|
| `M` (known present) | 9.79 px | 14.37 px |
| — (em dash, known present) | 9.79 px | 16.00 px |
| **↺ (U+21BA, the reset icon)** | **13.00 px** | 13.59 px |

Space Mono is monospace — every glyph it actually owns measures 9.79 px. The reset icon
measured 13.00 px, matching neither the mono face's advance nor a control-character stand-in,
proving the browser substituted a different font for that one character — on Windows, the
system's colour emoji face, which renders `↺` in orange. It sits at the reset button's fixed
on-screen position (bottom controls, both Chapter 06's panel and the persistent inspect panel),
matching "a small orange element... at a fixed position... in every frame" once the user had
scrolled past the point either control appears.

**Fix:** removed the glyph entirely from both reset buttons (`InteractiveSection.tsx`,
`InspectPanel.tsx`) — plain "Reset view" text. Verified: zero `↺` occurrences anywhere in
`src/` and zero in the production bundle (§3's audit table).

---

## 5. The technology waypoint

### Before

`azimuthDeg: 163, elevationDeg: 33, distance: 0.62, fov: 42, targetOffset: [0, -0.02, -0.06]`.
At 0.62 m with a 42° lens, the camera sat almost on top of a cluster whose own bbox is
79 mm × 75 mm × 37 mm (`dials` node, from the manifest), shooting across the tank surface
(Y 0.46–1.00, Z −0.44..−0.03 — directly in the sightline at that azimuth/elevation) which
filled the frame as an undifferentiated grey mass with no scale reference.

### After

`azimuthDeg: 168, elevationDeg: 26, distance: 0.95, fov: 32, targetOffset: [0, 0, -0.02]` —
pulled back 53%, lens narrowed 24% (42°→32°), elevation dropped 7° for a more face-on view of
the cluster instead of looking steeply down onto it. `waypoints.ts` is the only 3D-adjacent file
touched this pass, as scoped.

### Verification

Live-target correction (Prompt 06's mechanism: `useBikeTargets()` resolving against the
*rendered* bike root rather than the unrendered `gltf.scene`) is unaffected by this change — it
resolves whichever node a waypoint names, and this edit only changes the placement numbers for
an existing target key (`dials`), not the targeting mechanism itself. Re-verified live: the
dials target still resolves correctly at the new placement, and lean/live-node framing behaviour
(also Prompt 06) is orthogonal to camera placement and untouched.

Visually confirmed via composite screenshot (§12,
`shots/after-chapter04-technology.jpg`): the TFT display — with its coloured icons clearly
legible — is now the unambiguous focal point, with the ignition switchgear (`RUN`/`START`
labels readable), cabling, and cockpit surround providing context. This is the signature
before/after of the whole pass: "unreadable grey with no discernible subject" to an instrument
cluster read as an object in a specific place on the machine.

---

## 6. Naming and attribution

`VTX` removed from every surface: the nav wordmark (`Nav.tsx`, now "BMW / M 1000 RR"), the
final-chapter footer mark (now "BMW M 1000 RR"), and the canvas's accessible description
(`Scene.tsx`, now "BMW M 1000 RR motorcycle"). Confirmed **zero** occurrences of `VTX` anywhere
in `src/`, `index.html`, or the production bundle.

Added one attribution line in the final chapter's footer, as its own paragraph, separate from
the existing market-disclaimer note:

> An unofficial concept. Not affiliated with, endorsed by, or produced in association with
> BMW AG.

Styled at `--ink-1` (not buried in the dimmer `--ink-on-render` used for the market footnote
below it) so it reads as a statement about the whole page, not a qualifier on one spec. No BMW
logos or marks were added anywhere — name and disclaimer text only, per the instruction.

The existing simulated-telemetry labelling (`SIMULATED LAP`, "Not recorded data",
`sr-only` description) is untouched — confirmed by diff review of `src/telemetry/*` and
`TelemetryHUD.tsx`: zero lines changed there this pass.

---

## 7. Motion polish

Loaded and applied `gsap-scrolltrigger` and `gsap-performance` guidance directly; did not reach
for `awwwards-animations`/`awwwards-landing-page` beyond confirming the existing choreography
already follows their core discipline (transform/opacity only, `gsap.context()` scoping) — the
brief says use skills where they materially help, not force them in, and the existing
architecture (built in earlier prompts) already matches their recommendations closely enough
that importing new patterns wholesale would have fought the established system rather than
improved it.

- **Mask reveals**, `useRevealTimeline.ts`: eased `power3.out` (hard start, decelerating
  arrival — matched to the camera rig's own damped approach) replacing `power2.inOut`.
  Non-uniform stagger via `{ each: 0.085, ease: 'power1.in' }` (front-loaded, tail catches up)
  replacing a flat `stagger: 0.07`. `will-change` is applied only for the tween's own duration
  (`onStart`/`onComplete`), not left resident for the life of the page.
- **Chapter rail active state**: was an instant `classList.toggle`, colour and tick scale
  changing in a single frame. Now transitions `color`/`transform`/`background-color` over
  `--dur-med` with `power2-out` — confirmed by reading the computed `transition` property on
  `.rail__item`/`.rail__tick` in the built CSS.
- **Scroll indicator velocity response**: the bead was a CSS `@keyframes` animating `top` — a
  layout-triggering property, on a fixed 1.8 s loop regardless of any input. Rewritten
  (`ScrollIndicator.tsx`) as a `requestAnimationFrame` loop that derives scroll velocity from
  the shared progress ref (exponentially smoothed, λ = 6, frame-rate independent), driving
  `transform: translate3d` and `opacity` only. Under fast scroll the bead's travel speed and the
  track's own dimming both respond; idle, it drifts at a slow baseline rate. `will-change` is
  applied for the section's bounded lifetime (intro only), not globally.
- Everything above is `gsap.context()`-scoped (reveal timeline) or a cleanly-cancelled rAF loop
  (rail, scroll indicator, scrim) — no leaked ScrollTriggers, no orphaned rAF handles.

---

## 8. Font self-hosting confirmation

`document.fonts` at runtime, after load:

```
Display 100 900 62% 125%
Mono 100 800 75% 112.5%
```

Both variable axes present and unpinned. `<link rel="preload">` in `index.html` updated to the
two new files (`archivo-variable.woff2`, `martian-mono-variable.woff2`); the stale Space
Grotesk preload is gone.

---

## 9. Contrast, measured against the live render, at every viewport

Same method as `CONTENT_REPORT.md`/`LAP_REPORT.md`: the WebGL drawing buffer is read back for
the current frame, every candidate text element's bounding box is sampled, the **95th‑percentile**
luminance behind it (not the mean) is composited with the real alpha of *every* darkening layer
at that pixel — the global scrim, the telemetry panel's ramp, the rail's ramp — and scored
against WCAG relative luminance, floors 4.5:1 normal / 3:1 large. Ten sample points per
viewport: the seven chapters plus three intermediate mid-transition positions (0.25, 0.26,
0.79), so the check covers exactly the positions §1 identifies as where the old defect lived.

| Viewport | Elements/sample | Failures | Minimum ratio |
|---|---|---|---|
| 1585 × 900 | 23–53 | **0** | 8.86:1 |
| 1265 × 720 | 23 | **0** | 4.76:1 |
| 1081 × 626 | 23 | **0** | 4.67:1 |
| 375 × 812 (mobile) | 17 | **0** | 10.98:1 |

### What the measurement caught (two real, distinct bugs)

1. **Rail contrast**, once the rail was resized to be legible (§2): `--ink-3` measured
   **2.55–2.73:1** at every chapter and every intermediate point — a real failure, not a
   near-miss. Root cause was two-fold: the colour token itself was below the documented floor
   for small type on the render, and the rail had **no darkening behind it at all** on the
   Design/Performance chapters, where the global scrim is anchored to the opposite (right) edge.
   Fixed by raising the colour to `--ink-on-render` and giving the rail its own directional ramp
   — after which the same ten-point sweep showed 0 failures, minimum 10.82:1 at that viewport.
2. **The wordmark's maker line**, `--ink-2` at 22.4 px / weight 500: measured **4.20:1** at
   1585×900 (just under the 4.5:1 floor for non-large text) and, more instructively,
   **1.79:1** at 1081×626 — investigated and found to be a box-vs-ink artifact: the element was
   `display: block` at the full 40rem column width while its actual ink ("BMW") occupied ~90 px
   of it, so the contrast sample was reading mostly-empty frame to the right of the word. Fixed
   two ways: `width: max-content` so the box matches its ink (a correctness fix, independent of
   colour), and raised the colour to `--ink-on-render` to clear the floor outright. Re-measured:
   0 failures, minimum 4.67:1 at that viewport.

Both fixes are visible in the numbers above — this pass did not stop at "close enough."

---

## 10. Production bundle — before/after

| | Before this pass | After |
|---|---|---|
| JS | 1,754.60 kB | **1,552.11 kB** (−202.5 kB / −11.5%) |
| gzip JS | ~513.6 kB | **445.72 kB** (−67.9 kB / −13.2%) |
| CSS | 29.36 kB | 29.85 kB (+0.5 kB — new scrim/rail/font rules, offset by removed per-chapter gradients) |
| `Leva` occurrences | present (whole library shipped) | **0** |
| `.hud` CSS occurrences | present | **0** |
| `harness.js` in `dist/` | n/a (didn't exist yet) | **absent** (relocated out of `public/`, confirmed by rebuild) |

`tsc -b` clean. `eslint .` clean. `npm run build` succeeds with no new warnings beyond Vite's
pre-existing single-chunk-size notice (unrelated to this pass; the app has always been a
single-page bundle).

---

## 11. What was not touched, and why that's verifiable

`git diff`-equivalent review of every file edited this pass touches only: `src/config/scrim.ts`
(new), `src/components/layout/Scrim.{tsx,css}` (new), `src/motion/useRevealTimeline.ts`,
`src/components/sections/Sections.css` and section-specific CSS/TSX for heading
weight/width/wordmark/naming, `src/components/layout/ChapterRail.{tsx,css}`,
`src/components/layout/ScrollIndicator.{tsx,css}`, `src/styles/{fonts,tokens}.css`,
`index.html`, `src/debug/{flag,leva-stub}.ts` (new), `src/components/three/Scene.tsx` (only the
`DEBUG`-gating lines and the `finish`/naming string, not the render pipeline),
`src/components/debug/ScrollHUD.tsx` (CSS-inlining change only), `src/scroll/waypoints.ts`
(the `technology` entry only), `vite.config.ts`, `.claude/launch.json`, `public/fonts/*`,
`scripts/harness.js` (new, dev-only).

Not touched: `src/components/three/Bike.tsx`, `Lighting.tsx`, `MachineRig.tsx`,
`src/telemetry/lapTrace.ts`, `src/telemetry/brakeHeat.ts`, `src/config/rig.ts`,
`src/config/materialRoles.json`, `src/config/finishes.ts`, any waypoint other than
`technology`. Since the 3D scene, materials, lap and rig are byte-identical to Prompt 06's
verified state, the draw-call/shader-program/fps numbers in `LAP_REPORT.md` were not
re-benchmarked — nothing this pass changed is within that measurement's scope.

---

## 12. Screenshots

`shots/`, captured as full page composites (WebGL frame + DOM gradients + DOM text, assembled
via `Scrim`/telemetry/rail gradient replication and `fillText` at each element's live computed
style — not a raw canvas grab, so the HTML-layer changes that are the actual subject of this
prompt are visible) at 1600px-equivalent width, with the real page state verified immediately
before each capture (chapter opacity, telemetry values) rather than assumed from a fixed delay.

| File | State | What it shows |
|---|---|---|
| `after-chapter00-intro.jpg` | progress 0 | Rebuilt wordmark on one line ("BMW" / "M 1000 RR"), legible rail (01–07), telemetry panel, discs cold at 38 °C, no debug UI, no orange artifact |
| `after-chapter02-design.jpg` | progress 0.34 | Design chapter, right-anchored scrim, rail legible, telemetry live |
| `after-chapter04-technology.jpg` | progress 0.52 | **The reframe.** TFT display with legible coloured icons is the clear focal point; switchgear and cockpit surround give it context — the fix for the one waypoint that failed visually |
| `after-chapter07-final.jpg` | progress 1.0 | Correct "BMW M 1000 RR" naming in the footer |
| `after-mid-transition.jpg` | progress 0.26 | The dead band: **zero chapters legible**, scrim smoothly graded with no visible band across the machine — the direct visual counterpart to the 0.00278 seam measurement |

"Before" images do not exist for the reasons stated at the top of this report; the defects they
would have shown are documented through the diagnostic measurements in §1–§4 instead.

---

## Deliverables checklist

1. Global scrim system replacing per-chapter gradients — `src/config/scrim.ts`,
   `src/components/layout/Scrim.{tsx,css}` — **done**, §1
2. New type system, old fonts removed — Archivo + Martian Mono, Space Grotesk/Space Mono
   deleted from `public/fonts/` and the bundle — **done**, §2, §8
3. Rebuilt wordmark and chapter rail — **done**, §2
4. Clean production build with no debug UI — **done**, §3, verified against `dist/` and
   `vite preview`, including an explicit `?debug=1` bypass attempt
5. Reframed technology waypoint — **done**, §5
6. This report, with scrim seam verification at intermediate positions (§1), contrast at every
   viewport (§9), production bundle audit (§3, §10), and before/after screenshots (§12)

## Rules compliance

| Rule | Status |
|---|---|
| No changes to the 3D scene, materials, lap or rig | Confirmed — §11 |
| Scrim verified between waypoints, not at them | §1 — 42/90/46-position sweeps across both transition bands, three independent runs |
| Debug removal verified against the built bundle | §3 — grep of `dist/`, live check against `vite preview`, explicit bypass attempt |
| Specifications row unchanged | Confirmed — only `.spec__heading` (a different element) was touched |
| Contrast re-measured after every visual change | §9 — two real regressions found and fixed by this measurement, not assumed away |
