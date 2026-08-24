/**
 * MagneticButton.tsx — the CTA's magnetic hover effect.
 *
 * The button translates toward the cursor within a capture radius and snaps
 * back on leave, using GSAP's own `power2.out`-family quickTo for a damped,
 * frame-rate-independent return (not a naive CSS transition, which would
 * jump if the mouse leaves mid-transition). Disabled outright on coarse
 * pointers — magnetism is a mouse-hover idea and has no touch equivalent.
 */

import { useEffect, useRef } from 'react'
import gsap from 'gsap'
import './MagneticButton.css'

interface MagneticButtonProps {
  children: React.ReactNode
  onClick?: () => void
  href?: string
  className?: string
}

export function MagneticButton({ children, onClick, href, className = '' }: MagneticButtonProps) {
  const ref = useRef<HTMLAnchorElement | HTMLButtonElement | null>(null)

  useEffect(() => {
    const el = ref.current as HTMLElement | null
    if (!el) return
    if (!window.matchMedia('(pointer: fine)').matches) return

    const xTo = gsap.quickTo(el, 'x', { duration: 0.55, ease: 'power3.out' })
    const yTo = gsap.quickTo(el, 'y', { duration: 0.55, ease: 'power3.out' })

    const onMove = (e: MouseEvent) => {
      const rect = el.getBoundingClientRect()
      const relX = e.clientX - (rect.left + rect.width / 2)
      const relY = e.clientY - (rect.top + rect.height / 2)
      xTo(relX * 0.35)
      yTo(relY * 0.35)
    }
    const onLeave = () => {
      xTo(0)
      yTo(0)
    }

    el.addEventListener('mousemove', onMove)
    el.addEventListener('mouseleave', onLeave)
    return () => {
      el.removeEventListener('mousemove', onMove)
      el.removeEventListener('mouseleave', onLeave)
    }
  }, [])

  const content = <span className="magnetic__inner">{children}</span>

  if (href) {
    return (
      <a
        ref={ref as React.RefObject<HTMLAnchorElement>}
        href={href}
        className={`magnetic ${className}`}
        data-cursor="hover"
      >
        {content}
      </a>
    )
  }

  return (
    <button
      ref={ref as React.RefObject<HTMLButtonElement>}
      type="button"
      onClick={onClick}
      className={`magnetic ${className}`}
      data-cursor="hover"
    >
      {content}
    </button>
  )
}
