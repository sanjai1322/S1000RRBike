/**
 * Scrim.tsx — the one globally-owned contrast scrim, and chapter presence.
 *
 * ONE element, fixed to the viewport, outside the chapters, between the canvas
 * and the content. Chapters no longer paint scrims — see src/config/scrim.ts
 * for the seam this replaces and the measurements that identified it.
 *
 * Because it is viewport-fixed there is no box boundary to clip a gradient
 * against, so the one-pixel cliff that produced the seam cannot occur at any
 * scroll position, including between waypoints.
 *
 * It also owns chapter PRESENCE, for the same reason: presence and scrim
 * geometry are the same schedule seen from two sides, and splitting them
 * across two systems is how they drifted out of step before. One rAF loop
 * writes both, so the scrim shape for a chapter and that chapter's legibility
 * can never disagree.
 *
 * PERFORMANCE. Per frame this touches `opacity` and `visibility` on seven
 * elements, and `background-image` on one — and the last only when the rounded
 * gradient string actually changes, which during a slow scrub is a few times a
 * second rather than sixty. No layout-triggering property is written anywhere.
 * No React state: a setState per frame would re-render the tree and re-key the
 * <Environment>.
 */

import { useEffect, useRef } from 'react'
import { WAYPOINTS } from '../../scroll/waypoints'
import {
  MOBILE_QUERY,
  MOBILE_SPEC,
  SCRIM_SPECS,
  blendSpecs,
  presenceFor,
  specToCss,
} from '../../config/scrim'
import type { ScrollController } from '../../scroll/useScrollProgress'
import './Scrim.css'

interface ScrimProps {
  scroll: ScrollController
}

export function Scrim({ scroll }: ScrimProps) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return

    const mobile = window.matchMedia(MOBILE_QUERY)
    // Resolved lazily: the chapters mount in the same commit as this component,
    // so querying once up front can run before they exist.
    let chapters: HTMLElement[] = []
    const presence: number[] = []

    let lastCss = ''
    let raf = 0

    const loop = () => {
      const s = scroll.state.current

      // --- scrim -----------------------------------------------------------
      // On narrow viewports every chapter wants the same bottom ramp, so there
      // is nothing to interpolate and the seam cannot exist by construction.
      const css = mobile.matches
        ? specToCss(MOBILE_SPEC)
        : specToCss(
            blendSpecs(
              SCRIM_SPECS[WAYPOINTS[s.segmentIndex]?.id] ?? {},
              SCRIM_SPECS[WAYPOINTS[Math.min(s.segmentIndex + 1, WAYPOINTS.length - 1)]?.id] ?? {},
              s.local,
            ),
          )
      if (css !== lastCss) {
        lastCss = css
        el.style.backgroundImage = css
      }

      // --- presence --------------------------------------------------------
      if (chapters.length !== WAYPOINTS.length) {
        chapters = Array.from(document.querySelectorAll<HTMLElement>('.chapter'))
      }
      if (chapters.length === WAYPOINTS.length) {
        const { from, to } = presenceFor(s.local)
        const next = s.segmentIndex + 1
        for (let i = 0; i < chapters.length; i++) {
          // Reduced motion keeps every chapter fully legible: a scroll-linked
          // opacity ramp is still motion, and legibility is not negotiable.
          const v = s.reducedMotion ? 1 : i === s.segmentIndex ? from : i === next ? to : 0
          if (presence[i] === v) continue
          presence[i] = v
          const node = chapters[i]
          node.style.opacity = String(v)
          // visibility, not display: it also removes the chapter from hit
          // testing without forcing layout.
          node.style.visibility = v < 0.005 ? 'hidden' : 'visible'
        }
      }

      raf = requestAnimationFrame(loop)
    }

    raf = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(raf)
      for (const c of chapters) {
        c.style.removeProperty('opacity')
        c.style.removeProperty('visibility')
      }
    }
  }, [scroll])

  return <div className="scrim" ref={ref} aria-hidden="true" />
}
