/**
 * look.ts — every tunable value for the hero frame, in one place.
 *
 * Nothing visual should be a magic number buried in JSX. Leva binds to this
 * object; when the look is dialled in, the leva values get written back here
 * as the new defaults.
 *
 * Geometry note: all rig placement is *relative*, never absolute. Lights and
 * camera are positioned by (azimuth, elevation, distance) around the bike's
 * bounds centre, with azimuth measured from the bike's FRONT direction — which
 * comes from manifest.frontAxis at runtime. If the manifest's frontAxis or
 * bounds change, the whole rig follows without edits here.
 */

export type ToneMappingChoice = 'agx' | 'aces' | 'neutral'

/** Physical roles. Assignment lives in src/config/materialRoles.json. */
export type MaterialRole =
  | 'paint'
  | 'carbon'
  | 'rubber'
  | 'metalPolished'
  | 'metalDark'
  | 'metalRaw'
  | 'plastic'
  | 'glass'
  | 'emissive'

/**
 * A physical surface preset.
 *
 * `roughMin`/`roughMax` are the range the repurposed grime map is remapped
 * into. The source asset ships **zero** metallicRoughness textures (verified
 * against the GLB), so without this every surface has one uniform roughness
 * across its whole area — which is exactly what makes a render read as
 * injection-moulded plastic.
 */
export interface RolePreset {
  metalness: number
  roughMin: number
  roughMax: number
  /** Base colour when the role's albedo map is dropped. Linear-ish sRGB hex. */
  color: string
  clearcoat: number
  clearcoatRoughness: number
  /**
   * Environment contribution. Metals need far more than dielectrics — a single
   * global value cannot serve both, which is why this is per-role.
   */
  envMapIntensity: number
  /** Strength of the AO term derived from the same grime map. 0 disables. */
  aoStrength: number
}

/** Placement of a light or camera relative to the bike, in bike-local terms. */
export interface OrbitPlacement {
  /** Degrees around Y from the bike's front. 0 = dead ahead, +ve swings toward +X. */
  azimuthDeg: number
  /** Degrees above the horizon. */
  elevationDeg: number
  /** Metres from the bounds centre. */
  distance: number
}

/**
 * A named camera position. The scroll system consumes these as waypoints, so
 * they are defined once here and referenced by name rather than inlined.
 */
export interface CameraWaypoint extends OrbitPlacement {
  /** Vertical FOV in degrees. ~30 ≈ a 45mm-equivalent lens. */
  fov: number
  /** Offset from bounds centre for the look-at point, in metres. */
  target: [number, number, number]
}

/**
 * Waypoint 01 — the hero frame.
 *
 * Composed for typography: the machine sits in the right two-thirds and the
 * left third is left clear for the large "S1000 RR" lockup in Chapter 01. That
 * space is reserved, not empty.
 */
export const HERO_WAYPOINT: CameraWaypoint = {
  // Front three-quarter: swung 38° off dead-ahead, just above tank height.
  azimuthDeg: 38,
  elevationDeg: 8,
  distance: 3.0,
  fov: 31,
  // Aim left of the machine so it pushes right in frame, and slightly low so
  // the front tyre keeps clearance off the bottom edge.
  target: [0.46, -0.02, -0.2],
}

export const CAMERA_WAYPOINTS = {
  hero: HERO_WAYPOINT,
} satisfies Record<string, CameraWaypoint>

export interface LookConfig {
  camera: CameraWaypoint & {
    near: number
    far: number
  }

  env: {
    /** Overall environment contribution. This is a dark scene — keep it low. */
    intensity: number
    /** Cubemap resolution for the authored environment. */
    resolution: number
    /**
     * How many frames to keep re-capturing the environment cubemap.
     * Infinity costs a full 6-face PMREM convolution every frame (~80ms here);
     * a small bounded count settles the capture and then stops. The component
     * is keyed on the light config, so changing any light re-runs the count.
     */
    frames: number
  }

  /**
   * Black distance fog. This is what removes the horizon line: a large lit
   * floor meeting a black sky always draws a hard edge across the frame, no
   * matter how dark the floor is. Fading the floor into the background colour
   * with distance is the only clean fix, and it costs nothing.
   */
  fog: {
    enabled: boolean
    color: string
    near: number
    far: number
  }

  /** Large soft rect, high and camera-left. Does the shaping. */
  key: OrbitPlacement & {
    /** Azimuth is relative to the CAMERA's azimuth, not the bike's front. */
    relativeToCamera: boolean
    scale: [number, number]
    intensity: number
    color: string
  }

  /**
   * The two rim/edge strips. The most important lights in the frame — they
   * draw the hot line along the fairing and separate the machine from black.
   * Placed at ±offsetDeg from the camera azimuth, behind the bike.
   */
  rim: {
    offsetDeg: number
    elevationDeg: number
    distance: number
    scale: [number, number]
    /** Camera-left strip. */
    intensityA: number
    colorA: string
    /** Camera-right strip. */
    intensityB: number
    colorB: string
  }

  /** Very dim, large, opposite the key. Keeps the shadow side readable. */
  fill: OrbitPlacement & {
    scale: [number, number]
    intensity: number
    color: string
  }

  /** Subtle upward bounce off the floor, motivated by the reflective ground. */
  bounce: {
    height: number
    scale: [number, number]
    intensity: number
    color: string
  }

  ground: {
    /**
     * 'reflector' = drei MeshReflectorMaterial (true mirrored render pass).
     * 'glossy'    = plain dark dielectric that reflects only the authored
     *               environment. Cheaper, and immune to the reflector's
     *               constant-grey issue documented in LOOK_REPORT.md.
     */
    mode: 'reflector' | 'glossy'
    size: number
    /** Reflection render resolution. First thing to drop if fps suffers. */
    resolution: number
    blur: [number, number]
    mixBlur: number
    mixStrength: number
    /**
     * Blend between the base material and the reflection. At 0 the reflection
     * is fully disabled — MeshReflectorMaterial shows nothing at all, no
     * matter what mixStrength/blur are set to.
     */
    mirror: number
    roughness: number
    metalness: number
    color: string
    depthScale: number
    minDepthThreshold: number
    maxDepthThreshold: number
    reflectorOffset: number
    /** How fast the reflection fades with distance. Higher = murkier. */
    distortion: number
    /**
     * Kept very low on purpose. The floor picking up the environment is what
     * produces a lit grey slab with a hard horizon line across the frame; at
     * near-zero the plane reads as black and only the reflection shows.
     */
    envMapIntensity: number
  }

  contactShadow: {
    opacity: number
    blur: number
    far: number
    scale: number
    resolution: number
    color: string
    /** Lift above Y=0 to avoid z-fighting with the ground plane. */
    y: number
    /**
     * Bounded for the same reason as env.frames — the shadow pass renders the
     * whole scene plus four blur passes. The bike never moves, so it only
     * needs to settle once.
     */
    frames: number
  }

  /**
   * Applied to manifest.paintMaterials.
   *
   * Car paint is a DIELECTRIC with a clearcoat, not a metal — the gloss comes
   * from the coat, not from metalness. Driving metalness up turns the bodywork
   * into brushed aluminium, which is the opposite of deep black paint.
   */
  paint: {
    color: string
    metalness: number
    roughness: number
    clearcoat: number
    clearcoatRoughness: number
    envMapIntensity: number
    /**
     * Paint albedo is compressed into a narrow dark band rather than the full
     * 0–1 luminance range: albedo = lerp(darkFloor, darkCeil, luminance), in
     * LINEAR space. Real black car paint sits around 0.02–0.05 linear. This
     * keeps the panel variation and surface detail from the source map while
     * the bodywork stays genuinely black instead of mid-grey.
     */
    darkFloor: number
    darkCeil: number
  }

  /** Applied to manifest.glassMaterials. */
  glass: {
    color: string
    roughness: number
    metalness: number
    opacity: number
    envMapIntensity: number
  }

  /** Applied to manifest.emissiveMaterials — the authored light accents. */
  emissive: {
    intensity: number
    /** Multiplies the material's authored emissive colour. */
    tint: string
  }

  /**
   * Authored headlight emissive.
   *
   * The asset ships with no emissive factor and no emissive map on the
   * headlight, so there is nothing to drive — Chapter 03 makes it the focal
   * point, so it is authored here instead. The lens material is resolved from
   * manifest.cameraTargets.headlight, never by hardcoded name, and is cloned
   * per-node: the same material is shared with parts of the handlebars, and
   * driving the shared instance would light those too.
   */
  headlight: {
    intensity: number
    color: string
  }

  /**
   * Materials carrying an emissive signal that the manifest does NOT list.
   * See LOOK_REPORT.md — manifest.emissiveMaterials was built from "has an
   * emissive *map*", so it misses materials with a non-zero emissiveFactor and
   * no map. Two distinct populations show up, so they get separate controls:
   */
  strayEmissive: {
    /** Coloured stray emissive (e.g. the red brakelight). Genuine accents. */
    tintedIntensity: number
    /**
     * Pure-white stray emissive with no map. These read as export artifacts
     * (a solid-white emissive texture folded into the factor by the asset
     * pipeline's prune step) and blow out to flat white if left alone.
     */
    whiteIntensity: number
  }

  /** Baseline applied to every material in the scene. */
  materials: {
    envMapIntensity: number
  }

  /** Per-role surface presets. Assignment is in materialRoles.json. */
  roles: Record<MaterialRole, RolePreset>

  /**
   * Reflection complexity, layered on top of the authored key/rim/fill rig.
   *
   * Six quads give a metal surface two soft blobs to mirror, which is why
   * metals looked flat. Metals get their richness from reflecting a complex
   * studio, so structure is added here. The primary rig still does all the
   * shaping — this only adds something to see in the reflections.
   */
  reflection: {
    mode: 'strips' | 'hdri' | 'none'
    /** Horizontal strip banks: rows × strips, ringed around the bike. */
    stripRows: number
    stripsPerRow: number
    stripIntensity: number
    /** Long dimension of each strip; thin dimension is `stripThickness`. */
    stripLength: number
    stripThickness: number
    stripDistance: number
    /** Elevation of the lowest and highest row, degrees. */
    stripElevationMin: number
    stripElevationMax: number
    stripColor: string
    /** Large soft gradient directly overhead. */
    overheadIntensity: number
    overheadScale: number
    overheadHeight: number
    overheadColor: string
    /** Dark panels that break up the reflection so it is not uniformly lit. */
    occluderCount: number
    occluderScale: number
    occluderDistance: number
    /** HDRI mode: drei preset name, and how far to dim the authored rig. */
    hdriPreset: string
    hdriRigScale: number
  }

  /**
   * Base-colour map treatment.
   *
   * The source asset binds a game-engine dirt/grime overlay
   * (`vehicle_genericmud_car-*`, average rgb(75,92,37)) into the
   * baseColorTexture slot on ~20 materials, sampled on UV1. Left alone it
   * washes the entire machine olive-green, which fights the art direction
   * outright — see LOOK_REPORT.md.
   *
   * Desaturating the maps keeps their surface detail (wear, tread, weave)
   * while removing the colour cast. Materials in manifest.emissiveMaterials
   * are skipped, so the dial/display accents stay saturated — they are meant
   * to be the only coloured things in the frame.
   */
  textures: {
    /** Derive a low-strength AO term from the same grime source. */
    aoEnabled: boolean
  }

  post: {
    enabled: boolean
    toneMapping: ToneMappingChoice
    /**
     * Scene-radiance exposure.
     *
     * The renderer sits at NoToneMapping while post is on (tone mapping is the
     * composer's job), and `gl.toneMappingExposure` only applies inside the
     * renderer's own tone-mapping step — so it would be a no-op here. Instead
     * this multiplies the two things every photon in this rig originates from:
     * the environment intensity and the emissive materials. For a scene lit
     * entirely by an authored environment plus emissives, scaling both is
     * exactly equivalent to an exposure stop.
     */
    exposure: number
    bloom: {
      enabled: boolean
      intensity: number
      /** High threshold — only emissives and the hottest rim highlights bloom. */
      luminanceThreshold: number
      luminanceSmoothing: number
      mipmapBlur: boolean
      radius: number
    }
    vignette: {
      enabled: boolean
      offset: number
      darkness: number
    }
    noise: {
      enabled: boolean
      opacity: number
    }
  }

  debug: {
    orbitControls: boolean
    showPerf: boolean
    /** Renders the lightformers visible in-frame, to see where the rig sits. */
    showLightformers: boolean
  }
}

export const LOOK: LookConfig = {
  camera: {
    ...HERO_WAYPOINT,
    near: 0.1,
    far: 60,
  },

  env: {
    // The dome behind the lightformers is near-black, so this mostly scales
    // the lightformers themselves. 512 keeps the narrow rim strips from being
    // smeared away by cubemap resolution.
    intensity: 3,
    resolution: 512,
    frames: 24,
  },

  fog: {
    enabled: true,
    color: '#000000',
    near: 2.2,
    far: 6,
  },

  // Shaping only. A large quad at high intensity floods the whole frame and
  // the machine goes flat white — in a dark scene the key is the *smallest*
  // contributor that still reads.
  key: {
    relativeToCamera: true,
    azimuthDeg: -54,
    elevationDeg: 44,
    distance: 5.4,
    scale: [3.4, 2.4],
    intensity: 1.35,
    color: '#cfd8e6',
  },

  // The two edge strips do the real work: narrow, very hot, behind the
  // subject, drawing a hard specular line down the fairing and tank.
  rim: {
    offsetDeg: 138,
    elevationDeg: 16,
    distance: 3.9,
    scale: [0.45, 4.2],
    intensityA: 33,
    colorA: '#e4edfb',
    intensityB: 20,
    colorB: '#aebdd4',
  },

  fill: {
    azimuthDeg: 128,
    elevationDeg: 20,
    distance: 5.4,
    scale: [6, 4],
    // Deliberately very low. The reflection strip bank now contributes a small
    // amount of ambient of its own, so the fill can come down further and let
    // the shadow side genuinely go dark.
    intensity: 0.06,
    color: '#4a5364',
  },

  bounce: {
    height: 0.06,
    scale: [5.5, 2.4],
    intensity: 0.22,
    color: '#6b7382',
  },

  ground: {
    mode: 'glossy',
    // Large enough that the plane's far edge converges into the horizon line
    // and is never visible as a hard boundary across the frame.
    size: 400,
    resolution: 512,
    blur: [800, 340],
    mixBlur: 12,
    mixStrength: 0.9,
    mirror: 0.5,
    // MeshReflectorMaterial passes `color` through far more directly than a
    // lit standard material would — a #05060a floor still rendered as mid
    // grey with a hard horizon across the frame. True black is what makes the
    // plane disappear into the background; the reflection alone carries it.
    // Glossy-mode values: a near-black DIELECTRIC. metalness 0.9 was the
    // mistake that produced the grey slab — a metal reflects the environment
    // at ~100% and the floor mirrored the whole rig. A dielectric reflects
    // ~4% head-on and only climbs at grazing angles, which is exactly the
    // wet-tarmac falloff wanted here.
    roughness: 0.42,
    metalness: 0,
    color: '#000000',
    depthScale: 1.15,
    minDepthThreshold: 0.35,
    maxDepthThreshold: 1.6,
    reflectorOffset: 0.002,
    distortion: 0.06,
    // Low enough that the floor reads as black and only the rim strips glint
    // off it. At 0.5 the whole plane lifts to mid-grey with a hard horizon.
    // Even a black dielectric reflects ~100% at grazing incidence, which is
    // most of the visible floor — at 0.06 the plane still read as a grey band.
    // Measured: floor hidden = (0,0,0), floor at 0.06 = (89,97,109).
    envMapIntensity: 0.018,
  },

  contactShadow: {
    opacity: 0.85,
    blur: 2.1,
    far: 1.1,
    scale: 5.5,
    resolution: 1024,
    color: '#000000',
    y: 0.004,
    frames: 24,
  },

  paint: {
    color: '#ffffff',
    metalness: 0.05,
    roughness: 0.3,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.55,
    darkFloor: 0.015,
    darkCeil: 0.1,
  },

  glass: {
    color: '#0d1014',
    roughness: 0.06,
    metalness: 0.1,
    opacity: 0.34,
    envMapIntensity: 2.6,
  },

  emissive: {
    intensity: 3.5,
    tint: '#d9ebff',
  },

  headlight: {
    // Deliberately restrained: at hero framing the lens faces the camera, and
    // anything higher clips to a flat white disc under bloom.
    intensity: 1.6,
    color: '#eaf2ff',
  },

  strayEmissive: {
    tintedIntensity: 2.6,
    whiteIntensity: 0.08,
  },

  materials: {
    // Fallback only — roles override this per material. Kept for anything the
    // role pipeline does not touch.
    envMapIntensity: 0.55,
  },

  roles: {
    paint: {
      metalness: 0.05,
      roughMin: 0.2,
      roughMax: 0.35,
      color: '#0a0b0d',
      clearcoat: 1,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.5,
      aoStrength: 0.25,
    },
    carbon: {
      metalness: 0.1,
      roughMin: 0.3,
      roughMax: 0.45,
      color: '#0c0d10',
      clearcoat: 0.6,
      clearcoatRoughness: 0.1,
      envMapIntensity: 1.4,
      aoStrength: 0.35,
    },
    rubber: {
      metalness: 0,
      roughMin: 0.75,
      roughMax: 0.95,
      color: '#0a0a0b',
      clearcoat: 0,
      clearcoatRoughness: 0.5,
      envMapIntensity: 0.5,
      aoStrength: 0.45,
    },
    metalPolished: {
      metalness: 1,
      roughMin: 0.08,
      roughMax: 0.25,
      color: '#c8ccd2',
      clearcoat: 0,
      clearcoatRoughness: 0.1,
      envMapIntensity: 3.1,
      aoStrength: 0.3,
    },
    metalDark: {
      metalness: 1,
      roughMin: 0.35,
      roughMax: 0.6,
      // Metal `color` is reflectance tint, not diffuse albedo — anodised and
      // cast-alloy parts reflect far less than the ~0.42 a mid grey implies,
      // and at 2.5 envMapIntensity a light tint reads as chrome.
      color: '#484c52',
      clearcoat: 0,
      clearcoatRoughness: 0.2,
      envMapIntensity: 2.5,
      aoStrength: 0.4,
    },
    metalRaw: {
      metalness: 1,
      roughMin: 0.45,
      roughMax: 0.7,
      color: '#5c626a',
      clearcoat: 0,
      clearcoatRoughness: 0.3,
      envMapIntensity: 2.2,
      aoStrength: 0.45,
    },
    plastic: {
      metalness: 0,
      roughMin: 0.4,
      roughMax: 0.6,
      color: '#141518',
      clearcoat: 0.15,
      clearcoatRoughness: 0.35,
      envMapIntensity: 0.85,
      aoStrength: 0.35,
    },
    glass: {
      metalness: 0,
      roughMin: 0.05,
      roughMax: 0.15,
      color: '#0d1014',
      clearcoat: 0,
      clearcoatRoughness: 0.05,
      envMapIntensity: 2.6,
      aoStrength: 0,
    },
    emissive: {
      metalness: 0,
      roughMin: 0.3,
      roughMax: 0.5,
      color: '#ffffff',
      clearcoat: 0,
      clearcoatRoughness: 0.2,
      envMapIntensity: 1,
      aoStrength: 0,
    },
  },

  textures: {
    aoEnabled: true,
  },

  reflection: {
    // 'strips' wins — see MATERIAL_REPORT.md. drei's EnvironmentPortal passes
    // only background/files/preset/path to the inner EnvironmentCube, so an
    // HDRI cannot be intensity-scaled inside the portal; the only way to
    // balance it is to dim the authored rig, which costs the rim definition
    // the whole look depends on.
    mode: 'strips',
    stripRows: 3,
    stripsPerRow: 5,
    stripIntensity: 1.5,
    stripLength: 2.6,
    stripThickness: 0.07,
    stripDistance: 4.4,
    stripElevationMin: 6,
    stripElevationMax: 54,
    stripColor: '#dbe4f2',
    overheadIntensity: 0.6,
    overheadScale: 9,
    overheadHeight: 4.2,
    overheadColor: '#aab4c4',
    occluderCount: 2,
    occluderScale: 3.2,
    occluderDistance: 3.6,
    hdriPreset: 'warehouse',
    hdriRigScale: 0.45,
  },

  post: {
    enabled: true,
    toneMapping: 'agx',
    exposure: 1.15,
    bloom: {
      enabled: true,
      intensity: 0.62,
      luminanceThreshold: 0.9,
      luminanceSmoothing: 0.22,
      mipmapBlur: true,
      radius: 0.72,
    },
    vignette: {
      enabled: true,
      offset: 0.24,
      darkness: 1.05,
    },
    noise: {
      enabled: true,
      opacity: 0.028,
    },
  },

  debug: {
    orbitControls: false,
    showPerf: true,
    showLightformers: false,
  },
}

// ---------------------------------------------------------------------------
// Placement maths — shared by the camera and every light so the whole rig
// stays locked to the bike's front direction from the manifest.
// ---------------------------------------------------------------------------

export type Vec3 = [number, number, number]

const DEG = Math.PI / 180

/**
 * Base azimuth (radians) of the bike's front direction, in a coordinate system
 * where a direction is (sin φ, 0, cos φ). frontAxis '+Z' → 0, '-Z' → π.
 */
export function frontPhase(frontAxis: string): number {
  return frontAxis === '-Z' ? Math.PI : 0
}

/**
 * Converts a bike-relative placement into a world position.
 *
 * @param placement azimuth/elevation/distance relative to the bike's front
 * @param centre    bounds centre from the manifest
 * @param frontAxis manifest.frontAxis
 * @param azimuthBiasDeg extra azimuth applied first (used to make a light's
 *        azimuth relative to the camera rather than to the bike's front)
 */
export function orbitPosition(
  placement: OrbitPlacement,
  centre: Vec3,
  frontAxis: string,
  azimuthBiasDeg = 0,
): Vec3 {
  const phi = frontPhase(frontAxis) + (placement.azimuthDeg + azimuthBiasDeg) * DEG
  const el = placement.elevationDeg * DEG
  const horizontal = Math.cos(el) * placement.distance
  return [
    centre[0] + horizontal * Math.sin(phi),
    centre[1] + Math.sin(el) * placement.distance,
    centre[2] + horizontal * Math.cos(phi),
  ]
}
