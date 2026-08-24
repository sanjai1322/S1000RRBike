/**
 * ScrollHUD.tsx — dev-only scroll/camera readout.
 *
 * Updates by writing text into refs from a rAF loop rather than through React
 * state. A HUD that setState's at 60fps would re-render the scene tree and
 * re-key the <Environment> — the HUD would end up costing more than the scene
 * it is measuring.
 */

import { useEffect, useRef } from 'react'
import type { ScrollController } from '../../scroll/useScrollProgress'
import type { CameraReadout } from '../three/CameraRig'
import { WAYPOINTS } from '../../scroll/waypoints'
// `?inline` returns the compiled CSS as a STRING and does not add it to the
// stylesheet bundle. A plain `import './x.css'` is a side effect that survives
// JS tree-shaking, so the HUD's styles shipped in production even after the
// component itself was dropped — verified in the built output. Injected below,
// inside this dev-only module, so the rules go wherever the module goes.
import hudCss from '../../debug/ScrollHUD.css?inline'

interface ScrollHUDProps {
  scroll: ScrollController
  readout: React.RefObject<CameraReadout | null>
}

const fmt = (n: number, dp = 2) => n.toFixed(dp)
const vec = (v: [number, number, number]) => `${fmt(v[0])} ${fmt(v[1])} ${fmt(v[2])}`

export function ScrollHUD({ scroll, readout }: ScrollHUDProps) {
  const rows = useRef<Record<string, HTMLSpanElement | null>>({})
  const bar = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const style = document.createElement('style')
    style.dataset.debugHud = 'true'
    style.textContent = hudCss
    document.head.appendChild(style)
    return () => style.remove()
  }, [])

  useEffect(() => {
    let raf = 0
    let frames = 0
    let acc = 0
    let last = performance.now()
    let fps = 0

    const loop = () => {
      const now = performance.now()
      const dt = (now - last) / 1000
      last = now
      frames += 1
      acc += dt
      if (acc >= 0.5) {
        fps = frames / acc
        frames = 0
        acc = 0
      }

      const s = scroll.state.current
      const r = readout.current
      const set = (key: string, value: string) => {
        const el = rows.current[key]
        if (el && el.textContent !== value) el.textContent = value
      }

      set('progress', fmt(s.progress, 4))
      set('waypoint', `${s.activeIndex.toString().padStart(2, '0')} ${s.active.id}`)
      set('segment', `${s.segmentIndex}→${Math.min(s.segmentIndex + 1, WAYPOINTS.length - 1)}`)
      set('local', fmt(s.local, 3))
      set('fps', fmt(fps, 1))
      set('mode', s.reducedMotion ? 'reduced-motion' : r?.interactive ? 'INTERACTIVE' : 'scroll')
      if (r) {
        set('pos', vec(r.position))
        set('target', vec(r.target))
        set('fov', fmt(r.fov, 1))
      }
      if (bar.current) bar.current.style.transform = `scaleX(${s.progress})`

      raf = requestAnimationFrame(loop)
    }

    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [scroll, readout])

  const row = (key: string, label: string) => (
    <div className="hud__row" key={key}>
      <span className="hud__k">{label}</span>
      <span
        className="hud__v"
        ref={(el) => {
          rows.current[key] = el
        }}
      >
        —
      </span>
    </div>
  )

  return (
    <div className="hud">
      <div className="hud__bar">
        <div className="hud__barfill" ref={bar} />
      </div>
      {row('progress', 'progress')}
      {row('waypoint', 'waypoint')}
      {row('segment', 'segment')}
      {row('local', 'local')}
      {row('mode', 'mode')}
      {row('pos', 'cam pos')}
      {row('target', 'target')}
      {row('fov', 'fov')}
      {row('fps', 'fps')}
    </div>
  )
}
