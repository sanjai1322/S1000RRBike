import { useEffect, useState } from 'react'
import { FINISHES } from '../../config/finishes'
import { sceneStore } from '../../store/sceneStore'

import './FinishSelector.css'

interface FinishSelectorProps {
  /** Distinguishes the two mounted instances for a11y ids. */
  idPrefix: string
}

export function FinishSelector({ idPrefix }: FinishSelectorProps) {
  const labelId = `${idPrefix}-finish-label`
  const [activeFinish, setActiveFinish] = useState(sceneStore.getSnapshot())

  useEffect(() => {
    const unsubscribe = sceneStore.subscribe((finish) => setActiveFinish(finish))
    return () => {
      unsubscribe()
    }
  }, [])

  return (
    <div className="finishes">
      <span className="finishes__label" id={labelId}>
        FINISH
      </span>
      <div className="finishes__list" role="radiogroup" aria-labelledby={labelId}>
        {FINISHES.map((f) => {
          const active = activeFinish === f.id
          return (
            <button
              key={f.id}
              type="button"
              role="radio"
              aria-checked={active}
              className={`finishes__item ${active ? 'finishes__item--active' : ''}`}
              onClick={() => sceneStore.setFinish(f.id)}
            >
              <span className="finishes__name">{f.label}</span>
              <span className="finishes__note">{f.note}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
