import { useEffect, useState } from 'react'
import { FinishSelector } from './FinishSelector'
import type { InteractionBridge } from '../../state/interactionBridge'
import type { ScrollController } from '../../scroll/useScrollProgress'
import './InspectPanel.css'

interface InspectPanelProps {
  bridge: InteractionBridge
  scroll?: ScrollController
}

export function InspectPanel({ bridge, scroll }: InspectPanelProps) {
  const { inspect, toggleInspect } = bridge
  const [isInteractive, setIsInteractive] = useState(false)

  useEffect(() => {
    if (!scroll) return
    let raf = 0
    const check = () => {
      const active = scroll.state.current.active.id
      setIsInteractive(active === 'interactive')
      raf = requestAnimationFrame(check)
    }
    raf = requestAnimationFrame(check)
    return () => cancelAnimationFrame(raf)
  }, [scroll])

  return (
    <>
      <button
        type="button"
        className={`inspect-toggle ${inspect ? 'inspect-toggle--on' : ''} ${isInteractive ? 'inspect-toggle--hidden' : ''}`}
        onClick={toggleInspect}
        aria-pressed={inspect}
      >
        <span className="inspect-toggle__label">{inspect ? 'EXIT INSPECT' : 'INSPECT'}</span>
        <span className="inspect-toggle__plus" aria-hidden="true">{inspect ? '−' : '+'}</span>
      </button>

      <div
        className={`inspect-panel ${inspect ? 'inspect-panel--open' : ''}`}
        aria-hidden={!inspect}
        inert={!inspect}
      >
        <div className="inspect-panel__head">
          <span className="inspect-panel__title">Free inspect</span>
          <span className="inspect-panel__hint">Drag to rotate · the lap is held level</span>
        </div>

        <FinishSelector idPrefix="inspect" />

        <button type="button" className="inspect-panel__reset" onClick={bridge.triggerReset}>
          Reset view
        </button>
      </div>
    </>
  )
}
