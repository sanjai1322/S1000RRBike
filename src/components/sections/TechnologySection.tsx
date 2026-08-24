import { useRef } from 'react'
import { useRevealTimeline } from '../../motion/useRevealTimeline'
import type { ScrollController } from '../../scroll/useScrollProgress'
import './Sections.css'
import './TechnologySection.css'

interface TechnologySectionProps {
  scroll: ScrollController
}

const LEFT_SYSTEMS = [
  { title: 'DYNAMIC TRACTION CONTROL' },
  { title: 'RACE ABS' },
  { title: 'SHIFT ASSISTANT PRO', sub: 'Clutchless up/down shifts.' },
  { title: 'ENGINE BRAKE', sub: 'Triple-adjustable in Race Pro.' },
  { title: 'LAUNCH CONTROL' },
]

const RIGHT_SYSTEMS = [
  { title: 'WHEELIE CONTROL' },
  { title: 'HILL START CONTROL PRO' },
  { title: 'RIDING MODES', sub: 'Road · Rain · Dynamic · Race Pro' },
  { title: 'M GPS LAPTRIGGER', sub: 'Datalogger via cluster OBD' },
]

export function TechnologySection({ scroll }: TechnologySectionProps) {
  const ref = useRef<HTMLElement>(null)
  useRevealTimeline(ref, { reducedMotion: scroll.state.current.reducedMotion })

  return (
    <section
      id="chapter-technology"
      className="chapter chapter--technology"
      ref={ref}
      data-waypoint="technology"
    >
      <ol className="tech__rail tech__rail--left" data-reveal="stagger" aria-label="Electronics and rider aids">
        {LEFT_SYSTEMS.map((s, i) => (
          <li key={s.title} className="tech__item">
            <span className="tech__index">{String(i + 1).padStart(2, '0')}</span>
            <div className="tech__text">
              <span className="tech__title">{s.title}</span>
              {s.sub && <span className="tech__sub">{s.sub}</span>}
            </div>
          </li>
        ))}
      </ol>
      <ol className="tech__rail tech__rail--right" data-reveal="stagger" aria-label="Electronics and rider aids (continued)">
        {RIGHT_SYSTEMS.map((s, i) => (
          <li key={s.title} className="tech__item">
            <span className="tech__index">{String(i + 6).padStart(2, '0')}</span>
            <div className="tech__text">
              <span className="tech__title">{s.title}</span>
              {s.sub && <span className="tech__sub">{s.sub}</span>}
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}
