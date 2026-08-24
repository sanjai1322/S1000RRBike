import { useRef } from 'react'
import { useRevealTimeline } from '../../motion/useRevealTimeline'
import type { ScrollController } from '../../scroll/useScrollProgress'
import './Sections.css'
import './SpecificationsSection.css'

interface SpecificationsSectionProps {
  scroll: ScrollController
}

const HEADLINE = [
  { value: '999', unit: 'cc', context: 'INLINE-FOUR' },
  { value: '212', unit: 'hp', context: '@ 14,500 RPM' },
  { value: '113', unit: 'Nm', context: '@ 11,000 RPM' },
  { value: '306', unit: 'km/h', context: 'TOP SPEED' },
  { value: '6', unit: 'spd', context: 'CHAIN DRIVE' },
]

export function SpecificationsSection({ scroll }: SpecificationsSectionProps) {
  const ref = useRef<HTMLElement>(null)
  useRevealTimeline(ref, { reducedMotion: scroll.state.current.reducedMotion })

  return (
    <section
      id="chapter-specifications"
      className="chapter chapter--specifications"
      ref={ref}
      data-waypoint="specifications"
    >
      <div className="spec__bottom">
        <dl className="spec__row" data-reveal="stagger">
          {HEADLINE.map((item) => (
            <div className="spec__item" key={item.value + item.unit}>
              <dt className="spec__value">
                <span className="spec__num">{item.value}</span>
                <span className="spec__unit">{item.unit}</span>
              </dt>
              <dd className="spec__context">{item.context}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  )
}
