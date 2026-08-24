import { useRef } from 'react'
import { useRevealTimeline } from '../../motion/useRevealTimeline'
import type { ScrollController } from '../../scroll/useScrollProgress'
import './Sections.css'
import './DesignSection.css'

interface DesignSectionProps {
  scroll: ScrollController
}

export function DesignSection({ scroll }: DesignSectionProps) {
  const ref = useRef<HTMLElement>(null)
  useRevealTimeline(ref, { reducedMotion: scroll.state.current.reducedMotion })

  return (
    <section id="chapter-design" className="chapter chapter--design" ref={ref} data-waypoint="design">
      <div className="design__content">
        <h2 className="design__heading" data-reveal="stagger">
          <span className="chapter__reveal-wrap">
            <span data-reveal="line">Shaped by air,</span>
          </span>
          <span className="chapter__reveal-wrap">
            <span data-reveal="line">cut in carbon.</span>
          </span>
        </h2>
        
        <p className="design__sub" data-reveal="stagger">
          <span className="chapter__reveal-wrap">
            <span data-reveal="line">Every surface is sculpted for speed.</span>
          </span>
          <span className="chapter__reveal-wrap">
            <span data-reveal="line">Form follows performance.</span>
          </span>
        </p>
      </div>
    </section>
  )
}
