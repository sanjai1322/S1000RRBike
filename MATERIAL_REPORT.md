# Material Realism Report

Visual only. No camera, scroll, waypoint or content changes.

## Claims verified against the GLB first

All three stated root causes checked directly against `s1000rr-desktop.glb`
before any change:

| Claim | Verified |
|---|---|
| No roughness or metalness maps at all | **Confirmed — 0 metallicRoughness textures** across all 45 materials. Also 0 occlusion textures. 7 normal maps do exist and were preserved. |
| ~20 materials bind a `vehicle_genericmud_car-*` texture | **Confirmed — 19 of 45.** |
| Exhaust, engine, discs, forks, chain set to `metalness: 0.0` | **Confirmed.** Before this pass the only materials with `metalness: 1.0` were the four paint materials, which was itself wrong. |

One structural complication the brief did not mention: **materials span multiple
nodes.** `bmw_m1krr_engine` alone is 57,894 triangles covering `bikedisc_r`,
`chassis`, `forks_l` *and* `swingarm`. Classification therefore keys off material
name, cross-checked against the node(s) each appears on and its world-space
extent — not off node name, which would have split one material across four
roles.

## Fix 1 — Grime map repurposed as roughness

The single highest-leverage change. `buildRoughnessMap()` converts each grime
texture to Rec.709 luminance and remaps it into the role's `[roughMin, roughMax]`
band, writing the result to the **green** channel (three samples roughness from
G). A second pass, `buildAOMap()`, writes a compressed luminance to **red** for a
low-strength occlusion term. Both are cached per source texture + range, and
carry over `channel`, `flipY`, `wrap`, `repeat`, `offset`, `rotation` and
`anisotropy` from the source.

**Colour space — verified, not assumed.** Both derived maps are written as
`THREE.NoColorSpace`. Confirmed live in the running scene:

```
withRoughnessMap: 20
roughnessMapColorSpaces: ["NoColorSpace"]
withAO: 20
```

Tagging these `srgb` would apply a transfer curve to what is meant to be a raw
0–1 surface value and skew the whole specular response. The *base colour* maps
that survive keep their sRGB tagging, which is correct — they are colour.

Every surface on the bike now has varied specular response instead of one flat
value per material.

## Fix 2 — Role classification

`src/config/materialRoles.json` holds the assignment for all 45 materials —
hand-editable, with per-material `notes` and a `lowConfidence` list. Anything
missing falls back to `defaultRole` and is printed once at load:

```
[materials] N material(s) not in materialRoles.json, defaulted to "plastic": …
```

Currently that warning does not fire — all 45 are classified.

| Role | Count | Materials (largest first) |
|---|---|---|
| `metalDark` | 6 | `bmw_m1krr_engine` (57.9k tris), `black.003` (42.7k), `gold-texture` (34.7k), `vehicle_generic_smallspecmap [WHEEL]`, `plastic.004`, `bmw_m1krr_gear` |
| `plastic` | 12 | `plastic` (27.0k), `plastic_d8` (12.5k), `bmw_m1krr_cockpit`, `plastic.002`, `decal_logo`, `vehicle_badges`, `vehicle_generic_smallspecmap.027`, `x3_0/.001/_1/_3/_null` |
| `metalRaw` | 6 | `vehicle_generic_smallspecmap.002` (14.5k), `.007`, `.030`, `.026`, `bmw_m1krr_chain`, `black` |
| `carbon` | 5 | `carbonfiber_001` (30.5k), `cockpit` (7.6k), `ptn_weave_014 w`, `carbon fiber red`, `carbon_mesh_shader_spec.001` |
| `metalPolished` | 4 | `bmw_m1krr_exhaust` (10.7k), `braided_alu_c`, `plastic.001`, `bmw_m1krr_brakes` |
| `paint` | 4 | `vehicle_generic_smallspecmap [PRIMARY]`, `vehicle_paint1`, `[SECONDARY]`, `bmw_m1krr_livery [PRIMARY]` |
| `glass` | 4 | `glass_500px`, `headlight glass 25%`, `script_rt_dials_race`, `rgbab60000ff` |
| `rubber` | 2 | `bmw_m1krr_tyres`, `bride_alcantara` |
| `emissive` | 2 | `x3_b03`, `x3_b04.001` |

17 materials are now genuinely metallic. The full preset table (metalness,
roughMin/Max, colour, clearcoat, clearcoatRoughness, envMapIntensity,
aoStrength) is on leva under `roles`, one collapsible folder per role.

Names in this asset are actively misleading, so several assignments contradict
them — all recorded in the JSON `notes`:

- `plastic.001` is authored `metalness: 1.0` and binds the braided-alu texture → `metalPolished`
- `plastic.004` spans X −0.36..0.37 at bar height → it *is* the handlebars → `metalDark`
- `cockpit` binds the `carbon fiber red` texture → `carbon`
- `black.003` is 42.7k tris packed into the triple-clamp volume → `metalDark`

## Fix 3 — Maps dropped

The rule is content-based, not a hand-maintained list: **drop the base colour
map if and only if it is a grime overlay.** Those 19 maps become roughness/AO
instead. Every non-grime base map is kept, because each carries genuine signal.

**19 materials lost their albedo map** — all of the mud-textured set listed
above, including the engine, exhaust, wheels, tyres, chain, seat, carbon panels
and all four paint materials. They now use a flat role colour.

**13 kept theirs**, verified live: `bmw_m1krr_brakes`, `bmw_m1krr_gear`,
`decal_logo`, `rgbab60000ff`, `glass_500px`, `bmw_m1krr_cockpit`, `plastic.001`,
`headlight glass 25%`, `ptn_weave_014 w`, `braided_alu_c`,
`vehicle_generic_smallspecmap.027`, `x3_b03`, `x3_b04.001` — brake disc detail,
decals, dial-cluster graphics, glass dirt, braided hose, weave cutout.

All 7 normal maps are retained regardless of role, so the carbon weave and tyre
tread survive the albedo drop.

## Fix 4 — Structured lightformers vs HDRI

Both implemented behind `look.reflection.mode` (`strips` / `hdri` / `none`), all
parameters on leva.

**`strips` wins, and is the default.**

- **strips** — 3 rows × 5 horizontal strips ringed around the bike between 6°
  and 54° elevation, rows offset in azimuth so they do not stack into columns
  and dimming with height; plus a 9×9 overhead gradient and 2 black occluder
  panels. Produces the long directional streak highlights that read as studio on
  curved metal.
- **hdri** — `<Environment preset="warehouse">` composed with the lightformer
  children. Confirmed working: drei's `EnvironmentPortal` renders the preset as
  the portal background with the lightformers in front, and
  `empty_warehouse_01_1k.hdr` fetched successfully (HTTP 200).

Why strips won:

1. **Crisper, more directional speculars.** The HDRI at low contribution gives
   soft diffuse ambience; it does not produce the streaks.
2. **A real API limitation.** `EnvironmentPortal` passes only
   `background/files/preset/path/extensions` to its inner `EnvironmentCube` — it
   does **not** forward `backgroundIntensity`. So an HDRI inside the portal
   cannot be dimmed independently. The only way to balance it is to scale the
   authored rig down (`hdriRigScale`, default 0.45), which visibly costs the rim
   definition the entire look is built on.
3. **No network dependency.** The preset pulls ~2 MB from a CDN at runtime.
4. **Tunable.** Strip count, height, spacing and intensity are parameters; HDRI
   content is fixed.

The environment capture stayed bounded at `frames: 24` throughout.
`frames={Infinity}` was **not** reintroduced.

## Fix 5 — Value range

**The blown airbox highlight was diagnosed before changing anything, and needed
no dedicated fix.** Sampling the framebuffer for clipped pixels (luma ≥ 250) and
raycasting them back to their source material:

| Material | Clipped rays |
|---|---|
| `vehicle_generic_smallspecmap [PRIMARY]` (paint) | 28 |
| `carbonfiber_001` (carbon) | 15 |
| `bmw_m1krr_exhaust` (metalPolished) | 9 |
| `vehicle_generic_smallspecmap.030 [headlight]` | 9 (intentional — it is a light source) |
| `bmw_m1krr_engine` | 1 |

Total 246 pixels, **0.19% of frame**, spread across five surfaces rather than
concentrated in one. The original single blown highlight sat on `gold-texture`,
which occupies the airbox region — as a uniform-roughness dielectric it had
nothing to break the highlight up. Reclassified to `metalDark` with a roughness
map, it broke into varied specular on its own. So none of the three suggested
remedies (smaller key / higher clearcoatRoughness / higher bloom threshold) was
applied — doing so would have been treating a symptom that no longer exists.

What *was* changed:

- **Fill reduced** 0.11 → 0.06. The strip bank contributes a little ambient of
  its own, so the fill can come down and let the shadow side go genuinely dark.
- **Metal reflectance darkened.** `metalDark` `#6e737a` → `#484c52`, `metalRaw`
  `#8a9099` → `#5c626a`. On a metal, `color` is reflectance tint, not diffuse
  albedo; a mid grey at 2.5 envMapIntensity reads as chrome.
- **envMapIntensity is per-role**, which is the point — metals sit at 2.2–3.1,
  dielectrics at 0.5–1.5. One global value could not serve both.

Measured histogram at waypoint 0 (scene render + AgX; excludes bloom/vignette):

| Metric | Value |
|---|---|
| Mean luma | 26.4 / 255 |
| Near-black (≤6) | **46.6%** |
| Clipped (≥250) | **0.19%** |

Distribution across 16 bins: `51.0, 8.6, 16.3, 12.7, 7.1, 2.4, 0.5, 0.3, 0.3,
0.2, 0.2, 0.1, 0.1, 0.1, 0, 0.2`. True blacks present, a populated shadow-to-mid
body, and a thin controlled highlight tail — the intended shape.

## Fix 6 — TECHNOLOGY framing

Resolved by the role classification, as expected. The cockpit surroundings were
light because the fairing interior and tank used white-albedo non-paint
materials that only the paint pass had been darkening. Those materials
(`plastic`, `plastic_d8`, `black.003`, `vehicle_generic_smallspecmap.002`) now
take `plastic`/`metalDark` role colours. Verified at waypoint 03: surroundings
are dark and the TFT cluster reads as the clear focal point, with the ignition
barrel's green accent visible.

## Frame times

Measured during scrub (waypoints 0→6, ~1.25 s per leg), same session, same
machine.

| | Before | After |
|---|---|---|
| Average | 107.5 fps / 9.30 ms | **103.6 fps / 9.65 ms** |
| Median | — | 9.50 ms |
| p95 | 11.1 ms | 11.8 ms |
| Worst | — | 15.2 ms |
| Frames > 33 ms | 0 | **0** |
| Draw calls | 84 | **84** |

Cost: **0.35 ms/frame**. Draw calls are unchanged because the 17 additional
lightformer quads live in the environment portal scene, not the main scene, and
the capture is bounded — they are rendered 24 times at load, never per frame.
The roughness/AO map generation is a one-off canvas pass per source texture,
cached.

(An earlier session measured this scene at 77 fps under different machine load;
the 107.5 figure above is the correct same-session baseline for this comparison.)

## Materials I could not classify confidently

Four, flagged in `materialRoles.json` under `lowConfidence`:

- **`black.003`** (42.7k tris) — the largest single uncertainty. Untextured, and
  packed into the cockpit/triple-clamp volume (Y 0.82–0.99, Z −0.56..−0.38). That
  volume genuinely contains a mix of anodised clamp, bracket and switchgear
  plastic. Classified `metalDark` because the bulk reads as clamp, but a case
  exists for `plastic`. One line in the JSON to change.
- **`gold-texture`** (34.7k tris) — occupies the tank/airbox region and has a
  normal map. On an M1000RR this could be gold-anodised structure or tank
  surface. Classified `metalDark`; if it is bodywork it should be `paint`.
- **`plastic_d8`** (12.5k tris) — a narrow spine running nearly the full length
  and height of the bike (Z −0.85..0.84). Probably inner structure or a loom.
  Left as `plastic`.
- **`vehicle_generic_smallspecmap.002`** (14.5k tris) — cockpit-cluster brackets.
  `metalRaw` is plausible but it may be partly plastic trim.

## Where the asset limits realism

Stated plainly rather than compensated for with post:

- **There is no real surface detail anywhere.** The grime map is the only
  spatial variation the asset provides, and it is generic dirt, not authored
  wear, panel lines or brushed-metal anisotropy. Roughness variation derived
  from it is plausible but not *correct* — it does not follow the geometry. The
  exhaust in particular would want anisotropic brushed roughness aligned to its
  axis, which no amount of remapping this texture can produce.
- **The derived AO is not an occlusion bake.** It is compressed grime luminance
  and does not know about geometric cavities, so it is held at low strength
  (0.25–0.45 by role). Real contact darkening in the fairing recesses is absent.
- **Tyre sidewall lettering and disc drilling are geometry-only**, with no
  albedo detail to support them at close range.
- Fixing these properly means authoring real PBR maps for the asset, which is
  out of scope for a runtime material pass.
