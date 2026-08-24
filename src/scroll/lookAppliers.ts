/**
 * lookAppliers.ts — applies interpolated look overrides to live objects.
 *
 * Deliberately imperative. Routing per-frame look values through React state
 * would re-render the scene tree every frame and re-key the <Environment>,
 * which is exactly the PMREM-per-frame trap documented in waypoints.ts.
 *
 * Effects.tsx registers setters here once its effect instances exist, so this
 * module never imports the composer and there is no cycle.
 */

/** Registered by Effects.tsx. Keyed by look dot-path. */
export const POST_SETTERS: Record<string, (v: number) => void> = {}

export function registerPostSetter(path: string, setter: (v: number) => void): void {
  POST_SETTERS[path] = setter
}

export function unregisterPostSetter(path: string): void {
  delete POST_SETTERS[path]
}

/** Paths that would force an <Environment> re-capture if animated. */
const NEEDS_ENV_RECAPTURE = /^(env|key|rim|fill|bounce)\./

const warned = new Set<string>()

export function applyLookDeltas(values: Record<string, number>): void {
  for (const path in values) {
    const value = values[path]

    // Fog is applied by CameraRig, not here: on narrow viewports the camera is
    // pushed back to fit the composition, and the fog distances have to be
    // scaled by the same factor or the subject fades out entirely. The rig is
    // the only place that knows that factor.
    if (path.startsWith('fog.')) continue

    const setter = POST_SETTERS[path]
    if (setter) {
      setter(value)
      continue
    }

    if (warned.has(path)) continue
    warned.add(path)

    if (NEEDS_ENV_RECAPTURE.test(path)) {
      console.warn(
        `[look] "${path}" re-keys the <Environment> and would run a PMREM convolution every ` +
          'frame. It is not applied. Restrict waypoint deltas to post.* and fog.*.',
      )
    } else {
      console.warn(`[look] no applier registered for animated path "${path}"; it will not render.`)
    }
  }
}
