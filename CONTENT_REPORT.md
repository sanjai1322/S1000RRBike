# Content Report — Chapters, Typography & Content

HTML content layer over the existing scroll-driven camera. `CameraRig.tsx`,
`waypoints.ts`, `Bike.tsx`, `Lighting.tsx` and the material pipeline are
untouched — verified by the camera-position regression below.

---

## 1. Canvas mounts exactly once — confirmed

| Check | Result |
|---|---|
| `document.querySelectorAll('canvas').length` | **1**, at every waypoint and after every resize |
| `window.__scene` identity | same live instance throughout |
| Document height, desktop 1600×900 | **6300px** = exactly 7 × 900 (unchanged from the pre-content baseline) |
| Document height, mobile 375×812 | **5684px** = exactly 7 × 812 |
| Ticker functions on `gsap.ticker` | **2** — still exactly one animation loop |

`useScrollProgress()` and `useInteractionBridge()` are each called **once**, in
`App.tsx`, and passed down to both `<Scene>` and `<Chapters>`. `Scene.tsx` was
changed to accept `scroll` as a prop instead of calling the hook itself: a
second call would have constructed a second Lenis instance and a second
ScrollTrigger competing for the same scroll position.

### Camera regression check

Every waypoint still resolves to its Prompt 03 position (max deviation 0.03
units, which is damping convergence within the sample window):

| # | id | Prompt 03 | With content |
|---|---|---|---|
| 0 | intro | −1.84, 1.00, −2.37 | −1.82, 1.00, −2.35 |
| 1 | specifications | −2.03, 1.09, −1.61 | −2.02, 1.08, −1.60 |
| 2 | design | −0.34, 0.65, −1.52 | −0.34, 0.66, −1.51 |
| 3 | technology | −0.17, 1.26, −0.16 | −0.17, 1.26, −0.16 |
| 4 | performance | −1.15, 0.36, 1.54 | −1.14, 0.37, 1.52 |
| 5 | interactive | −2.68, 1.32, −1.38 | −2.66, 1.32, −1.37 |
| 6 | final | 2.40, 1.55, −2.41 | 2.37, 1.55, −2.40 |

---

## 2. Performance during scrub

Measured back-to-back in the same session, driving all seven waypoints with
scrub, sampling every `requestAnimationFrame` delta. Desktop 1600×900.

| | fps | avg | median | p95 | worst | dropped (>33ms) | draw calls |
|---|---|---|---|---|---|---|---|
| **With content** | **53.1** | 18.84 ms | 18.30 ms | 23.1 ms | 32.3 ms | **0 / 386** | 84 |
| Content hidden | 54.1 | 18.49 ms | 18.10 ms | 22.4 ms | 33.1 ms | 1 | 84 |

**Delta: 1.0 fps (1.8%).** Draw calls are identical at 84 — the content layer
adds nothing to the GPU, and no frame was dropped with it present.

An early-session baseline recorded 107.5 fps for the same scene at the same 84
draw calls. That figure is **not** a valid comparison: by the end of the session
the machine's own at-rest fps for an unchanged scene had fallen to 51–53
(thermal/load drift over a long run), which is why the controlled A/B above was
run back-to-back rather than against the earlier number.

Content is kept cheap deliberately:
- Nav, chapter rail, scroll indicator and cursor read scroll state in their own
  rAF loops and write to the DOM directly. None of them call `setState` per
  frame — that would re-render the tree and re-key the `<Environment>`.
- Chapter reveals are `transform`/`opacity` only.
- The per-chapter gradients are static CSS, not animated.

---

## 3. Chapters where type fought the composition

Four genuine conflicts, all found by measurement rather than eye.

### 3.1 Performance — the pin desynced the camera (pin removed)

The brief allows pinning here, so a pin was built and measured. GSAP's
`pinSpacing: true` inserts a spacer equal to the pin duration, so a pin running
`top top` → `bottom top` added **exactly one viewport**: document height went
**6300 → 7200px**. Every waypoint in `waypoints.ts` is a *fraction* of total
scroll, so a 14% taller document moves all seven camera positions relative to
their chapters. `pinSpacing: false` avoids the height change but lets following
sections scroll over the pinned one — verified visually, Chapter 07's heading
rendered on top of Chapter 06's controls.

A second, subtler bug surfaced en route: two independent ScrollTriggers sharing
one trigger (one pinning, one scrubbing) measure the pinned layout at different
points in GSAP's refresh cycle and their spacers compound.

**Resolution: no pin.** The held emphasis is a scrubbed timeline on the
section's own passage, which adds zero height. Since `waypoints.ts` is on the
do-not-modify list, this was the correct side to fix.

**Proposal, if a pin is wanted later:** retime `waypoints.ts` so progress
fractions sit at `N/7` instead of `N/6` and add one viewport of budget at
waypoint 05 — i.e. `[0, .143, .286, .429, .571, .714, .857]` with the pin
consuming the final seventh. That is a camera change and was not made here.

### 3.2 Waypoint fractions don't align to section boundaries

With 7 sections the boundaries fall at `N/6` of scroll (0, .167, .333, .500,
.667, .833, 1) while the waypoints sit at 0, .16, .34, .52, .70, .86, 1. At
waypoint 05 the Interactive section's top edge is **144px above the viewport
top**, which clipped its heading under the nav.

Two content-side fixes, neither touching the camera:
- **Per-chapter offset** `translateY(vh × (6 × waypointProgress − N))` — a
  transform, so layout and document height are unaffected. Values: 0, −4vh,
  +4vh, +12vh, +20vh, +16vh, 0.
- **Presence fade** on each chapter's own passage (`top 65%` → `bottom 35%`),
  so exactly one chapter is legible at a time. Before this, Performance and
  Interactive were both fully visible at waypoint 05. Verified: at each
  waypoint one chapter reads opacity 1.0 and the other six 0.

### 3.3 Specifications — the numbers landed on lit bodywork

The five headline numerals initially sat mid-frame over the fairing highlight,
and the engine detail measured **1.72:1** with pure-white (1.0 luminance)
pixels behind it. The frame's bottom sixth is true black at every point in this
chapter's move, so the numbers were anchored there — which also reads as a
machine's own data readout. Engine detail moved to the mid-left band, sampled
at **0.000** luminance.

The row also wrapped 4+1 at some widths; it is now a fixed 5-column grid that
cannot wrap (3 columns on mobile).

### 3.4 Design and Technology — text on the wrong side of the frame

Sampling a 6×4 luminance grid at each waypoint showed the initial placements
were simply wrong:

- **Design** — right-aligned and vertically centred, the block sat across the
  headlight, which clips to 1.0 through the middle band. Measured **1.18:1**.
- **Technology** — right-aligned over the instrument cluster and tank: **11 of
  its rows** failed, worst **2.06:1**. Columns 0–1 hold at ≤0.041 for the full
  height, so the annotation column moved left, where it also reads more
  correctly as labelling running down the machine.

### 3.5 Final — heading was silently clipped

`Engineered without compromise.` rendered as `Engineere / without / comprom`.
The mask-reveal wrapper is `overflow: hidden`, so a single word wider than its
box is **clipped, not wrapped** — at `--fs-display-xl` (8rem) "Engineered" was
wider than its 34rem container. Capped so the longest word fits
(`longestWord × ~0.55em ≤ container`). A scan now checks every reveal wrapper
for horizontal overflow; it reports **0**.

---

## 4. Contrast, measured against the live render

Not against the CSS background — against the actual rendered frame. Method: the
scene is rendered to a `WebGLRenderTarget` with AgX tone mapping, each text
element's bounding box is mapped into that buffer, and the **95th-percentile**
luminance behind it (not the mean — bright specks are what break legibility) is
composited with the real alpha of that chapter's CSS gradient, rasterised from
the computed `background-image`. Contrast is then WCAG relative luminance,
floors 4.5:1 normal / 3:1 large.

**Result: 0 failures, at every viewport tested.**

| Viewport | Elements | Worst chapter minimum | Failures |
|---|---|---|---|
| 1600 × 900 | 64 | 10.31:1 (interactive) | **0** |
| 1280 × 720 | 64 | 8.08:1 (specifications) | **0** |
| 1096 × 626 | 64 | 4.93:1 (interactive) | **0** |
| 375 × 812 (mobile) | 58 | 4.88:1 (technology) | **0** |

### What the measurement caught that inspection would not

Fixing contrast at one viewport **did not** fix it generally. After every
chapter cleared 4.5:1 at 1600×900, re-measuring at 1096×626 showed **9 elements
back down to 1.50:1** — the camera's aspect compensation reframes the machine,
so the dark regions move with the viewport. Position-based placement alone is
not robust.

Hence each chapter also carries a **directional gradient** on the side its type
occupies (explicitly permitted by the brief; not a scrim over the frame, not a
frosted card). One further subtlety: a gradient that reaches full strength at
the frame edge but decays *across the text* leaves the far end of every line
exposed — on Design the text spanned 61–95% of frame width while the ramp had
already fallen to 0.35 alpha at its left edge, over a background clipped to 1.0.
Stops are now matched to each block's actual width.

Two colour rules came out of the measurements:
- **`--ink-on-render`** is the floor for small mono text over the canvas.
  `--ink-2` measured 3.2–4.6:1 over darker bodywork and 1.7:1 over a blown
  highlight. `--ink-2` is retained only for chrome on guaranteed black.
- Chapter eyebrows use `--ink-0` on mobile — as the topmost element in a
  bottom-anchored layout they sit above the gradient's strong band (3.55:1).

---

## 5. Accessibility

| Check | Result |
|---|---|
| `<h1>` count | 1 (`aria-label="M 1000 RR"` — the visual line break otherwise reads as "M 1000RR") |
| Heading order | h1 → 6 × h2, one per chapter, no levels skipped |
| `<section>` elements | 7, each with a real id |
| Focus states | visible on all 16 focusables (2px `--m-blue`, `:focus-visible`); no `outline: none` anywhere |
| Chapter rail | real `<button>`s in tab order; keyboard activation verified jumping to Technology |
| Canvas description | `.scene-root` is `role="img"` + `aria-labelledby` a screen-reader-only description |
| Content without WebGL | every specification is real HTML text; nothing is conveyed only by the render |
| Scroll hijacking | none — no pinning, no snapping; native keyboard scrolling works |
| Touch targets | rail 44×44, swatches 65×59, reset ≥44 — all ≥44px |
| Custom cursor on touch | not mounted (`pointer: fine` gate); native cursor never hidden on coarse pointers |

**Reduced motion** (`prefers-reduced-motion`, verified via the `?reducedMotion=1`
dev override): all 7 chapters render at opacity 1.0, **0** reveal lines left
transformed, **0** stagger children left faded. The presence fade is skipped
entirely — a scroll-linked opacity ramp is still motion. Type animation follows
the same signal the camera already uses.

---

## 6. Paint selection — what it actually does, and why

**The swatches change finish, not colour, and are labelled "Finish".**

`Bike.tsx` hardcodes every material in `manifest.paintMaterials` to an
**achromatic grey** computed only from `look.paint.darkFloor`/`darkCeil` — see
`applyMaterialOverrides`, the `role === 'paint'` branch, which calls
`mat.color.setRGB(v, v, v)` with a single value. No hue can reach the material;
`look.paint.color` and `look.roles.paint.color` are both overwritten
unconditionally for paint. Verified live: all four paint materials read
`#444444` at rest.

`Bike.tsx` is on the do-not-modify list, so true multi-hue selection is not
implementable in this prompt. Rather than ship three swatches that look like
colours and do nothing, the control drives a real, measured difference through
fields `Bike.tsx` already reads:

| Finish | color | clearcoat | clearcoatRoughness |
|---|---|---|---|
| Stealth | `#363636` | 0.85 | 0.14 |
| Gloss (default) | `#444444` | 1.00 | 0.04 |
| Satin | `#555555` | 0.50 | 0.32 |

All three verified live on `vehicle_paint1`.

**Proposed minimal change to unlock true colour** (one line, not made here): in
that branch, multiply the computed value by a tint instead of writing greyscale —
`mat.color.setRGB(v, v, v).multiply(new THREE.Color(look.paint.tint))`, with
`tint` defaulting to white so existing behaviour is unchanged.

**Reset** is wired to the same `resetSignal` the leva "reset orbit" button uses.
Verified: dragging moved the camera 3.58 units and reset returned it to within
**0.05** of home.

### A pointer-events bug worth recording

`main.scroll-track` spans the whole document. With `pointer-events: auto` it
became the hit target for every pointer event and silently swallowed them before
they reached the canvas — `elementFromPoint` returned `main.scroll-track` across
the entire viewport and the Chapter 06 orbit drag was completely dead while
looking correct. The track is `pointer-events: none`; only real content
re-enables it via `.chapter > *`.

---

## 7. Type system

Self-hosted from `public/fonts/`, no runtime CDN request:

- **Display — Space Grotesk** (variable, 300–700, one 22KB file). Preloaded in
  `index.html`, since the intro wordmark is above the fold.
- **Mono — Space Mono** (400 / 700, 16KB each) for data, units and labels.

Neither is Inter or the system stack. Both are `font-display: swap`. Verified
loaded via `document.fonts`.

The editorial contrast the brief asks for is encoded once as tokens rather than
repeated per component: `--tracking-display` (−0.03em) / `--tracking-display-tight`
(−0.045em) against `--tracking-label` (0.18em) / `--tracking-label-wide`
(0.26em). Tabular numerals are on globally.

Motion eases mirror `waypoints.ts` (`power1.inOut`, `power2.inOut`) so type
moves like the camera. No bounce, nothing that spins, no generic fade-in — the
reveals are clip-masked line entrances and staggered groups.

---

## 8. SEO

Title, description, canonical, Open Graph and Twitter card are in `index.html`
with correct semantic structure and no fabricated content or structured data.

**One gap, deliberately left open:** `og:image` points at `/og-image.jpg`, which
**does not exist yet**. The brief asks for a real captured hero frame, and the
honest way to produce it is to capture the rendered canvas at waypoint 0 at
1200×630 and commit the file. It is referenced but unshipped rather than
substituted with a placeholder that would render a broken card. Absolute URLs
use a `vtx-s1000rr.example` placeholder domain pending a real deployment host.

---

## 9. Files

```
src/components/sections/   Chapters.tsx + 7 chapter components (+ CSS)
src/components/layout/     Nav, ChapterRail, ScrollIndicator, Cursor
src/components/common/     MagneticButton
src/motion/                useRevealTimeline
src/state/                 interactionBridge
src/styles/                fonts.css, tokens.css
public/fonts/              3 self-hosted woff2
```

No file under `src/components/sections/`, `layout/`, `common/`, `motion/` or
`state/` imports from `src/components/three/`. The only channels between the
content layer and the scene are scroll progress and the two discrete Chapter 06
actions in `interactionBridge.ts`.

**Leak check** — four full traversals of all seven chapters plus repeated
`ScrollTrigger.refresh()`: ScrollTriggers stable at **15**, tweens plateau at
**44**, ticker functions **2**, canvases **1**. No growth.
