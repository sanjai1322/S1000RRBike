/**
 * Lighting.tsx — the light rig.
 *
 * Hand-authored <Environment> built from <Lightformer> children. No drei
 * preset is used as a light source: presets are why most WebGL vehicle scenes
 * look identical, and none of them are dark enough for this brief.
 *
 * Every light is placed by (azimuth, elevation, distance) around the bike's
 * bounds centre, with azimuth measured from the bike's FRONT direction taken
 * from manifest.frontAxis. Nothing here knows which way the bike physically
 * faces — flip frontAxis in the manifest and the whole rig follows.
 */

import { Environment, Lightformer } from '@react-three/drei'
import { useManifest } from '../../hooks/useManifest'
import { orbitPosition } from '../../config/look'
import type { LookConfig, Vec3 } from '../../config/look'

interface LightingProps {
  look: LookConfig
}

export function Lighting({ look }: LightingProps) {
  const manifest = useManifest()
  const centre = manifest.bounds.center as Vec3
  const front = manifest.frontAxis

  // Everything in the rig is positioned relative to where the camera sits, so
  // the key stays camera-left and the rims stay behind the subject no matter
  // where the camera is moved to.
  const camAz = look.camera.azimuthDeg

  const keyPos = orbitPosition(
    { azimuthDeg: look.key.azimuthDeg, elevationDeg: look.key.elevationDeg, distance: look.key.distance },
    centre,
    front,
    look.key.relativeToCamera ? camAz : 0,
  )

  // The two rim strips: the most important lights in the frame. They sit
  // behind the bike at ±offsetDeg from the camera and draw the hot edge line
  // that separates the machine from the black background.
  const rimPlacement = (sign: 1 | -1) => ({
    azimuthDeg: sign * look.rim.offsetDeg,
    elevationDeg: look.rim.elevationDeg,
    distance: look.rim.distance,
  })
  const rimAPos = orbitPosition(rimPlacement(1), centre, front, camAz)
  const rimBPos = orbitPosition(rimPlacement(-1), centre, front, camAz)

  const fillPos = orbitPosition(
    { azimuthDeg: look.fill.azimuthDeg, elevationDeg: look.fill.elevationDeg, distance: look.fill.distance },
    centre,
    front,
    camAz,
  )

  // Lightformers are aimed at the bike's centre, not the world origin, so the
  // rig stays aimed correctly if the model's bounds ever shift.
  const aim: Vec3 = [centre[0], centre[1], centre[2]]

  // In HDRI mode the preset fills the portal as a background at full strength
  // and would swamp the authored rig, so the rig is scaled down to keep it the
  // dominant shaping source rather than a competing one.
  const rigScale = look.reflection.mode === 'hdri' ? look.reflection.hdriRigScale : 1

  return (
    <Environment
      // `frames={1}` raced the Suspense boundary and intermittently captured
      // an all-black cubemap; `frames={Infinity}` fixed that but re-ran a full
      // 6-face PMREM convolution every frame (~80ms). A small bounded count
      // settles the capture then stops, and the `key` below re-runs it whenever
      // a light actually changes — correct and cheap.
      frames={look.env.frames}
      key={environmentSignature(look)}
      resolution={look.env.resolution}
      // Composed with the lightformer children: drei renders the preset as the
      // portal's background and the lightformers in front of it.
      preset={look.reflection.mode === 'hdri' ? (look.reflection.hdriPreset as never) : undefined}
      // Exposure is folded in here (and into emissive in Bike.tsx) because the
      // renderer is at NoToneMapping and gl.toneMappingExposure would do
      // nothing — see LookConfig.post.exposure.
      environmentIntensity={look.env.intensity * look.post.exposure}
    >
      {/* Base gradient: a very dim dome so the shadow side is not pure void.
          Deliberately near-black — most of this frame should be genuinely
          dark, not lifted grey. */}
      <mesh scale={100}>
        <sphereGeometry args={[1, 32, 16]} />
        <meshBasicMaterial color="#05060a" side={1 /* THREE.BackSide */} />
      </mesh>

      {/* Key — large soft rect, high and camera-left. Does the shaping. */}
      <Lightformer
        form="rect"
        intensity={look.key.intensity * rigScale}
        color={look.key.color}
        position={keyPos}
        scale={look.key.scale}
        target={aim}
      />

      {/* Rim / edge A — camera-left kicker. */}
      <Lightformer
        form="rect"
        intensity={look.rim.intensityA * rigScale}
        color={look.rim.colorA}
        position={rimAPos}
        scale={look.rim.scale}
        target={aim}
      />

      {/* Rim / edge B — camera-right kicker, slightly cooler and dimmer so the
          two edges are not symmetrical. */}
      <Lightformer
        form="rect"
        intensity={look.rim.intensityB * rigScale}
        color={look.rim.colorB}
        position={rimBPos}
        scale={look.rim.scale}
        target={aim}
      />

      {/* Fill — very dim, large, opposite the key. Just enough that the shadow
          side is readable rather than crushed. */}
      <Lightformer
        form="rect"
        intensity={look.fill.intensity * rigScale}
        color={look.fill.color}
        position={fillPos}
        scale={look.fill.scale}
        target={aim}
      />

      {/* Practical — upward bounce off the floor, motivated by the reflective
          ground. Sits just above Y=0 facing up. */}
      <Lightformer
        form="rect"
        intensity={look.bounce.intensity * rigScale}
        color={look.bounce.color}
        position={[centre[0], look.bounce.height, centre[2]]}
        rotation={[-Math.PI / 2, 0, 0]}
        scale={look.bounce.scale}
      />

      <ReflectionStructure look={look} centre={centre} front={front} />
    </Environment>
  )
}

/**
 * Reflection detail for the metals.
 *
 * The primary rig above still does all the shaping; nothing here is bright
 * enough to change the modelling of the form. These exist so that a polished
 * surface has something with structure to mirror — horizontal strips are what
 * produce the long streak highlights that read as "studio" on curved metal,
 * and the dark occluders stop the reflection being a uniform wash.
 */
function ReflectionStructure({
  look,
  centre,
  front,
}: {
  look: LookConfig
  centre: Vec3
  front: string
}) {
  const r = look.reflection
  if (r.mode !== 'strips') return null

  const strips: React.ReactElement[] = []
  const rows = Math.max(1, Math.round(r.stripRows))
  const perRow = Math.max(1, Math.round(r.stripsPerRow))

  for (let row = 0; row < rows; row++) {
    const t = rows === 1 ? 0.5 : row / (rows - 1)
    const elevation = r.stripElevationMin + (r.stripElevationMax - r.stripElevationMin) * t
    // Higher rows dim slightly, so the bank reads as a lit ceiling rather than
    // a uniform box.
    const intensity = r.stripIntensity * (1 - 0.35 * t)

    for (let i = 0; i < perRow; i++) {
      // Offset alternate rows so strips do not stack into vertical columns.
      const azimuth = (360 / perRow) * i + (row % 2 ? 360 / perRow / 2 : 0)
      const pos = orbitPosition(
        { azimuthDeg: azimuth, elevationDeg: elevation, distance: r.stripDistance },
        centre,
        front,
      )
      strips.push(
        <Lightformer
          key={`strip-${row}-${i}`}
          form="rect"
          intensity={intensity}
          color={r.stripColor}
          position={pos}
          scale={[r.stripLength, r.stripThickness]}
          target={[centre[0], centre[1], centre[2]]}
        />,
      )
    }
  }

  const occluders: React.ReactElement[] = []
  const occCount = Math.max(0, Math.round(r.occluderCount))
  for (let i = 0; i < occCount; i++) {
    const azimuth = 90 + (360 / Math.max(1, occCount)) * i
    const pos = orbitPosition(
      { azimuthDeg: azimuth, elevationDeg: 26, distance: r.occluderDistance },
      centre,
      front,
    )
    occluders.push(
      <Lightformer
        key={`occ-${i}`}
        form="rect"
        intensity={0}
        color="#000000"
        position={pos}
        scale={[r.occluderScale, r.occluderScale]}
        target={[centre[0], centre[1], centre[2]]}
      />,
    )
  }

  return (
    <group>
      {strips}
      {occluders}
      {/* Large soft gradient overhead — the thing a horizontal surface sees. */}
      <Lightformer
        form="rect"
        intensity={r.overheadIntensity}
        color={r.overheadColor}
        position={[centre[0], r.overheadHeight, centre[2]]}
        rotation={[Math.PI / 2, 0, 0]}
        scale={[r.overheadScale, r.overheadScale]}
      />
    </group>
  )
}

/**
 * Signature of everything the environment capture depends on. Used as a React
 * key so a bounded-frame Environment re-captures when a light is tuned.
 */
function environmentSignature(look: LookConfig): string {
  const { env, key, rim, fill, bounce, camera, post, reflection: r } = look
  return [
    env.intensity, env.resolution, env.frames, post.exposure,
    r.mode, r.stripRows, r.stripsPerRow, r.stripIntensity, r.stripLength, r.stripThickness,
    r.stripDistance, r.stripElevationMin, r.stripElevationMax, r.stripColor,
    r.overheadIntensity, r.overheadScale, r.overheadHeight, r.overheadColor,
    r.occluderCount, r.occluderScale, r.occluderDistance, r.hdriPreset, r.hdriRigScale,
    camera.azimuthDeg,
    key.azimuthDeg, key.elevationDeg, key.distance, key.intensity, key.color,
    key.scale.join(','), key.relativeToCamera,
    rim.offsetDeg, rim.elevationDeg, rim.distance, rim.intensityA, rim.intensityB,
    rim.colorA, rim.colorB, rim.scale.join(','),
    fill.azimuthDeg, fill.elevationDeg, fill.distance, fill.intensity, fill.color,
    fill.scale.join(','),
    bounce.height, bounce.intensity, bounce.color, bounce.scale.join(','),
  ].join('|')
}

/**
 * Optional visualiser: renders the lightformer footprints as visible geometry
 * so the rig can be seen from an orbiting camera while tuning. Development aid
 * only — off by default.
 */
export function LightformerGuides({ look }: LightingProps) {
  const manifest = useManifest()
  const centre = manifest.bounds.center as Vec3
  const front = manifest.frontAxis
  const camAz = look.camera.azimuthDeg

  const marks: Array<{ pos: Vec3; color: string; scale: [number, number] }> = [
    {
      pos: orbitPosition(
        { azimuthDeg: look.key.azimuthDeg, elevationDeg: look.key.elevationDeg, distance: look.key.distance },
        centre, front, look.key.relativeToCamera ? camAz : 0,
      ),
      color: look.key.color,
      scale: look.key.scale,
    },
    {
      pos: orbitPosition({ azimuthDeg: look.rim.offsetDeg, elevationDeg: look.rim.elevationDeg, distance: look.rim.distance }, centre, front, camAz),
      color: look.rim.colorA,
      scale: look.rim.scale,
    },
    {
      pos: orbitPosition({ azimuthDeg: -look.rim.offsetDeg, elevationDeg: look.rim.elevationDeg, distance: look.rim.distance }, centre, front, camAz),
      color: look.rim.colorB,
      scale: look.rim.scale,
    },
    {
      pos: orbitPosition({ azimuthDeg: look.fill.azimuthDeg, elevationDeg: look.fill.elevationDeg, distance: look.fill.distance }, centre, front, camAz),
      color: look.fill.color,
      scale: look.fill.scale,
    },
  ]

  return (
    <group>
      {marks.map((m, i) => (
        <mesh key={i} position={m.pos} onUpdate={(self) => self.lookAt(centre[0], centre[1], centre[2])}>
          <planeGeometry args={[m.scale[0], m.scale[1]]} />
          <meshBasicMaterial color={m.color} wireframe transparent opacity={0.5} />
        </mesh>
      ))}
    </group>
  )
}
