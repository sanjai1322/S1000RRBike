/**
 * flag.ts — the single switch for every debug affordance.
 *
 * TWO gates, deliberately, because they do different jobs:
 *
 *   1. `import.meta.env.DEV` is replaced with the literal `false` at build
 *      time, so every debug branch becomes dead code and Rollup drops both the
 *      branch and the modules it referenced. This is what keeps the panels out
 *      of the production BUNDLE, not merely off the screen.
 *
 *   2. `?debug` is an explicit opt-in within dev. The scroll HUD sat top-left
 *      in every frame and overlapped the Technology heading; a developer tool
 *      that is always on is not a tool, it is furniture.
 *
 * Nothing here is reachable in production: with DEV false the expression is
 * constant-folded to false before the query string is ever read.
 */

export const DEBUG: boolean =
  import.meta.env.DEV &&
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).has('debug')
