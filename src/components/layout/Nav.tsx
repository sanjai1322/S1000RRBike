import { useEffect, useRef } from 'react'
import type { ScrollController } from '../../scroll/useScrollProgress'
import './Nav.css'

const LABELS: Record<string, string> = {
  intro: 'Intro',
  specifications: 'Specifications',
  design: 'Design',
  technology: 'Technology',
  performance: 'Performance',
  interactive: 'Interactive',
  final: 'Final',
}

interface NavProps {
  scroll: ScrollController
}

export function Nav({ scroll }: NavProps) {
  const chapterRef = useRef<HTMLSpanElement>(null)
  const pctRef = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    let raf = 0
    const loop = () => {
      const s = scroll.state.current
      if (chapterRef.current) {
        const label = LABELS[s.active.id] ?? s.active.id
        const text = `${String(s.activeIndex + 1).padStart(2, '0')} / 07 — ${label.toUpperCase()}`
        if (chapterRef.current.textContent !== text) chapterRef.current.textContent = text
      }
      if (pctRef.current) {
        const text = `${Math.round(s.progress * 100)}%`
        if (pctRef.current.textContent !== text) pctRef.current.textContent = text
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [scroll])

  return (
    <header className="nav">
      <a href="#chapter-intro" className="nav__mark" onClick={(e) => {
        e.preventDefault()
        scroll.scrollToWaypoint(0)
      }}>
        <span className="nav__bmw">BMW</span>
        <div className="nav__m-logo">
          <span className="nav__m-stripe nav__m-stripe--light-blue"></span>
          <span className="nav__m-stripe nav__m-stripe--dark-blue"></span>
          <span className="nav__m-stripe nav__m-stripe--red"></span>
          <span className="nav__m-letter">M</span>
        </div>
        <span className="nav__mark-sub">1000 RR</span>
      </a>
      <div className="nav__readout" aria-hidden="true">
        <span ref={chapterRef}>01 / 07 — INTRO</span>
        <span className="nav__pct" ref={pctRef}>
          0%
        </span>
      </div>
    </header>
  )
}
