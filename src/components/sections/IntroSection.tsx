import { useRef } from 'react'
import { useRevealTimeline } from '../../motion/useRevealTimeline'
import type { ScrollController } from '../../scroll/useScrollProgress'
import './Sections.css'
import './IntroSection.css'

interface IntroSectionProps {
  scroll: ScrollController
}

export function IntroSection({ scroll }: IntroSectionProps) {
  const ref = useRef<HTMLElement>(null)
  useRevealTimeline(ref, { reducedMotion: scroll.state.current.reducedMotion, start: 'top 95%' })

  return (
    <section id="chapter-intro" className="chapter chapter--intro" ref={ref} data-waypoint="intro">
      <div className="intro__hero">
        <h1 className="intro__title" aria-label="S 1000 RR">
          <span className="chapter__reveal-wrap">
            <span className="intro__title-line" data-reveal="line">
              S 1000<br />RR
            </span>
          </span>
        </h1>

        <p className="intro__statement">
          <span className="chapter__reveal-wrap">
            <span data-reveal="line">Zero compromise. Every millimetre engineered.</span>
          </span>
        </p>
      </div>
    </section>
  )
}
