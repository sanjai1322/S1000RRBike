# Look Report — Hero Frame

One static, fixed, art-directed frame. No scroll, no sections, no timelines.
Everything tunable lives in [`src/config/look.ts`](src/config/look.ts); leva binds
to it, and the values in that file are the tuned defaults.

## Revision 2 — four corrections

1. **Paint is now a dielectric with clearcoat**, not a metal: `metalness 0.05`,
   `roughness 0.30`, `clearcoat 1.0`, `clearcoatRoughness 0.04`. All four on leva
   sliders. The gloss now comes from the coat, and the bodywork reads as deep
   black paint rather than brushed aluminium.
2. **Paint albedo is compressed into a dark band.** `neutraliseMap()` takes an
   optional `band` and remaps luminance as `albedo = lerp(darkFloor, darkCeil, luma)`
   in **linear** space (defaults 0.015 / 0.10, both on sliders). Verified by
   sampling the rebuilt maps: paint linear albedo now spans **0.0152 → 0.0931,
   avg 0.0401** — inside the target band. Applied to `paintMaterials` only;
   tyres, chain and engine keep the previous full-range treatment (measured
   0 → 0.15) so they retain their tonal range.
3. **Reframed for typography.** The machine sits in the right two-thirds with
   the left third clear and reserved for the Chapter 01 "S1000 RR" lockup, and
   the front tyre has clearance off the bottom edge. The hero camera is now a
   named export, `HERO_WAYPOINT` (also in `CAMERA_WAYPOINTS.hero`), for the
   scroll system to consume as waypoint 01.
4. **The headlight is authored.** The asset carries no emissive factor and no
   emissive map on the headlight, so one is created. Details below.

## Measured performance

Chrome, 1600×900, `dpr` clamped to `[1, 2]` (effective dpr 1 on this display).
Numbers are the steady state from the in-scene `PerfReporter`, averaged over
2-second windows after the bounded env/shadow captures settle.

| Metric | Value |
|---|---|
| Frame rate | **65–68 fps** (target: stable 60) |
| Frame time | **14.7–15.3 ms** avg, worst 19–20 ms |
| Draw calls | **84** |
| Triangles | **313,216** |
| Shader programs | 26 |
| Geometries / textures | 86 / 84 |

Unchanged by revision 2 — the paint and albedo changes are per-pixel shader and
one-off texture work, and the headlight adds a single cloned material.

84 draw calls vs. the asset's 65 primitives: the extra ~19 are the ground plane,
the contact-shadow plane, the environment's six lightformer quads, and the
post-processing passes.

### The performance bug worth recording

The first working version ran at **11.4 fps / 87 ms**. Two `frames={Infinity}`
captures were the cause, and both had been introduced deliberately to fix
correctness bugs (below):

- `<Environment frames={Infinity}>` re-ran a full six-face **PMREM convolution**
  at 512² every frame.
- `<ContactShadows frames={Infinity}>` re-rendered the whole scene to a depth
  target plus four blur passes at 1024² every frame.

Both are static in this scene, so both are now bounded (`frames: 24`). The
Environment is additionally keyed on a signature of every light value, so tuning
a light in leva re-runs the 24-frame capture and then stops. That recovered
**11.4 → 65 fps** with no visual change.

Also worth noting: the perf reporter initially reported "1 draw call, 1 triangle"
because `EffectComposer` resets `gl.info` mid-frame. It now sets
`gl.info.autoReset = false` and reads/clears the counters itself.

## Tone mapping: AgX, applied in the composer

**Chosen: AgX**, via postprocessing's `ToneMappingEffect` (`ToneMappingMode.AGX`),
as the last stage of the composer chain rather than on the renderer.

Why AgX over ACES here: this frame is almost entirely deep shadow with two very
hot, narrow rim strips (lightformer intensities 33 and 20). ACES pushes bright
highlights toward a warm/orange cast and clips the rim line into a flat white
blob; AgX's longer shoulder keeps the fairing's specular edge reading as a
gradient with detail in it, and its more aggressive toe keeps the background
genuinely black instead of lifting it to charcoal. Both are selectable in leva
(`post.toneMapping`: `agx` / `aces` / `neutral`) for direct comparison.

Why in the composer rather than the renderer: the renderer sits at
`NoToneMapping` while post is on, so bloom operates on true HDR values. That is
what makes a `luminanceThreshold` of 0.9 mean "brighter than white" and catch
only the emissives and the hottest rim highlights. If the renderer tone-mapped
first, bloom would sample already-compressed LDR values and 0.9 would pick up
half the machine.

**Consequence, and how exposure is handled.** `gl.toneMappingExposure` only
applies inside the renderer's own tone-mapping step, so with `NoToneMapping` it
is a no-op — an exposure slider wired to it would silently do nothing. Every
photon in this rig originates from either the environment map or an emissive
material, so `post.exposure` instead multiplies both (`Lighting.tsx` scales
`environmentIntensity`, `Bike.tsx` scales `emissiveIntensity`). For this rig that
is exactly equivalent to an exposure stop.

Colour space: textures load as `srgb`, renderer output is `SRGBColorSpace`, and
the neutralised base-colour maps (below) copy `colorSpace` from their source, so
nothing is double-gamma'd. Verified by sampling the framebuffer: sky reads exactly
`(0,0,0)`.

## Shadows

**Real shadow maps are off** (`shadows={false}`). The rig is entirely
environment-based — there is not a single `THREE.Light` in the scene, so there is
nothing to cast a shadow map from. Adding a directional light purely to cast
shadows would fight the authored environment and change the shaping. Ground
contact is handled by `<ContactShadows>`, which is what the frame actually needs.
Verified landing at the tyres, not floating: the asset's ground offset is baked in
(`manifest.groundOffsetApplied: 0.444`), so the contact patch is at exactly Y=0
and the shadow plane sits at Y=0.004 to avoid z-fighting.

## Materials that did not behave as expected

This is the substantive part of the report. Five of the manifest's material
groups needed handling beyond what the brief anticipated.

### 1. The base-colour textures are a green dirt overlay (the big one)

The brief predicted the hero bodywork would be invisible because
`paintMaterials` are `metalness: 1.0, roughness: 1.0`. That was true and the
override fixed it — but it was not what dominated the frame. The first render
came back **uniformly olive-green**.

Cause, found by sampling every loaded texture's average colour: ~20 materials —
including all four paint materials, the tyres, chain, engine and wheels — bind a
texture named `vehicle_genericmud_car-*` into the `baseColorTexture` slot,
averaging **rgb(75, 92, 37)**. It is a game-engine mud/grime overlay, sampled on
UV1 (consistent with Prompt 01's finding that every `baseColorTexture` in this
asset samples `texCoord: 1`). In the original game shader it would have been a
secondary dirt layer; the glTF export promoted it to primary albedo.

Multiplying it by a charcoal base colour still leaves everything green, and
dropping the maps entirely leaves flat white albedo (most of these materials have
`color: #ffffff`). So the maps are **rebuilt as Rec. 709 luminance** at load
(`neutraliseMap()` in `Bike.tsx`, cached per texture, `channel`/`flipY`/`wrap`/
`colorSpace` all carried over). That keeps the surface detail and discards the
colour cast. Materials in `manifest.emissiveMaterials` are skipped so the display
accents stay saturated. Tunable via `textures.desaturate` / `textures.brightness`.

### 2. `emissiveMaterials` misses the brakelight and the dials

The manifest lists only `x3_b03` (dial cluster interior) and `x3_b04.001` (tacho)
— it was populated from "has an emissive *map*". The brief expected it to also
cover the headlight and brakelight.

Inspecting the actual GLB, five more materials carry a non-zero `emissiveFactor`
with no map, including **`rgbab60000ff` — the brakelight, emissive `(0.47, 0, 0)`
— which the manifest files under `glassMaterials`, not `emissiveMaterials`**.
Applying the glass treatment alone would have flattened the brakelight's glow.

Handled by classifying every material's *authored* emissive at load into three
populations, without hardcoding any name:
- in `manifest.emissiveMaterials` → the authored accents (`emissive.intensity`)
- **tinted** stray emissive → genuine accents the manifest missed, e.g. the red
  brakelight and a green `carbon_mesh_shader_spec.001` (`strayEmissive.tintedIntensity`)
- **pure-white** stray emissive with no map → see below

There was **no emissive on the headlight at all** in the prepared asset — neither
a factor nor a map. It is now authored (see below).

### 2b. The headlight lens, authored

Resolved through `manifest.cameraTargets.headlight` → node `headlight_l`, never
by hardcoded material name. That node carries three meshes:

| Mesh | Material | Tris | Role |
|---|---|---|---|
| `headlight_l_very_high` | `carbonfiber_001` | 723 | housing |
| `headlight_l_very_high_1` | `vehicle_generic_smallspecmap [PRIMARY]` | 169 | painted shell |
| `headlight_l_very_high_2` | `vehicle_generic_smallspecmap.030` | 274 | **lens** |

The lens is selected by rule, not by name: of the materials on the headlight
node, take the one that is not in `paintMaterials` and is emissive-capable in
its authored state. That lands on `vehicle_generic_smallspecmap.030` — which is
one of the pure-white "export artifact" emissives from §3, so it is very likely
the original headlight LED element that the asset pipeline's `prune` step
mangled.

**It is cloned per mesh.** The same material is also used on
`handlebars_very_high_15` (~1,900 tris); driving the shared instance would have
lit a chunk of the handlebars along with the headlight. Verified after the
change: the headlight lens sits at `emissiveIntensity 1.84` (1.6 × exposure)
while the handlebar mesh sharing the source material stays at `0.092`.

Default intensity is 1.6 — restrained deliberately, because at hero framing the
lens faces the camera and anything higher clips to a flat white disc under
bloom. On a leva slider (`emissive.headlightIntensity`) for Chapter 03, where it
becomes the focal point.

### 3. Three materials have pure-white emissive that blows out

`vehicle_generic_smallspecmap.026 / .027 / .030` carry `emissiveFactor (1,1,1)`
with no emissive map, across ~2,700 triangles on the handlebars, headlight
housing and ignition. These are export artifacts — Prompt 01's `prune` step folded
a solid-white emissive texture into the factor. Left alone they render as flat
white patches. Defaulted to `strayEmissive.whiteIntensity: 0.08` (effectively
off) with a leva slider to restore them.

### 4. `glassMaterials` contains two things that are not glass

`script_rt_dials_race` (the instrument display) and `rgbab60000ff` (the
brakelight) are in the manifest's glass list. The glass override runs first and
the emissive classification runs after it on the same traverse, so the brakelight
keeps both its transmissive surface and its glow.

Glass uses `opacity` + `depthWrite: false` rather than `transmission`. The
materials are `MeshStandardMaterial` with no `KHR_materials_transmission`, so
transmission would mean swapping material classes and paying for an extra scene
render pass — not worth it for a windscreen this small in frame.

### 5. `MeshReflectorMaterial` renders a constant grey

drei 10.7.8 + three 0.185: the reflector plane rendered as a flat mid-grey slab
with a hard horizon **regardless of `color`, `mirror`, `mixStrength`, `blur`,
`depthScale`, `metalness` or `envMapIntensity`** — including with every one of
them zeroed and `color: #000000`. Setting `color: #ff0000` tinted it salmon,
confirming a constant additive term the documented inputs do not control. Two
further findings while isolating it: `mirror: 0` disables the reflection
entirely (so a "tuned down" reflector shows nothing at all), and R3F re-renders
revert any live property poke, which invalidates naive console debugging.

`look.ground.mode` now selects between `'reflector'` (kept, for when this is
worth revisiting) and `'glossy'` — **the default**. Glossy is a plain near-black
*dielectric*: no reflection render pass, the sheen is the authored environment
reflecting off the floor. Cheaper and fully controllable.

Note `metalness: 0.9` on the floor was my own error and produced the same grey
slab for a legitimate reason — a metal reflects ~100% of the environment, so the
floor mirrored the entire rig. A dielectric reflects ~4% head-on and only climbs
at grazing angles, which is the wet-tarmac falloff wanted.

### 6. Two `frames={1}` race conditions

- `<Environment frames={1}>` intermittently captured an **all-black cubemap**,
  which presents as "the rig produces no light" rather than "the capture ran too
  early".
- `<ContactShadows frames={1}>` baked an **empty shadow map**.

Both raced the Suspense boundary. Now bounded at 24 frames.

### 7. `ContactShadows` needs `clearAlpha: 0`

`ContactShadows` renders into its own target and relies on the clear leaving
un-shadowed areas transparent. With `alpha: false` on the canvas, three defaults
`clearAlpha` to **1**, so the target came back fully opaque and the shadow plane
rendered as a flat quad across the frame. Fixed with
`gl.setClearColor(0x000000, 0)`; the canvas stays opaque because
`scene.background` paints it.

## The horizon line

A large lit floor meeting a black sky always draws a hard edge, no matter how
dark the floor is — the brief forbids exactly this. Measured: with the floor
hidden those pixels are `(0,0,0)`; with it visible at `envMapIntensity: 0.06`
they were `(89,97,109)`. That is grazing-angle specular IBL, and it is physically
correct: even a black dielectric approaches 100% reflectance at grazing incidence,
which is most of the visible floor.

Two fixes, both in config: `ground.envMapIntensity` down to `0.018`, and **black
linear fog** (`fog.near: 2.2`, `fog.far: 6`) fading the floor into the background
colour with distance. The plane is also 400 units so its far edge converges into
the horizon rather than showing as a boundary.

## What is still fighting me

Reporting these rather than piling on post to hide them:

- **The rim light reads as a hot spot on the tail, not a continuous edge line
  down the fairing.** The brief is right that these are the most important lights
  in the scene, and they are the weakest part of this frame. The fairing's large
  convex surface faces camera-left while both rims sit behind at ±138°, so the
  edge catches the tail and seat unit cleanly but breaks up across the flank. A
  third, lower, longer strip closer to the camera axis would likely fix it.
- **The dial and brakelight accents still do not appear in this framing.** The
  dial cluster and tacho face up and away from a front three-quarter camera, and
  the brakelight is at the rear. The headlight now provides the one authored
  light source visible in this composition; the others will pay off at cockpit
  and rear waypoints.
- **A faint pool of floor light persists at frame left.** It is the key light at
  grazing incidence. It now sits under the reserved typography area rather than
  under the machine, which suits it better, but it is not the pure black the
  brief asks for at frame edges.
- **The paint is close to the floor in value.** With albedo compressed to
  ~0.04 linear and the floor near black, the lower bodywork and the ground read
  at similar brightness in places, and the bike's lower silhouette relies on the
  contact shadow to separate. Raising `paint.darkCeil` slightly, or the third rim
  light, would fix it — the rim light is explicitly deferred.

## Files

| File | Role |
|---|---|
| [`src/config/look.ts`](src/config/look.ts) | Every tunable value; leva binds to it |
| [`src/hooks/useManifest.ts`](src/hooks/useManifest.ts) | Suspense-based typed manifest loader |
| [`src/components/three/Scene.tsx`](src/components/three/Scene.tsx) | The single persistent `<Canvas>`, leva bindings, camera, perf, loading |
| [`src/components/three/Lighting.tsx`](src/components/three/Lighting.tsx) | Authored `<Environment>` + lightformers |
| [`src/components/three/Ground.tsx`](src/components/three/Ground.tsx) | Floor + contact shadows |
| [`src/components/three/Effects.tsx`](src/components/three/Effects.tsx) | Bloom → tone map → vignette → grain |
| [`src/components/three/Bike.tsx`](src/components/three/Bike.tsx) | Model + manifest-driven material overrides |

Nothing that exists in `manifest.json` is hardcoded in scene code: node names,
material groups, bounds centre and `frontAxis` are all read at runtime. The rig
is positioned by (azimuth, elevation, distance) relative to the bike's **front
direction from the manifest**, so flipping `frontAxis` moves the camera and every
light with it.

No drei environment preset is used as a light source.
