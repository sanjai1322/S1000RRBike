/**
 * useScrollProgress.ts — Lenis + ScrollTrigger, one animation loop.
 *
 * Lenis provides the smoothing, GSAP owns the clock. Lenis's own RAF loop is
 * disabled (`autoRaf: false`) and driven from `gsap.ticker` instead, and
 * `ScrollTrigger.update` is driven from Lenis's scroll event. That leaves
 * exactly one loop in the application; running both would produce two clocks
 * fighting over the same scroll position and a subtle judder that is very hard
 * to diagnose later.
 *
 * Progress is exposed through a mutable ref, not React state. At 60fps a state
 * update per frame would re-render the whole scene tree and re-key the
 * <Environment>, which is the exact thing that cost 11fps in Prompt 02.
 * Consumers read the ref inside useFrame; the HUD reads it and writes to the
 * DOM directly.
 */

import { useEffect, useRef } from 'react'
import Lenis from 'lenis'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { resolveSegment, WAYPOINTS } from './waypoints'
import type { Waypoint } from './waypoints'
import { sceneStore } from '../store/sceneStore'

gsap.registerPlugin(ScrollTrigger)

export interface ScrollState {
  /** Normalised 0–1 across the full scrollable page height. */
  progress: number
  /** Index of the nearest waypoint. */
  activeIndex: number
  /** Index of the waypoint at the start of the current pair. */
  segmentIndex: number
  /** 0–1 between the current pair of waypoints. */
  local: number
  active: Waypoint
  /** True when the user has asked for reduced motion. */
  reducedMotion: boolean
}

export interface ScrollController {
  state: React.RefObject<ScrollState>
  /** Jump the page to a waypoint's scroll position. */
  scrollToWaypoint: (index: number, immediate?: boolean) => void
  lenis: React.RefObject<Lenis | null>
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false
  // `?reducedMotion=1` forces the path on for testing — the OS-level setting
  // cannot be toggled from inside the page, and this branch is too important
  // to ship unverified.
  if (import.meta.env.DEV && new URLSearchParams(window.location.search).has('reducedMotion')) {
    return true
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function useScrollProgress(waypoints: Waypoint[] = WAYPOINTS): ScrollController {
  // Read once, before any ref is created, so nothing dereferences a ref during
  // render. The value is re-checked inside the effect anyway.
  const initialReduced = prefersReducedMotion()
  const reduced = useRef(initialReduced)
  const state = useRef<ScrollState>({
    progress: 0,
    activeIndex: 0,
    segmentIndex: 0,
    local: 0,
    active: waypoints[0],
    reducedMotion: initialReduced,
  })
  const lenisRef = useRef<Lenis | null>(null)

  useEffect(() => {
    const reduce = prefersReducedMotion()
    reduced.current = reduce
    state.current.reducedMotion = reduce

    // Reduced motion: no smoothing at all. Lenis still runs so that
    // scrollToWaypoint works and the page stays fully reachable, but wheel and
    // touch input pass straight through to native scrolling.
    const lenis = new Lenis({
      autoRaf: false,
      smoothWheel: !reduce,
      lerp: reduce ? 1 : 0.1,
      // Never intercept touch: Lenis fighting native momentum on iOS is the
      // classic "scroll feels broken on mobile" bug.
      syncTouch: false,
      touchMultiplier: 1.6,
    })
    lenisRef.current = lenis

    const onScroll = () => ScrollTrigger.update()
    lenis.on('scroll', onScroll)

    const tick = (time: number) => lenis.raf(time * 1000)
    gsap.ticker.add(tick)
    // Without this, GSAP clamps large deltas after a tab is backgrounded and
    // the scrubbed timeline lurches on return.
    gsap.ticker.lagSmoothing(0)

    // A single ScrollTrigger measuring the document. Everything else derives
    // from this one number.
    const trigger = ScrollTrigger.create({
      trigger: document.documentElement,
      start: 0,
      end: () => ScrollTrigger.maxScroll(window),
      scrub: true,
      onUpdate: (self) => {
        const seg = resolveSegment(self.progress, waypoints)
        const s = state.current
        s.progress = self.progress
        s.segmentIndex = seg.index
        s.local = seg.local
        s.activeIndex = seg.activeIndex
        s.active = seg.active
        
        if (seg.active.finish) {
          sceneStore.setFinish(seg.active.finish)
        }
      },
    })

    // Recompute on resize; page height is viewport-derived.
    const onResize = () => ScrollTrigger.refresh()
    window.addEventListener('resize', onResize)

    // Dev-only handles for leak checking — these are the app's real module
    // instances, which a dynamic import from the console would not give you.
    if (import.meta.env.DEV) {
      const w = window as unknown as Record<string, unknown>
      w.__ST = ScrollTrigger
      w.__gsap = gsap
    }

    return () => {
      window.removeEventListener('resize', onResize)
      lenis.off('scroll', onScroll)
      gsap.ticker.remove(tick)
      trigger.kill()
      lenis.destroy()
      lenisRef.current = null
    }
  }, [waypoints])

  const scrollToWaypoint = (index: number, immediate = false) => {
    const wp = waypoints[Math.max(0, Math.min(waypoints.length - 1, index))]
    const max = ScrollTrigger.maxScroll(window)
    lenisRef.current?.scrollTo(wp.progress * max, {
      immediate: immediate || reduced.current,
      duration: 1.1,
    })
  }

  return { state, scrollToWaypoint, lenis: lenisRef }
}
