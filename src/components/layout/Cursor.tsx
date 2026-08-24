/**
 * Cursor.tsx — custom minimal cursor, desktop only.
 *
 * Disabled entirely on coarse pointers (touch) via matchMedia — a custom
 * cursor on a touch device is meaningless and the elements it would add are
 * pure waste. Position is applied via `transform` on a rAF loop, not React
 * state, so mouse movement never triggers a re-render.
 *
 * "Magnetic" state: any element with `data-cursor="hover"` (nav links, rail
 * items, the CTA) expands the ring on hover. The CTA itself additionally uses
 * <MagneticButton> for the pull-toward-cursor effect — this component only
 * handles the ring's own appearance.
 */

import { useEffect, useRef, useState } from 'react'
import './Cursor.css'

export function Cursor() {
  const dotRef = useRef<HTMLDivElement>(null)
  // Lazy initial state, not setState-in-effect: matchMedia is a synchronous
  // browser API and the pointer type does not change within a session, so
  // reading it once at mount avoids a cascading second render.
  const [enabled] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(pointer: fine)').matches,
  )
  const [hovering, setHovering] = useState(false)

  useEffect(() => {
    if (!enabled) return

    // Hide the native cursor only once the custom one is confirmed mounted,
    // and only on fine-pointer devices — never on touch.
    document.documentElement.classList.add('custom-cursor')

    let x = window.innerWidth / 2
    let y = window.innerHeight / 2
    let raf = 0

    const onMove = (e: PointerEvent) => {
      x = e.clientX
      y = e.clientY
    }
    const onOver = (e: PointerEvent) => {
      const target = (e.target as HTMLElement)?.closest('[data-cursor="hover"]')
      setHovering(!!target)
    }

    const loop = () => {
      if (dotRef.current) {
        dotRef.current.style.transform = `translate3d(${x}px, ${y}px, 0)`
      }
      raf = requestAnimationFrame(loop)
    }

    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('pointerover', onOver, { passive: true })
    raf = requestAnimationFrame(loop)

    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerover', onOver)
      cancelAnimationFrame(raf)
      document.documentElement.classList.remove('custom-cursor')
    }
  }, [enabled])

  if (!enabled) return null

  return (
    <div
      className={`cursor ${hovering ? 'cursor--hover' : ''}`}
      ref={dotRef}
      aria-hidden="true"
    />
  )
}
