import { Nav } from '../layout/Nav'
import { Cursor } from '../layout/Cursor'
import { Scrim } from '../layout/Scrim'
import { InspectPanel } from '../layout/InspectPanel'
import { TelemetryHUD } from '../hud/TelemetryHUD'
import { IntroSection } from './IntroSection'
import { SpecificationsSection } from './SpecificationsSection'
import { DesignSection } from './DesignSection'
import { TechnologySection } from './TechnologySection'
import { PerformanceSection } from './PerformanceSection'
import { InteractiveSection } from './InteractiveSection'
import { FinalSection } from './FinalSection'
import type { ScrollController } from '../../scroll/useScrollProgress'
import type { InteractionBridge } from '../../state/interactionBridge'
import type { LapController } from '../../telemetry/useLapState'

interface ChaptersProps {
  scroll: ScrollController
  bridge: InteractionBridge
  lap: LapController
}

export function Chapters({ scroll, bridge, lap }: ChaptersProps) {
  return (
    <>
      <Scrim scroll={scroll} />
      <Cursor />
      <Nav scroll={scroll} />
      <TelemetryHUD lap={lap} />
      <InspectPanel bridge={bridge} scroll={scroll} />

      <main className="scroll-track">
        <IntroSection scroll={scroll} />
        <SpecificationsSection scroll={scroll} />
        <DesignSection scroll={scroll} />
        <TechnologySection scroll={scroll} />
        <PerformanceSection scroll={scroll} />
        <InteractiveSection scroll={scroll} bridge={bridge} />
        <FinalSection scroll={scroll} />
      </main>
    </>
  )
}
