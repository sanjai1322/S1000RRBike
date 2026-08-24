/**
 * useRevealTimeline.ts — shared scroll-triggered entrance for chapter type.
 *
 * Same cleanup discipline as useCameraRig.ts: everything is built inside
 * `gsap.context()`, scoped to the section's own root element, and reverted on
 * unmount — so a leaked ScrollTrigger from a chapter never survives past its
 * section (the same failure mode the camera rig's report warned about: a
 * scene that stutters mysteriously after a hot reload).
 *
 * Each section is its OWN ScrollTrigger trigger element — this file does not
 * read global waypoint progress numbers. A chapter's reveal fires when that
 * chapter's own DOM enters the viewport, which stays correct regardless of
 * exactly how waypoints.ts times the camera, and never duplicates a camera
 * value in content code.
 *
 * Two data attributes, applied by section components:
 *   data-reveal="line"    — mask reveal: overflow-hidden wrapper required
 *                            around the element (translateY child reveal).
 *   data-reveal="stagger"  — a group whose children animate in staggered.
 *
 * Eases match waypoints.ts's own vocabulary (power1.inOut / power2.inOut) so
 * type motion reads as the same machine as the camera — heavy and controlled,
 * not a generic fade.
 *
 * PRESENCE IS NOT HERE. Which chapter is legible is scheduled globally by
 * <Scrim>, from waypoint progress, alongside the scrim geometry — the two are
 * the same schedule seen from opposite sides, and owning them separately is
 * how they drifted apart before. This hook only handles a chapter's own
 * entrance.
 */

import { useEffect } from 'react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

gsap.registerPlugin(ScrollTrigger)

export interface RevealOptions {
  /** From the shared scroll controller — same source the camera rig uses. */
  reducedMotion: boolean
  /** ScrollTrigger start position for the section's own trigger. */
  start?: string
  /** Re-plays the reveal every time the section re-enters, instead of once. */
  repeat?: boolean
}

export function useRevealTimeline(
  containerRef: React.RefObject<HTMLElement | null>,
  { reducedMotion, start = 'top 78%', repeat = false }: RevealOptions,
): void {
  useEffect(() => {
    const root = containerRef.current
    if (!root) return

    const ctx = gsap.context(() => {
      const lines = gsap.utils.toArray<HTMLElement>('[data-reveal="line"]', root)
      const staggerGroups = gsap.utils.toArray<HTMLElement>('[data-reveal="stagger"]', root)

      if (reducedMotion) {
        // Snap straight to the end state — no motion, fully readable.
        // Presence is handled by <Scrim>, which holds every chapter at full
        // opacity under reduced motion for the same reason.
        gsap.set(lines, { clearProps: 'transform' })
        for (const group of staggerGroups) {
          gsap.set(group.children, { clearProps: 'transform,opacity' })
        }
        return
      }

      // Mask reveals. The wrapper clips; the child translates up from below
      // it. `yPercent` is a transform, so nothing here triggers layout.
      gsap.set(lines, { yPercent: 108 })
      for (const group of staggerGroups) {
        gsap.set(group.children, { yPercent: 24, autoAlpha: 0 })
      }

      const tl = gsap.timeline({
        scrollTrigger: {
          trigger: root,
          start,
          toggleActions: repeat ? 'restart none restart none' : 'play none none none',
        },
        // will-change is applied for the duration of the tween and removed
        // after. Leaving it on permanently holds a compositor layer per line
        // for the life of the page, which is the usual way this optimisation
        // turns into a regression.
        onStart: () => {
          gsap.set([...lines, ...staggerGroups.flatMap((g) => [...g.children])], {
            willChange: 'transform, opacity',
          })
        },
        onComplete: () => {
          gsap.set([...lines, ...staggerGroups.flatMap((g) => [...g.children])], {
            willChange: 'auto',
          })
        },
      })

      if (lines.length) {
        /**
         * MECHANICAL EASING, matched to the camera.
         *
         * `power3.out` is the closest match in feel to the rig's damped
         * approach: a hard start that decelerates into position, like mass
         * arriving rather than a value being interpolated. The camera's own
         * segments use power2.inOut between waypoints and are damped on top,
         * so type that eases the same way reads as the same machine.
         *
         * The stagger is NOT uniform. `each` with a slight ease front-loads
         * the first lines and lets the tail catch up, so a three-line block
         * arrives as one gesture instead of a metronome.
         */
        tl.to(lines, {
          yPercent: 0,
          duration: 1.05,
          ease: 'power3.out',
          stagger: { each: 0.085, ease: 'power1.in' },
        })
      }

      for (const group of staggerGroups) {
        tl.to(
          group.children,
          {
            yPercent: 0,
            autoAlpha: 1,
            duration: 0.75,
            ease: 'power2.out',
            // Supporting detail arrives faster and tighter than the headline
            // it hangs off — a deliberate hierarchy in time, not just in size.
            stagger: { each: 0.055, from: 'start' },
          },
          // Overlaps the tail of the line reveal rather than queueing after
          // it, so the block reads as one arrival with internal structure.
          lines.length ? '-=0.62' : 0,
        )
      }
    }, root)

    return () => ctx.revert()
  }, [containerRef, reducedMotion, start, repeat])
}
