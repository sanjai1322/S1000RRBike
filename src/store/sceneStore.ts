import type { FinishId } from '../config/finishes'

type Listener = (finish: FinishId) => void

let activeFinish: FinishId = '01_red'
const listeners = new Set<Listener>()

export const sceneStore = {
  subscribe: (listener: Listener) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
  getSnapshot: () => activeFinish,
  setFinish: (finish: FinishId) => {
    if (activeFinish === finish) return
    activeFinish = finish
    listeners.forEach((l) => l(activeFinish))
  },
}
