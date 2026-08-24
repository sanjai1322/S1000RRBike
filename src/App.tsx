import { Scene } from './components/three/Scene'
import { Chapters } from './components/sections/Chapters'
import { useScrollProgress } from './scroll/useScrollProgress'
import { useInteractionBridge } from './state/interactionBridge'
import { useLapState } from './telemetry/useLapState'
import './App.css'

/**
 * `useScrollProgress()` and `useInteractionBridge()` are each called exactly
 * ONCE, here, at the top of the tree. Both `<Scene>` (which owns the WebGL
 * layer) and `<Chapters>` (the HTML content layer) read from the same
 * instances — calling either hook a second time anywhere else would create a
 * second Lenis instance / a second piece of bridge state, which is exactly
 * the kind of duplicate-loop bug the scroll architecture exists to avoid.
 *
 * The <Canvas> lives in <Scene>, is position:fixed behind the chapters at
 * z-index 0, and mounts exactly once for the life of the page — verified in
 * CONTENT_REPORT.md. <Chapters> is plain HTML scrolling above it at z-index
 * 10+ with transparent backgrounds; it never imports from
 * `src/components/three/`.
 */
function App() {
  const scroll = useScrollProgress()
  const bridge = useInteractionBridge()
  // The third hook owned once here, for the same reason as the other two: the
  // machine rig writes lap state and the telemetry HUD reads it, and a second
  // instance would give them two different machines. See useLapState.ts.
  const lap = useLapState()

  return (
    <>
      <Scene scroll={scroll} bridge={bridge} lap={lap} />
      <div className="orbit-crosshair">+</div>
      <Chapters scroll={scroll} bridge={bridge} lap={lap} />
    </>
  )
}

export default App
