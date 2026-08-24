/**
 * useManifest — loads and types public/models/manifest.json.
 *
 * The manifest is the single source of truth for node names, material groups,
 * bounds and front axis. Nothing in the scene code may hardcode those values.
 *
 * This hook suspends (throws the fetch promise) rather than returning
 * `Manifest | null`, so consumers can use the data directly without null
 * checks. It shares the same <Suspense> boundary as the GLB load.
 */

export interface ManifestCameraTarget {
  node: string
  centroid: [number, number, number]
  bbox: { min: [number, number, number]; max: [number, number, number] }
}

export interface Manifest {
  source: string
  variants: { desktop: string; mobile: string }
  groundOffsetApplied: number
  /** '+Z' or '-Z' — which way the bike's front points. */
  frontAxis: string
  bounds: {
    min: [number, number, number]
    max: [number, number, number]
    size: [number, number, number]
    center: [number, number, number]
  }
  cameraTargets: Record<string, ManifestCameraTarget>
  paintMaterials: string[]
  emissiveMaterials: string[]
  glassMaterials: string[]
  maskMaterials: string[]
}

const MANIFEST_URL = '/models/manifest.json'

type CacheEntry =
  | { status: 'pending'; promise: Promise<void> }
  | { status: 'success'; value: Manifest }
  | { status: 'error'; error: unknown }

let cache: CacheEntry | null = null

function load(): CacheEntry {
  if (cache) return cache

  const promise = fetch(MANIFEST_URL)
    .then((res) => {
      if (!res.ok) throw new Error(`${MANIFEST_URL} → HTTP ${res.status}`)
      return res.json() as Promise<Manifest>
    })
    .then((value) => {
      // Fail loudly here rather than letting an undefined propagate into the
      // scene as a silently mis-oriented rig or an unstyled material.
      if (!value?.bounds?.center) throw new Error('manifest.json is missing bounds.center')
      if (!value?.frontAxis) throw new Error('manifest.json is missing frontAxis')
      cache = { status: 'success', value }
    })
    .catch((error) => {
      cache = { status: 'error', error }
    })

  cache = { status: 'pending', promise }
  return cache
}

/** Suspends until manifest.json is loaded, then returns it. */
export function useManifest(): Manifest {
  const entry = load()
  if (entry.status === 'success') return entry.value
  if (entry.status === 'error') throw entry.error
  throw entry.promise
}

/** Kick off the fetch early (e.g. at module load) without suspending. */
export function preloadManifest(): void {
  load()
}
