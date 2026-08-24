/**
 * interactionBridge.ts — discrete user actions, from content to scene.
 *
 * Almost everything content does is driven by reading scroll progress (via
 * `useScrollProgress`, shared as a single instance from `App.tsx`). This
 * module is the narrow, typed, one-directional channel for the things that
 * cannot be expressed as a scroll position at all, because they are discrete
 * user actions: the orbit reset, the finish selection, and free inspect mode.
 *
 * Deliberately NOT under `three/` and imports nothing from `three` or
 * `@react-three/*` — content can import this file without violating "content
 * never imports from three/". `Scene.tsx` is the only consumer on the
 * rendering side.
 *
 * HISTORICAL NOTE, NOW RESOLVED. This file used to carry a long warning that
 * true colour selection was not implementable because `Bike.tsx` hardcoded
 * every paint material to an achromatic grey and was on the do-not-modify
 * list. That restriction is gone: the paint branch in `applyMaterialOverrides`
 * now multiplies the tuned dark-band luminance by the finish tint
 * (`mat.color.setRGB(v, v, v).multiply(new THREE.Color(finish.tint))`), which
 * preserves the reflectance range look.ts was dialled to while letting hue
 * through. The finish catalogue itself lives in `src/config/finishes.ts`.
 */

import { useCallback, useState } from 'react'
import { FINISHES } from '../config/finishes'
import type { Finish, FinishId } from '../config/finishes'

export type { Finish, FinishId }

/** Re-exported so content imports the catalogue through one path. */
export const PAINT_FINISHES: Finish[] = FINISHES

export interface InteractionBridge {
  /** Selected finish, or null to use look.ts's tuned defaults. */
  paintFinish: FinishId | null
  setPaintFinish: (id: FinishId | null) => void
  /**
   * Bumped to request an orbit reset. Scene.tsx watches this and feeds it
   * into the same resetSignal mechanism the leva "reset orbit" button uses.
   */
  resetToken: number
  triggerReset: () => void
  /**
   * Free inspect mode. Reachable from any chapter, not only chapter 06.
   *
   * This does NOT introduce a second camera handoff. It drives the existing
   * `inBand` / `armed` machinery in CameraRig: while inspect is on, the rig's
   * desired state is pinned to the interactive waypoint and `inBand` is forced
   * true, so the camera settles to the neutral inspection framing and arms
   * exactly as it already does at chapter 06. Leaving inspect mode takes the
   * same `syncFromWorld()` path out.
   */
  inspect: boolean
  setInspect: (on: boolean) => void
  toggleInspect: () => void
}

/** Owned once, at the top of the tree (App.tsx), passed to Scene and content. */
export function useInteractionBridge(): InteractionBridge {
  const [paintFinish, setPaintFinish] = useState<FinishId | null>(null)
  const [resetToken, setResetToken] = useState(0)
  const [inspect, setInspect] = useState(false)

  const triggerReset = useCallback(() => setResetToken((n) => n + 1), [])
  const toggleInspect = useCallback(() => setInspect((v) => !v), [])

  return {
    paintFinish,
    setPaintFinish,
    resetToken,
    triggerReset,
    inspect,
    setInspect,
    toggleInspect,
  }
}
