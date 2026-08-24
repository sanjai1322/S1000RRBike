/**
 * Scene.tsx — the single persistent <Canvas>.
 *
 * Mounted once, position: fixed, full viewport, z-index 0. It must never
 * unmount or remount for the life of the page: everything later in this
 * project (scroll choreography, chapter transitions) depends on the WebGL
 * context and the loaded GLB surviving.
 *
 * The camera is owned by <CameraRig>, driven by the scroll choreography in
 * src/scroll/. Scroll never remounts anything here: the same live motorcycle,
 * WebGL context and loaded GLB persist for every frame of the page.
 *
 * `scroll` is now a PROP, not a hook call made here. `useScrollProgress()`
 * creates a Lenis instance and a ScrollTrigger; calling it a second time (e.g.
 * from the content layer) would create a second Lenis/ScrollTrigger pair
 * fighting the first one over the same scroll position — exactly the
 * multi-loop bug the whole scroll architecture exists to avoid. App.tsx is
 * the single call site and passes the same controller down to both this
 * component and the HTML chapters.
 */

import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useProgress } from '@react-three/drei'
import * as THREE from 'three'
import { useControls, folder, button, Leva } from 'leva'
import { Bike, pickBikeVariant } from './Bike'
import { Lighting, LightformerGuides } from './Lighting'
import { Ground } from './Ground'
import { Effects } from './Effects'
import { CameraRig } from './CameraRig'
import type { CameraReadout } from './CameraRig'
import { ScrollHUD } from '../debug/ScrollHUD'
import { DEBUG } from '../../debug/flag'
import type { ScrollController } from '../../scroll/useScrollProgress'
import { WAYPOINTS } from '../../scroll/waypoints'
import { preloadManifest } from '../../hooks/useManifest'
import { LOOK } from '../../config/look'
import type { LookConfig, MaterialRole } from '../../config/look'
import type { InteractionBridge } from '../../state/interactionBridge'
import { MachineRig } from './MachineRig'
import { RIG_AMPLITUDES, RIG_GEOMETRY } from '../../config/rig'
import type { RigAmplitudes } from '../../config/rig'
import { HEAT_RAMP } from '../../telemetry/brakeHeat'
import type { HeatRamp } from '../../telemetry/brakeHeat'
import { findFinish } from '../../config/finishes'
import type { LapController } from '../../telemetry/useLapState'

preloadManifest()

/**
 * Dev-only baseline switch: `?lap=off` renders the scene exactly as it was
 * before this prompt — no machine rig, no per-node material clones — so the
 * before/after draw-call, shader-program and fps numbers in LAP_REPORT.md are
 * two page loads apart on the same machine rather than two different builds.
 */
const LAP_ENABLED =
  !import.meta.env.DEV ||
  typeof window === 'undefined' ||
  new URLSearchParams(window.location.search).get('lap') !== 'off'

// ---------------------------------------------------------------------------
// Leva → LookConfig
// ---------------------------------------------------------------------------

/**
 * Binds leva to look.ts. Every default here reads from LOOK, so tuned values
 * get written back into look.ts as the new defaults rather than living in the
 * panel. Returns a fully-formed LookConfig — no magic numbers escape into JSX.
 */
function useLookControls(): LookConfig {
  const camera = useControls('camera', {
    azimuthDeg: { value: LOOK.camera.azimuthDeg, min: -180, max: 180, step: 1 },
    elevationDeg: { value: LOOK.camera.elevationDeg, min: -10, max: 70, step: 0.5 },
    distance: { value: LOOK.camera.distance, min: 1.5, max: 12, step: 0.05 },
    fov: { value: LOOK.camera.fov, min: 14, max: 60, step: 0.5 },
    targetX: { value: LOOK.camera.target[0], min: -1.5, max: 1.5, step: 0.01 },
    targetY: { value: LOOK.camera.target[1], min: -1.5, max: 1.5, step: 0.01 },
    targetZ: { value: LOOK.camera.target[2], min: -1.5, max: 1.5, step: 0.01 },
  })

  const env = useControls('env', {
    intensity: { value: LOOK.env.intensity, min: 0, max: 12, step: 0.01 },
    resolution: { value: LOOK.env.resolution, options: [128, 256, 512] },
    fogEnabled: LOOK.fog.enabled,
    fogNear: { value: LOOK.fog.near, min: 0.5, max: 30, step: 0.1 },
    fogFar: { value: LOOK.fog.far, min: 1, max: 80, step: 0.5 },
  })

  const key = useControls('key light', {
    azimuthDeg: { value: LOOK.key.azimuthDeg, min: -180, max: 180, step: 1 },
    elevationDeg: { value: LOOK.key.elevationDeg, min: 0, max: 89, step: 1 },
    distance: { value: LOOK.key.distance, min: 1, max: 15, step: 0.1 },
    width: { value: LOOK.key.scale[0], min: 0.1, max: 20, step: 0.1 },
    height: { value: LOOK.key.scale[1], min: 0.1, max: 20, step: 0.1 },
    intensity: { value: LOOK.key.intensity, min: 0, max: 20, step: 0.05 },
    color: LOOK.key.color,
  })

  const rim = useControls('rim lights', {
    offsetDeg: { value: LOOK.rim.offsetDeg, min: 90, max: 180, step: 1 },
    elevationDeg: { value: LOOK.rim.elevationDeg, min: -10, max: 80, step: 1 },
    distance: { value: LOOK.rim.distance, min: 1, max: 12, step: 0.05 },
    width: { value: LOOK.rim.scale[0], min: 0.02, max: 4, step: 0.01 },
    height: { value: LOOK.rim.scale[1], min: 0.2, max: 12, step: 0.1 },
    intensityA: { value: LOOK.rim.intensityA, min: 0, max: 60, step: 0.1 },
    colorA: LOOK.rim.colorA,
    intensityB: { value: LOOK.rim.intensityB, min: 0, max: 60, step: 0.1 },
    colorB: LOOK.rim.colorB,
  })

  const fill = useControls('fill', {
    azimuthDeg: { value: LOOK.fill.azimuthDeg, min: -180, max: 180, step: 1 },
    elevationDeg: { value: LOOK.fill.elevationDeg, min: -10, max: 89, step: 1 },
    distance: { value: LOOK.fill.distance, min: 1, max: 15, step: 0.1 },
    width: { value: LOOK.fill.scale[0], min: 0.1, max: 20, step: 0.1 },
    height: { value: LOOK.fill.scale[1], min: 0.1, max: 20, step: 0.1 },
    intensity: { value: LOOK.fill.intensity, min: 0, max: 5, step: 0.01 },
    color: LOOK.fill.color,
  })

  const bounce = useControls('floor bounce', {
    height: { value: LOOK.bounce.height, min: 0, max: 2, step: 0.01 },
    width: { value: LOOK.bounce.scale[0], min: 0.1, max: 20, step: 0.1 },
    depth: { value: LOOK.bounce.scale[1], min: 0.1, max: 20, step: 0.1 },
    intensity: { value: LOOK.bounce.intensity, min: 0, max: 6, step: 0.01 },
    color: LOOK.bounce.color,
  })

  const ground = useControls('ground', {
    mode: { value: LOOK.ground.mode, options: ['glossy', 'reflector'] as const },
    resolution: { value: LOOK.ground.resolution, options: [128, 256, 512, 1024] },
    blurX: { value: LOOK.ground.blur[0], min: 0, max: 2000, step: 10 },
    blurY: { value: LOOK.ground.blur[1], min: 0, max: 2000, step: 10 },
    mixBlur: { value: LOOK.ground.mixBlur, min: 0, max: 30, step: 0.1 },
    mixStrength: { value: LOOK.ground.mixStrength, min: 0, max: 20, step: 0.05 },
    mirror: { value: LOOK.ground.mirror, min: 0, max: 1, step: 0.01 },
    roughness: { value: LOOK.ground.roughness, min: 0, max: 1, step: 0.01 },
    metalness: { value: LOOK.ground.metalness, min: 0, max: 1, step: 0.01 },
    color: LOOK.ground.color,
    depthScale: { value: LOOK.ground.depthScale, min: 0, max: 5, step: 0.01 },
    distortion: { value: LOOK.ground.distortion, min: 0, max: 1, step: 0.01 },
    envMapIntensity: { value: LOOK.ground.envMapIntensity, min: 0, max: 2, step: 0.01 },
  })

  const contactShadow = useControls('contact shadow', {
    opacity: { value: LOOK.contactShadow.opacity, min: 0, max: 1, step: 0.01 },
    blur: { value: LOOK.contactShadow.blur, min: 0, max: 10, step: 0.05 },
    far: { value: LOOK.contactShadow.far, min: 0.1, max: 5, step: 0.05 },
    scale: { value: LOOK.contactShadow.scale, min: 1, max: 15, step: 0.1 },
    y: { value: LOOK.contactShadow.y, min: 0, max: 0.1, step: 0.001 },
  })

  const paint = useControls('paint', {
    color: LOOK.paint.color,
    metalness: { value: LOOK.paint.metalness, min: 0, max: 1, step: 0.01 },
    roughness: { value: LOOK.paint.roughness, min: 0, max: 1, step: 0.01 },
    clearcoat: { value: LOOK.paint.clearcoat, min: 0, max: 1, step: 0.01 },
    clearcoatRoughness: { value: LOOK.paint.clearcoatRoughness, min: 0, max: 1, step: 0.01 },
    envMapIntensity: { value: LOOK.paint.envMapIntensity, min: 0, max: 8, step: 0.05 },
    darkFloor: { value: LOOK.paint.darkFloor, min: 0, max: 0.2, step: 0.001 },
    darkCeil: { value: LOOK.paint.darkCeil, min: 0, max: 0.6, step: 0.005 },
  })

  const glass = useControls('glass', {
    color: LOOK.glass.color,
    roughness: { value: LOOK.glass.roughness, min: 0, max: 1, step: 0.01 },
    metalness: { value: LOOK.glass.metalness, min: 0, max: 1, step: 0.01 },
    opacity: { value: LOOK.glass.opacity, min: 0, max: 1, step: 0.01 },
    envMapIntensity: { value: LOOK.glass.envMapIntensity, min: 0, max: 8, step: 0.05 },
  })

  const emissive = useControls('emissive', {
    intensity: { value: LOOK.emissive.intensity, min: 0, max: 20, step: 0.05 },
    tint: LOOK.emissive.tint,
    strayTinted: { value: LOOK.strayEmissive.tintedIntensity, min: 0, max: 20, step: 0.05 },
    strayWhite: { value: LOOK.strayEmissive.whiteIntensity, min: 0, max: 5, step: 0.01 },
    globalEnvMapIntensity: { value: LOOK.materials.envMapIntensity, min: 0, max: 8, step: 0.05 },
    headlightIntensity: { value: LOOK.headlight.intensity, min: 0, max: 20, step: 0.05 },
    headlightColor: LOOK.headlight.color,
  })

  const textures = useControls('textures', {
    aoEnabled: LOOK.textures.aoEnabled,
  })

  const refl = useControls('reflection', {
    mode: { value: LOOK.reflection.mode, options: ['strips', 'hdri', 'none'] as const },
    stripRows: { value: LOOK.reflection.stripRows, min: 1, max: 6, step: 1 },
    stripsPerRow: { value: LOOK.reflection.stripsPerRow, min: 1, max: 12, step: 1 },
    stripIntensity: { value: LOOK.reflection.stripIntensity, min: 0, max: 12, step: 0.05 },
    stripLength: { value: LOOK.reflection.stripLength, min: 0.2, max: 10, step: 0.1 },
    stripThickness: { value: LOOK.reflection.stripThickness, min: 0.01, max: 1, step: 0.01 },
    stripDistance: { value: LOOK.reflection.stripDistance, min: 1, max: 12, step: 0.1 },
    stripElevationMin: { value: LOOK.reflection.stripElevationMin, min: -20, max: 89, step: 1 },
    stripElevationMax: { value: LOOK.reflection.stripElevationMax, min: -20, max: 89, step: 1 },
    stripColor: LOOK.reflection.stripColor,
    overheadIntensity: { value: LOOK.reflection.overheadIntensity, min: 0, max: 6, step: 0.05 },
    overheadScale: { value: LOOK.reflection.overheadScale, min: 1, max: 30, step: 0.5 },
    overheadHeight: { value: LOOK.reflection.overheadHeight, min: 0.5, max: 15, step: 0.1 },
    overheadColor: LOOK.reflection.overheadColor,
    occluderCount: { value: LOOK.reflection.occluderCount, min: 0, max: 6, step: 1 },
    occluderScale: { value: LOOK.reflection.occluderScale, min: 0.5, max: 12, step: 0.1 },
    occluderDistance: { value: LOOK.reflection.occluderDistance, min: 1, max: 12, step: 0.1 },
    hdriPreset: {
      value: LOOK.reflection.hdriPreset,
      options: ['warehouse', 'city', 'studio', 'night', 'apartment', 'lobby'] as const,
    },
    hdriRigScale: { value: LOOK.reflection.hdriRigScale, min: 0.05, max: 2, step: 0.05 },
  })

  // Per-role surface presets. Every number in the role table is tunable here.
  // Object form, not the function form — `useControls(name, () => schema)`
  // returns a [values, set, get] tuple, and indexing that as values yields
  // undefined for every field.
  const roleCtl = useControls(
    'roles',
    Object.fromEntries(
      (Object.keys(LOOK.roles) as MaterialRole[]).map((role) => [
        role,
        folder(
          {
            [`${role}_metalness`]: { value: LOOK.roles[role].metalness, min: 0, max: 1, step: 0.01 },
            [`${role}_roughMin`]: { value: LOOK.roles[role].roughMin, min: 0, max: 1, step: 0.01 },
            [`${role}_roughMax`]: { value: LOOK.roles[role].roughMax, min: 0, max: 1, step: 0.01 },
            [`${role}_color`]: LOOK.roles[role].color,
            [`${role}_clearcoat`]: { value: LOOK.roles[role].clearcoat, min: 0, max: 1, step: 0.01 },
            [`${role}_ccRough`]: {
              value: LOOK.roles[role].clearcoatRoughness,
              min: 0,
              max: 1,
              step: 0.01,
            },
            [`${role}_envInt`]: {
              value: LOOK.roles[role].envMapIntensity,
              min: 0,
              max: 8,
              step: 0.05,
            },
            [`${role}_ao`]: { value: LOOK.roles[role].aoStrength, min: 0, max: 2, step: 0.05 },
          },
          { collapsed: true },
        ),
      ]),
    ),
  ) as unknown as Record<string, number | string>

  const post = useControls('post', {
    enabled: LOOK.post.enabled,
    toneMapping: { value: LOOK.post.toneMapping, options: ['agx', 'aces', 'neutral'] as const },
    exposure: { value: LOOK.post.exposure, min: 0.1, max: 4, step: 0.01 },
    bloom: folder({
      bloomEnabled: LOOK.post.bloom.enabled,
      bloomIntensity: { value: LOOK.post.bloom.intensity, min: 0, max: 5, step: 0.01 },
      luminanceThreshold: { value: LOOK.post.bloom.luminanceThreshold, min: 0, max: 2, step: 0.01 },
      luminanceSmoothing: { value: LOOK.post.bloom.luminanceSmoothing, min: 0, max: 1, step: 0.01 },
      bloomRadius: { value: LOOK.post.bloom.radius, min: 0, max: 1, step: 0.01 },
    }),
    vignette: folder({
      vignetteEnabled: LOOK.post.vignette.enabled,
      vignetteOffset: { value: LOOK.post.vignette.offset, min: 0, max: 1, step: 0.01 },
      vignetteDarkness: { value: LOOK.post.vignette.darkness, min: 0, max: 2, step: 0.01 },
    }),
    grain: folder({
      noiseEnabled: LOOK.post.noise.enabled,
      noiseOpacity: { value: LOOK.post.noise.opacity, min: 0, max: 0.3, step: 0.002 },
    }),
  })

  const debug = useControls('debug', {
    orbitControls: LOOK.debug.orbitControls,
    showPerf: LOOK.debug.showPerf,
    showLightformers: LOOK.debug.showLightformers,
  })

  return useMemo<LookConfig>(
    () => ({
      camera: {
        azimuthDeg: camera.azimuthDeg,
        elevationDeg: camera.elevationDeg,
        distance: camera.distance,
        fov: camera.fov,
        target: [camera.targetX, camera.targetY, camera.targetZ],
        near: LOOK.camera.near,
        far: LOOK.camera.far,
      },
      env: { intensity: env.intensity, resolution: env.resolution, frames: LOOK.env.frames },
      fog: {
        enabled: env.fogEnabled,
        color: LOOK.fog.color,
        near: env.fogNear,
        far: env.fogFar,
      },
      key: {
        relativeToCamera: LOOK.key.relativeToCamera,
        azimuthDeg: key.azimuthDeg,
        elevationDeg: key.elevationDeg,
        distance: key.distance,
        scale: [key.width, key.height],
        intensity: key.intensity,
        color: key.color,
      },
      rim: {
        offsetDeg: rim.offsetDeg,
        elevationDeg: rim.elevationDeg,
        distance: rim.distance,
        scale: [rim.width, rim.height],
        intensityA: rim.intensityA,
        colorA: rim.colorA,
        intensityB: rim.intensityB,
        colorB: rim.colorB,
      },
      fill: {
        azimuthDeg: fill.azimuthDeg,
        elevationDeg: fill.elevationDeg,
        distance: fill.distance,
        scale: [fill.width, fill.height],
        intensity: fill.intensity,
        color: fill.color,
      },
      bounce: {
        height: bounce.height,
        scale: [bounce.width, bounce.depth],
        intensity: bounce.intensity,
        color: bounce.color,
      },
      ground: {
        mode: ground.mode,
        size: LOOK.ground.size,
        resolution: ground.resolution,
        blur: [ground.blurX, ground.blurY],
        mixBlur: ground.mixBlur,
        mixStrength: ground.mixStrength,
        mirror: ground.mirror,
        roughness: ground.roughness,
        metalness: ground.metalness,
        color: ground.color,
        depthScale: ground.depthScale,
        minDepthThreshold: LOOK.ground.minDepthThreshold,
        maxDepthThreshold: LOOK.ground.maxDepthThreshold,
        reflectorOffset: LOOK.ground.reflectorOffset,
        distortion: ground.distortion,
        envMapIntensity: ground.envMapIntensity,
      },
      contactShadow: {
        opacity: contactShadow.opacity,
        blur: contactShadow.blur,
        far: contactShadow.far,
        scale: contactShadow.scale,
        resolution: LOOK.contactShadow.resolution,
        color: LOOK.contactShadow.color,
        y: contactShadow.y,
        frames: LOOK.contactShadow.frames,
      },
      paint: {
        color: paint.color,
        metalness: paint.metalness,
        roughness: paint.roughness,
        clearcoat: paint.clearcoat,
        clearcoatRoughness: paint.clearcoatRoughness,
        envMapIntensity: paint.envMapIntensity,
        darkFloor: paint.darkFloor,
        darkCeil: paint.darkCeil,
      },
      glass: {
        color: glass.color,
        roughness: glass.roughness,
        metalness: glass.metalness,
        opacity: glass.opacity,
        envMapIntensity: glass.envMapIntensity,
      },
      emissive: { intensity: emissive.intensity, tint: emissive.tint },
      headlight: {
        intensity: emissive.headlightIntensity,
        color: emissive.headlightColor,
      },
      strayEmissive: {
        tintedIntensity: emissive.strayTinted,
        whiteIntensity: emissive.strayWhite,
      },
      materials: { envMapIntensity: emissive.globalEnvMapIntensity },
      textures: { aoEnabled: textures.aoEnabled },
      reflection: { ...refl },
      roles: Object.fromEntries(
        (Object.keys(LOOK.roles) as MaterialRole[]).map((role) => [
          role,
          {
            metalness: roleCtl[`${role}_metalness`] as number,
            roughMin: roleCtl[`${role}_roughMin`] as number,
            roughMax: roleCtl[`${role}_roughMax`] as number,
            color: roleCtl[`${role}_color`] as string,
            clearcoat: roleCtl[`${role}_clearcoat`] as number,
            clearcoatRoughness: roleCtl[`${role}_ccRough`] as number,
            envMapIntensity: roleCtl[`${role}_envInt`] as number,
            aoStrength: roleCtl[`${role}_ao`] as number,
          },
        ]),
      ) as LookConfig['roles'],
      post: {
        enabled: post.enabled,
        toneMapping: post.toneMapping,
        exposure: post.exposure,
        bloom: {
          enabled: post.bloomEnabled,
          intensity: post.bloomIntensity,
          luminanceThreshold: post.luminanceThreshold,
          luminanceSmoothing: post.luminanceSmoothing,
          mipmapBlur: LOOK.post.bloom.mipmapBlur,
          radius: post.bloomRadius,
        },
        vignette: {
          enabled: post.vignetteEnabled,
          offset: post.vignetteOffset,
          darkness: post.vignetteDarkness,
        },
        noise: { enabled: post.noiseEnabled, opacity: post.noiseOpacity },
      },
      debug: {
        orbitControls: debug.orbitControls,
        showPerf: debug.showPerf,
        showLightformers: debug.showLightformers,
      },
    }),
    [camera, env, key, rim, fill, bounce, ground, contactShadow, paint, glass, emissive, textures, refl, roleCtl, post, debug],
  )
}

// ---------------------------------------------------------------------------
// Camera + renderer
// ---------------------------------------------------------------------------

/** Applies exposure and keeps the renderer out of the tone-mapping business. */
function RendererSettings({ look }: { look: LookConfig }) {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)

  useEffect(() => {
    // Dev-only handle so the running scene can be inspected from the console
    // (material states, env map, draw calls) instead of guessing at them.
    if (import.meta.env.DEV) {
      ;(window as unknown as Record<string, unknown>).__scene = scene
      ;(window as unknown as Record<string, unknown>).__gl = gl
    }
  }, [scene, gl])

  useEffect(() => {
    /* eslint-disable react-hooks/immutability -- configuring the WebGLRenderer
       is the whole point of this component; the renderer is a long-lived
       imperative object that R3F expects callers to mutate. */
    // Tone mapping is done by the composer's ToneMapping effect so that bloom
    // sees real HDR values (see Effects.tsx). When post is off, fall back to
    // renderer-side tone mapping so the frame is still viewable.
    gl.toneMapping = look.post.enabled ? THREE.NoToneMapping : THREE.AgXToneMapping
    gl.toneMappingExposure = look.post.exposure
    gl.outputColorSpace = THREE.SRGBColorSpace

    // Clear alpha must be 0 for <ContactShadows> to work. It renders the scene
    // into its own render target and relies on the clear leaving un-shadowed
    // areas transparent — but with `alpha: false` on the canvas, three defaults
    // clearAlpha to 1, so the target comes back fully opaque and the shadow
    // plane renders as a flat quad across the frame instead of just a shadow.
    // The canvas itself stays opaque because scene.background paints it.
    gl.setClearColor(0x000000, 0)
    /* eslint-enable react-hooks/immutability */
  }, [gl, look.post.enabled, look.post.exposure])

  return null
}

/**
 * Console perf reporter — measured frame time, fps and draw calls.
 * Cheaper and more precise than pulling in r3f-perf, and it reports the exact
 * numbers the brief asks for.
 */
function PerfReporter({ enabled }: { enabled: boolean }) {
  const gl = useThree((s) => s.gl)
  const acc = useRef({ frames: 0, time: 0, worst: 0, reported: 0, calls: 0, tris: 0 })

  // The composer resets gl.info mid-frame, so autoReset must be off and the
  // counters read (and cleared) manually — otherwise every report says
  // "1 draw call, 1 triangle", which is just the final fullscreen pass.
  useEffect(() => {
    /* eslint-disable react-hooks/immutability -- gl.info is renderer state that
       must be driven imperatively to read per-frame counters. */
    gl.info.autoReset = false
    return () => {
      gl.info.autoReset = true
    }
    /* eslint-enable react-hooks/immutability */
  }, [gl])

  useFrame((_, delta) => {
    if (!enabled) return
    const a = acc.current
    a.frames += 1
    a.time += delta
    a.worst = Math.max(a.worst, delta)
    a.calls = Math.max(a.calls, gl.info.render.calls)
    a.tris = Math.max(a.tris, gl.info.render.triangles)
    gl.info.reset()

    if (a.time >= 2) {
      const avgMs = (a.time / a.frames) * 1000
      const info = { render: { calls: a.calls, triangles: a.tris }, programs: gl.info.programs, memory: gl.info.memory }
      console.log(
        `[perf] ${(a.frames / a.time).toFixed(1)} fps avg | frame ${avgMs.toFixed(2)} ms ` +
          `(worst ${(a.worst * 1000).toFixed(1)} ms) | draw calls ${info.render.calls} | ` +
          `tris ${info.render.triangles.toLocaleString()} | programs ${info.programs?.length ?? 0} | ` +
          `geometries ${info.memory.geometries} | textures ${info.memory.textures}`,
      )
      a.frames = 0
      a.time = 0
      a.worst = 0
      a.calls = 0
      a.tris = 0
      a.reported += 1
    }
  })

  return null
}

// ---------------------------------------------------------------------------
// Loading
// ---------------------------------------------------------------------------

/** Equipment booting, not a web page loading: a thin progress line + mono %. */
function LoadingOverlay() {
  const { progress, active } = useProgress()
  const [hidden, setHidden] = useState(false)

  useEffect(() => {
    if (!active && progress >= 100) {
      const t = setTimeout(() => setHidden(true), 420)
      return () => clearTimeout(t)
    }
  }, [active, progress])

  if (hidden) return null

  return (
    <div className={`boot ${!active && progress >= 100 ? 'boot--done' : ''}`}>
      <div className="boot__row">
        <span className="boot__label">S1000RR</span>
        <span className="boot__pct">{progress.toFixed(0).padStart(3, '0')}%</span>
      </div>
      <div className="boot__track">
        <div className="boot__bar" style={{ transform: `scaleX(${progress / 100})` }} />
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Scene
// ---------------------------------------------------------------------------

/**
 * Chooses the GLB variant once, on mount. Deliberately not reactive to resize:
 * swapping variants mid-session would swap the model out from under the live
 * scene, which is exactly what the persistent-canvas constraint forbids.
 */
function useBikeVariant(): 'desktop' | 'mobile' {
  const [variant] = useState<'desktop' | 'mobile'>(pickBikeVariant)
  return variant
}

interface SceneProps {
  scroll: ScrollController
  bridge: InteractionBridge
  lap: LapController
}

export function Scene({ scroll, bridge, lap }: SceneProps) {
  const baseLook = useLookControls()
  const variant = useBikeVariant()
  const readout = useRef<CameraReadout | null>(null)

  const rig = useControls('camera rig', {
    dampPosition: { value: 3.2, min: 0.4, max: 20, step: 0.1 },
    dampTarget: { value: 2.1, min: 0.4, max: 20, step: 0.1 },
    dampFov: { value: 2.6, min: 0.4, max: 20, step: 0.1 },
    dampLook: { value: 2.4, min: 0.4, max: 20, step: 0.1 },
    interactiveRadius: { value: 0.055, min: 0.01, max: 0.2, step: 0.005 },
  })

  // Every amplitude on leva, so the machine can be tuned by feel. Defaults
  // read from config/rig.ts, exactly as the look panel reads from look.ts.
  const rigCtl = useControls('machine rig', {
    enabled: true,
    liveCameraTargets: true,
    leanScale: { value: RIG_AMPLITUDES.leanScale, min: 0, max: 1.4, step: 0.01 },
    leanDamping: { value: RIG_AMPLITUDES.leanDamping, min: 0.5, max: 20, step: 0.1 },
    wheelRateScale: { value: RIG_AMPLITUDES.wheelRateScale, min: 0, max: 3, step: 0.05 },
    forkTravel: { value: RIG_AMPLITUDES.forkTravel, min: 0, max: 0.14, step: 0.002 },
    forkSag: { value: RIG_AMPLITUDES.forkSag, min: 0, max: 0.05, step: 0.001 },
    forkOvershoot: { value: RIG_AMPLITUDES.forkOvershoot, min: 0, max: 0.6, step: 0.01 },
    forkSettle: { value: RIG_AMPLITUDES.forkSettle, min: 1, max: 20, step: 0.1 },
    swingarmSquatDeg: { value: RIG_AMPLITUDES.swingarmSquatDeg, min: 0, max: 6, step: 0.05 },
    swingarmExtendDeg: { value: RIG_AMPLITUDES.swingarmExtendDeg, min: 0, max: 6, step: 0.05 },
    counterSteerDeg: { value: RIG_AMPLITUDES.counterSteerDeg, min: 0, max: 8, step: 0.1 },
  })

  // The blackbody ramp. `glowStart` and `peakIntensity` are the two that decide
  // whether the disc clears the 0.9 bloom threshold, so they are the ones to
  // reach for if the glow ever reads wrong.
  const heatCtl = useControls('brake heat', {
    glowStart: { value: HEAT_RAMP.glowStart, min: 0, max: 0.6, step: 0.01 },
    peakIntensity: { value: HEAT_RAMP.peakIntensity, min: 0, max: 12, step: 0.1 },
    gamma: { value: HEAT_RAMP.gamma, min: 0.5, max: 4, step: 0.05 },
    roughCold: { value: HEAT_RAMP.roughCold, min: 0, max: 1, step: 0.01 },
    roughHot: { value: HEAT_RAMP.roughHot, min: 0, max: 1, step: 0.01 },
  })

  const limits = useControls('interactive limits', {
    minPolarDeg: { value: 58, min: 0, max: 90, step: 1 },
    maxPolarDeg: { value: 88, min: 0, max: 90, step: 1 },
    azimuthRangeDeg: { value: 70, min: 10, max: 180, step: 5 },
    minDistance: { value: 1.9, min: 0.5, max: 10, step: 0.1 },
    maxDistance: { value: 5.5, min: 0.5, max: 20, step: 0.1 },
  })

  const [resetSignal, setResetSignal] = useState(0)

  // Jump-to-waypoint buttons. Used constantly while tuning the choreography.
  useControls('waypoints', () => ({
    ...Object.fromEntries(
      WAYPOINTS.map((wp, i) => [
        `${i.toString().padStart(2, '0')} ${wp.id}`,
        button(() => scroll.scrollToWaypoint(i)),
      ]),
    ),
    'reset orbit': button(() => setResetSignal((n) => n + 1)),
  }))

  // The Chapter 06 HTML reset button feeds the same resetSignal mechanism the
  // leva "reset orbit" button already uses — verified working in Prompt 03.
  // Only bumps on an actual change to bridge.resetToken, not on every render.
  const lastBridgeReset = useRef(bridge.resetToken)
  useEffect(() => {
    if (bridge.resetToken !== lastBridgeReset.current) {
      lastBridgeReset.current = bridge.resetToken
      setResetSignal((n) => n + 1)
    }
  }, [bridge.resetToken])

  // The selected finish, layered on top of the leva-tuned defaults.
  //
  // Reflectance band and clearcoat go through `look` (which is what the whole
  // material pipeline already reads); tint and the thin-film parameters go to
  // <Bike> as the finish object, because they are applied inside the paint
  // branch itself rather than being role values.
  const finish = useMemo(() => findFinish(bridge.paintFinish), [bridge.paintFinish])

  const look = useMemo<LookConfig>(() => {
    if (!finish) return baseLook
    return {
      ...baseLook,
      paint: {
        ...baseLook.paint,
        darkFloor: finish.darkFloor,
        darkCeil: finish.darkCeil,
      },
      roles: {
        ...baseLook.roles,
        paint: {
          ...baseLook.roles.paint,
          clearcoat: finish.clearcoat,
          clearcoatRoughness: finish.clearcoatRoughness,
        },
      },
    }
  }, [baseLook, finish])

  const amplitudes = useMemo<RigAmplitudes>(
    () => ({
      leanScale: rigCtl.leanScale,
      wheelRateScale: rigCtl.wheelRateScale,
      forkTravel: rigCtl.forkTravel,
      forkSag: rigCtl.forkSag,
      forkOvershoot: rigCtl.forkOvershoot,
      forkSettle: rigCtl.forkSettle,
      swingarmSquatDeg: rigCtl.swingarmSquatDeg,
      swingarmExtendDeg: rigCtl.swingarmExtendDeg,
      counterSteerDeg: rigCtl.counterSteerDeg,
      leanDamping: rigCtl.leanDamping,
    }),
    [rigCtl],
  )

  const heatRamp = useMemo<HeatRamp>(
    () => ({
      glowStart: heatCtl.glowStart,
      peakIntensity: heatCtl.peakIntensity,
      gamma: heatCtl.gamma,
      roughCold: heatCtl.roughCold,
      roughHot: heatCtl.roughHot,
    }),
    [heatCtl],
  )

  const damping = useMemo(
    () => ({
      position: rig.dampPosition,
      target: rig.dampTarget,
      fov: rig.dampFov,
      look: rig.dampLook,
    }),
    [rig.dampPosition, rig.dampTarget, rig.dampFov, rig.dampLook],
  )

  // Dev-only handle so the choreography can be driven from the console (and by
  // automated checks) without hunting for leva buttons.
  useEffect(() => {
    if (!DEBUG) return
    const w = window as unknown as Record<string, unknown>
    w.__goto = (i: number, immediate = true) => scroll.scrollToWaypoint(i, immediate)
    w.__scrollState = () => ({ ...scroll.state.current })
    w.__camReadout = () => readout.current
    w.__lap = () => ({ ...lap.state.current })
    w.__rigGeometry = () => RIG_GEOMETRY
    return () => {
      delete w.__goto
      delete w.__scrollState
      delete w.__camReadout
      delete w.__lap
      delete w.__rigGeometry
    }
  }, [scroll, lap])

  return (
    <>
      {/* Both gated on DEBUG, which folds to a literal `false` in production —
          so the branches are dead code and Rollup drops leva and the HUD from
          the bundle entirely, rather than merely hiding them. Verified against
          the built output, not the source. See src/debug/flag.ts. */}
      {/* <Leva> must stay MOUNTED in dev even when hidden. leva injects its own
          panel root the first time `useControls` runs, and without this
          component to own it that default root renders EXPANDED — removing the
          component made the panel more visible, not less. `hidden` is the
          documented way to suppress it. In production the whole branch is dead
          code and the import resolves to the stub, so neither path ships. */}
      {import.meta.env.DEV ? <Leva collapsed hidden={!DEBUG} /> : null}
      <LoadingOverlay />
      {DEBUG ? <ScrollHUD scroll={scroll} readout={readout} /> : null}

      {/* Accessible description of the WebGL layer. The canvas is decorative
          in the strict sense — every fact it illustrates is also present as
          real text in the chapters below, so the page is complete without
          WebGL — but it is the page's primary visual subject, so it gets a
          real description rather than being silently hidden. */}
      <p id="scene-description" className="sr-only">
        An interactive three-dimensional model of the BMW S 1000 RR motorcycle,
        finished in black. As you scroll, the camera moves around the machine to
        show the front three-quarter view, the headlight and carbon bodywork, the
        instrument cluster, the rear wheel and swingarm, and a closing wide view.
        All specifications described visually here are also written out in the
        text of each chapter.
      </p>

      <div className="scene-root" role="img" aria-labelledby="scene-description">
        <Canvas
          // Clamped so high-DPI displays do not silently render at 3x.
          dpr={[1, 2]}
          gl={{
            antialias: true,
            alpha: false,
            powerPreference: 'high-performance',
            stencil: false,
            depth: true,
          }}
          // Shadow maps are off: the rig is entirely environment-based, so
          // there is no light in the scene to cast them. Ground contact is
          // handled by <ContactShadows>. See LOOK_REPORT.md.
          shadows={false}
          scene={{ background: new THREE.Color('#000000') }}
        >
          <RendererSettings look={look} />
          <PerfReporter enabled={look.debug.showPerf} />

          {/* Fades the floor into the background with distance so the horizon
              line never draws. Without it a lit plane against a black sky
              always shows a hard edge across the frame. */}
          {look.fog.enabled ? (
            <fog attach="fog" args={[look.fog.color, look.fog.near, look.fog.far]} />
          ) : null}

          <Suspense fallback={null}>
            <CameraRig
              look={look}
              scroll={scroll}
              damping={damping}
              limits={limits}
              interactiveRadius={rig.interactiveRadius}
              readout={readout}
              resetSignal={resetSignal}
              inspect={bridge.inspect}
              liveTargets={rigCtl.liveCameraTargets}
            />
            <Lighting look={look} />
            {look.debug.showLightformers ? <LightformerGuides look={look} /> : null}
            <Bike variant={variant} look={look} finish={LAP_ENABLED ? finish : null} nodeOverrides={LAP_ENABLED} />
            {/* Node transforms and material writes only — no draw calls, no
                materials, no lights. Mounted after <Bike> because it resolves
                its nodes from the rendered bike root. */}
            {LAP_ENABLED ? (
            <MachineRig
              lap={lap}
              scroll={scroll}
              amplitudes={amplitudes}
              heatRamp={heatRamp}
              settled={bridge.inspect}
              enabled={rigCtl.enabled}
            />
            ) : null}
            <Ground look={look} />
            <Effects look={look} />
          </Suspense>
        </Canvas>
      </div>
    </>
  )
}
