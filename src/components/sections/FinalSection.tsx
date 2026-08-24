import { useRef } from 'react'
import { useRevealTimeline } from '../../motion/useRevealTimeline'
import type { ScrollController } from '../../scroll/useScrollProgress'
import './Sections.css'
import './FinalSection.css'

interface FinalSectionProps {
  scroll: ScrollController
}

export function FinalSection({ scroll }: FinalSectionProps) {
  const ref = useRef<HTMLElement>(null)
  useRevealTimeline(ref, { reducedMotion: scroll.state.current.reducedMotion })

  return (
    <section id="chapter-final" className="chapter chapter--final" ref={ref} data-waypoint="final">
      <div className="chapter__body chapter__body--final">
        <div className="final__content">
          <span className="chapter__reveal-wrap">
            <span className="final__wordmark-maker" data-reveal="line">BMW</span>
          </span>
          <h2 className="final__wordmark" aria-label="BMW S 1000 RR">
            <span className="chapter__reveal-wrap" style={{ display: 'inline-flex', alignItems: 'center' }}>
              <span data-reveal="line" style={{ display: 'inline-flex', alignItems: 'center' }}>
                <div className="final__m-logo">
                  <span className="final__m-stripe final__m-stripe--light-blue"></span>
                  <span className="final__m-stripe final__m-stripe--dark-blue"></span>
                  <span className="final__m-stripe final__m-stripe--red"></span>
                  <span className="final__m-letter">S</span>
                </div>
                <span className="final__wordmark-model">1000 RR</span>
              </span>
            </span>
          </h2>

          <div className="final__cta">
            <span className="chapter__reveal-wrap">
              <span className="final__begin-text" data-reveal="line">Begin again.</span>
            </span>
          </div>
        </div>
      </div>

      <div className="final__bottom-center">
        <span className="final__scroll-hint" onClick={() => scroll.scrollToWaypoint(0)} style={{ cursor: 'pointer' }}>
          SCROLL TO BEGIN AGAIN
        </span>
      </div>

      <footer className="final__footer">
        <p className="final__footer-note">
          S 1000 RR IS A TRADEMARK OF BMW AG.<br/>
          THIS IS AN UNOFFICIAL DESIGN EXERCISE.
        </p>
      </footer>
    </section>
  )
}
