import { useRef } from 'react'
import { useRevealTimeline } from '../../motion/useRevealTimeline'
import type { ScrollController } from '../../scroll/useScrollProgress'
import { FinishSelector } from '../layout/FinishSelector'
import type { InteractionBridge } from '../../state/interactionBridge'
import './Sections.css'
import './InteractiveSection.css'

interface InteractiveSectionProps {
  scroll: ScrollController
  bridge: InteractionBridge
}

export function InteractiveSection({ scroll, bridge }: InteractiveSectionProps) {
  const ref = useRef<HTMLElement>(null)
  useRevealTimeline(ref, { reducedMotion: scroll.state.current.reducedMotion })

  return (
    <section
      id="chapter-interactive"
      className="chapter chapter--interactive"
      ref={ref}
      data-waypoint="interactive"
    >
      <div className="interactive__left-col">
        <div className="interactive__header">
          <span className="chapter__reveal-wrap">
            <span className="interactive__eyebrow" data-reveal="line">
              06 / 07 — INTERACTIVE
            </span>
          </span>
          <h2 className="interactive__heading">
            <span className="chapter__reveal-wrap">
              <span data-reveal="line">Take the controls.</span>
            </span>
          </h2>
          <span className="chapter__reveal-wrap">
            <p className="interactive__hint" data-reveal="line">
              Click and drag the machine.
            </p>
          </span>
        </div>

        <div className="interactive__panel" data-reveal="stagger">
          <FinishSelector idPrefix="ch06" />

          <div className="interactive__controls">
            <button
              type="button"
              className="interactive__action"
              onClick={bridge.triggerReset}
            >
              RESET VIEW
            </button>

            <button
              type="button"
              className="interactive__action"
              onClick={() => {
                const canvas = document.querySelector('canvas')
                if (canvas) {
                  const url = canvas.toDataURL('image/png')
                  const a = document.createElement('a')
                  a.href = url
                  a.download = 'bmw-s1000rr.png'
                  a.click()
                }
              }}
            >
              EXPORT FRAME
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}
