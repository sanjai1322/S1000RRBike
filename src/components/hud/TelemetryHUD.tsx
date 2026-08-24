import { useEffect, useRef } from 'react'
import { SIMULATED_LABEL } from '../../telemetry/lapTrace'
import { discCelsius } from '../../telemetry/brakeHeat'
import type { LapController } from '../../telemetry/useLapState'
import './TelemetryHUD.css'

interface TelemetryHUDProps {
  lap: LapController
  visible?: boolean
}

const GEAR_LABEL = (g: number) => (g <= 0 ? 'N' : String(g))

type ElementStore = React.RefObject<Record<string, HTMLElement | null>>
const collect =
  (store: ElementStore, key: string) =>
  (el: HTMLElement | null): void => {
    store.current[key] = el
  }

export function TelemetryHUD({ lap, visible = true }: TelemetryHUDProps) {
  const values = useRef<Record<string, HTMLElement | null>>({})
  const bars = useRef<Record<string, HTMLElement | null>>({})

  useEffect(() => {
    let raf = 0

    const setText = (key: string, text: string) => {
      const el = values.current[key]
      if (el && el.textContent !== text) el.textContent = text
    }
    const setBar = (key: string, v: number) => {
      const el = bars.current[key]
      if (!el) return
      const next = `scaleX(${Math.max(0, Math.min(1, v)).toFixed(3)})`
      if (el.style.transform !== next) el.style.transform = next
    }

    const loop = () => {
      const s = lap.state.current

      setText('speed', Math.round(s.speedKph).toString().padStart(3, '0'))
      setText('gear', GEAR_LABEL(s.gear))
      setText('rpm', Math.round(s.rpm).toLocaleString('en-GB'))
      setText('throttle', `${Math.round(s.throttle01 * 100)}`.padStart(3, '0'))
      setText('brake', `${Math.round(s.brake01 * 100)}`.padStart(3, '0'))
      setText('lean', `${s.leanDeg >= 0 ? '' : '−'}${Math.abs(s.leanDeg).toFixed(1)}`)
      setText('discF', Math.round(discCelsius(s.frontDiscTemp)).toString())
      setText('discR', Math.round(discCelsius(s.rearDiscTemp)).toString())

      setBar('throttle', s.throttle01)
      setBar('brake', s.brake01)
      setBar('lean', Math.abs(s.leanDeg) / 54)
      setBar('discF', s.frontDiscTemp)
      setBar('discR', s.rearDiscTemp)

      raf = requestAnimationFrame(loop)
    }

    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [lap])

  const row = (key: string, label: string, unit: string, meter = true) => (
    <div className="telem__row" key={key}>
      <div className="telem__row-top">
        <span className="telem__label">{label}</span>
        <span className="telem__value">
          <span className="telem__num" ref={collect(values, key)}>
            —
          </span>
          <span className="telem__unit">{unit}</span>
        </span>
      </div>
      {meter ? (
        <div className="telem__meter">
          <div className="telem__fill" ref={collect(bars, key)}></div>
        </div>
      ) : (
        <div className="telem__meter telem__meter--empty"></div>
      )}
    </div>
  )

  return (
    <aside
      className={`telem ${visible ? '' : 'telem--hidden'}`}
      aria-label="Simulated lap telemetry"
    >
      <div className="telem__head">
        <span className="telem__sim">{SIMULATED_LABEL}</span>
        <span className="telem__sim-note">Not recorded data</span>
      </div>

      <div className="telem__primary">
        <span className="telem__speed" ref={collect(values, 'speed')}>
          —
        </span>
        <span className="telem__speed-unit">km/h</span>
        <span className="telem__gear-wrap">
          <span className="telem__gear" ref={collect(values, 'gear')}>
            —
          </span>
          <span className="telem__gear-label">gear</span>
        </span>
      </div>

      <div className="telem__rows">
        {row('rpm', 'rpm', '', false)}
        {row('throttle', 'throttle', '%')}
        {row('brake', 'brake', '%')}
        {row('lean', 'lean', '°')}
        {row('discF', 'disc f', '°C')}
        {row('discR', 'disc r', '°C')}
      </div>
    </aside>
  )
}
