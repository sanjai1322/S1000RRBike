import { useEffect, useRef } from 'react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import type { ScrollController } from '../../scroll/useScrollProgress'
import './Sections.css'
import './PerformanceSection.css'

gsap.registerPlugin(ScrollTrigger)

interface PerformanceSectionProps {
  scroll: ScrollController
}

export function PerformanceSection({ scroll }: PerformanceSectionProps) {
  const rootRef = useRef<HTMLElement>(null)
  const headlineRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const root = rootRef.current
    const headline = headlineRef.current
    if (!root || !headline) return
    const reduced = scroll.state.current.reducedMotion

    const ctx = gsap.context(() => {
      if (reduced) {
        gsap.set(headline, { autoAlpha: 1, scale: 1, y: 0 })
        return
      }

      gsap.set(headline, { autoAlpha: 0, scale: 0.94, y: 40 })

      gsap
        .timeline({
          scrollTrigger: {
            trigger: root,
            start: 'top 65%',
            end: 'bottom 35%',
            scrub: 0.6,
          },
        })
        .to(headline, { autoAlpha: 1, scale: 1, y: 0, duration: 0.34, ease: 'power2.inOut' })
        .to(headline, { autoAlpha: 1, scale: 1, y: 0, duration: 0.34 })
        .to(headline, { autoAlpha: 0, scale: 1.04, y: -30, duration: 0.32, ease: 'power1.inOut' })
    }, root)

    return () => ctx.revert()
  }, [scroll])

  return (
    <section
      id="chapter-performance"
      className="chapter chapter--performance"
      ref={rootRef}
      data-waypoint="performance"
    >
      <div className="performance__pin" ref={headlineRef}>
        <h2 className="performance__hero">212 HP</h2>
        <p className="performance__sub">Pure, unrestricted power.</p>
        <p className="performance__desc">
          Engineered to push limits.<br />
          Built to redefine them.
        </p>
      </div>
    </section>
  )
}
