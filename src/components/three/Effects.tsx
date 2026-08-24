/**
 * Effects.tsx — restrained post.
 *
 * Pipeline note: the renderer is left at NoToneMapping (see Scene.tsx) and tone
 * mapping happens HERE, as the last stage of the composer chain. That order
 * matters: bloom runs on genuine HDR values, so a luminanceThreshold of ~0.9
 * means "brighter than white" and only catches the emissives and the hottest
 * rim highlights. If the renderer tone-mapped first, bloom would be sampling
 * already-compressed LDR values and the threshold would pick up half the bike.
 *
 * No chromatic aberration, no god rays, no DoF. Heavy post is how weak lighting
 * gets disguised; the rig should carry the frame on its own.
 */

import { useEffect, useRef } from 'react'
import { Bloom, EffectComposer, Noise, ToneMapping, Vignette } from '@react-three/postprocessing'
import { BlendFunction, ToneMappingMode } from 'postprocessing'
import type { BloomEffect, VignetteEffect } from 'postprocessing'
import type { LookConfig, ToneMappingChoice } from '../../config/look'
import { registerPostSetter, unregisterPostSetter } from '../../scroll/lookAppliers'

const TONE_MAPPING_MODE: Record<ToneMappingChoice, ToneMappingMode> = {
  // AgX has the better highlight rolloff on a dark scene with bright rim
  // lights — exactly this scene. ACES is kept for A/B comparison in leva.
  agx: ToneMappingMode.AGX,
  aces: ToneMappingMode.ACES_FILMIC,
  neutral: ToneMappingMode.NEUTRAL,
}

interface EffectsProps {
  look: LookConfig
}

export function Effects({ look }: EffectsProps) {
  const { post } = look
  const bloomRef = useRef<BloomEffect>(null)
  const vignetteRef = useRef<VignetteEffect>(null)

  /**
   * Publishes imperative setters so the camera rig can animate these per
   * waypoint without a React re-render. Anything not registered here simply
   * will not animate — lookAppliers warns rather than failing silently.
   */
  useEffect(() => {
    registerPostSetter('post.bloom.intensity', (v) => {
      if (bloomRef.current) bloomRef.current.intensity = v
    })
    registerPostSetter('post.bloom.luminanceThreshold', (v) => {
      const mat = bloomRef.current?.luminanceMaterial
      if (mat) mat.threshold = v
    })
    registerPostSetter('post.vignette.darkness', (v) => {
      if (vignetteRef.current) vignetteRef.current.darkness = v
    })
    registerPostSetter('post.vignette.offset', (v) => {
      if (vignetteRef.current) vignetteRef.current.offset = v
    })
    return () => {
      for (const path of [
        'post.bloom.intensity',
        'post.bloom.luminanceThreshold',
        'post.vignette.darkness',
        'post.vignette.offset',
      ]) {
        unregisterPostSetter(path)
      }
    }
  }, [])

  if (!post.enabled) return null

  return (
    <EffectComposer
      // Post runs in HDR so bloom has real headroom to threshold against.
      enableNormalPass={false}
      multisampling={4}
    >
      {post.bloom.enabled ? (
        <Bloom
          ref={bloomRef}
          intensity={post.bloom.intensity}
          luminanceThreshold={post.bloom.luminanceThreshold}
          luminanceSmoothing={post.bloom.luminanceSmoothing}
          mipmapBlur={post.bloom.mipmapBlur}
          radius={post.bloom.radius}
        />
      ) : (
        <></>
      )}

      <ToneMapping mode={TONE_MAPPING_MODE[post.toneMapping]} />

      {post.vignette.enabled ? (
        <Vignette
          ref={vignetteRef}
          offset={post.vignette.offset}
          darkness={post.vignette.darkness}
          eskil={false}
        />
      ) : (
        <></>
      )}

      {post.noise.enabled ? (
        <Noise opacity={post.noise.opacity} blendFunction={BlendFunction.OVERLAY} />
      ) : (
        <></>
      )}
    </EffectComposer>
  )
}
