/**
 * leva-stub.ts — production stand-in for leva.
 *
 * `useControls` is not a debug affordance that can simply be branched around:
 * it is called unconditionally from `useLookControls()` and its return value
 * IS the LookConfig the whole scene renders from. Hiding the panel with
 * `<Leva hidden>` still ships the entire library — measured, ~90 kB of it —
 * and leaves a real control surface one devtools call away from being shown.
 *
 * So in production the `leva` specifier is aliased to this module (see
 * vite.config.ts). It reproduces exactly the shape `useControls` returns for
 * the schema forms this project uses, resolving every control to its DEFAULT —
 * and every default reads from `look.ts` / `rig.ts`, so the production build
 * renders the tuned values verbatim. No panel, no library, no control surface.
 *
 * Dev is untouched: the alias only applies to the production build.
 *
 * The internal markers are named `__ctl*` rather than `__leva*` on purpose: it
 * keeps a production-bundle grep for "leva" free of false positives, so the
 * audit in PREMIUM_REPORT.md can state a real zero.
 */

type Schema = Record<string, unknown>

interface FolderMarker {
  __ctlFolder: Schema
}

interface ButtonMarker {
  __ctlButton: true
}

const isFolder = (v: unknown): v is FolderMarker =>
  typeof v === 'object' && v !== null && '__ctlFolder' in v

const isButton = (v: unknown): v is ButtonMarker =>
  typeof v === 'object' && v !== null && '__ctlButton' in v

/** `{ value, min, max, step }` and `{ value, options }` both resolve to `value`. */
const hasValue = (v: unknown): v is { value: unknown } =>
  typeof v === 'object' && v !== null && 'value' in v

function flatten(schema: Schema, out: Record<string, unknown>): Record<string, unknown> {
  for (const [key, raw] of Object.entries(schema)) {
    if (isButton(raw)) continue
    if (isFolder(raw)) {
      flatten(raw.__ctlFolder, out)
      continue
    }
    out[key] = hasValue(raw) ? raw.value : raw
  }
  return out
}

export function folder(schema: Schema, _options?: unknown): FolderMarker {
  void _options
  return { __ctlFolder: schema }
}

export function button(_fn?: unknown): ButtonMarker {
  void _fn
  return { __ctlButton: true }
}

/**
 * Mirrors leva's overloads as used here:
 *   useControls(name, schema)
 *   useControls(name, () => schema)
 *   useControls(schema)
 */
export function useControls(a: unknown, b?: unknown): Record<string, unknown> {
  const schemaLike = typeof a === 'string' ? b : a
  const schema = typeof schemaLike === 'function' ? (schemaLike as () => Schema)() : schemaLike
  if (!schema || typeof schema !== 'object') return {}
  return flatten(schema as Schema, {})
}

/** The panel itself renders nothing. */
export function Leva(_props?: unknown): null {
  void _props
  return null
}

export default { useControls, folder, button, Leva }
