/**
 * Ground.tsx — reflective floor + contact shadows.
 *
 * Tuned toward wet-asphalt suggestion rather than mirror. A crisp reflection
 * reads as a tech demo; a murky, heavily blurred one reads as cinematic. The
 * reflection should be a hint of the machine, not a duplicate of it.
 *
 * The asset already has its ground offset baked in (manifest.groundOffsetApplied),
 * so the tyre contact patch sits at exactly Y=0 and the plane goes at Y=0 too.
 *
 * `look.ground.mode` picks the floor implementation — see LOOK_REPORT.md for
 * why both exist.
 */

import { ContactShadows, MeshReflectorMaterial } from '@react-three/drei'
import { useManifest } from '../../hooks/useManifest'
import type { LookConfig } from '../../config/look'

interface GroundProps {
  look: LookConfig
}

export function Ground({ look }: GroundProps) {
  const manifest = useManifest()
  const [cx, , cz] = manifest.bounds.center
  const g = look.ground

  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
        <planeGeometry args={[g.size, g.size]} />
        {g.mode === 'reflector' ? (
          <MeshReflectorMaterial
            resolution={g.resolution}
            blur={g.blur}
            mixBlur={g.mixBlur}
            mixStrength={g.mixStrength}
            roughness={g.roughness}
            metalness={g.metalness}
            color={g.color}
            // Depth-based fade: the reflection dies off with distance so there
            // is no visible horizon line, just a fall-off into pure black.
            depthScale={g.depthScale}
            minDepthThreshold={g.minDepthThreshold}
            maxDepthThreshold={g.maxDepthThreshold}
            depthToBlurRatioBias={g.distortion}
            reflectorOffset={g.reflectorOffset}
            envMapIntensity={g.envMapIntensity}
            mirror={g.mirror}
          />
        ) : (
          // Glossy black floor. No reflection render pass at all — the sheen
          // is the authored environment (the rim strips especially) reflecting
          // off a near-black dielectric, which is what actually sells "wet
          // tarmac" in a dark frame.
          <meshStandardMaterial
            color={g.color}
            roughness={g.roughness}
            metalness={g.metalness}
            envMapIntensity={g.envMapIntensity}
          />
        )}
      </mesh>

      {/* Contact shadows land under the tyres. Centred on the bike's bounds
          centre (not the world origin) so they track the model, and lifted a
          hair off Y=0 to avoid z-fighting with the floor. */}
      <ContactShadows
        position={[cx, look.contactShadow.y, cz]}
        opacity={look.contactShadow.opacity}
        scale={look.contactShadow.scale}
        blur={look.contactShadow.blur}
        far={look.contactShadow.far}
        resolution={look.contactShadow.resolution}
        color={look.contactShadow.color}
        // frames={1} raced the GLB load: the shadow pass ran before the bike
        // was in the scene, baking an empty map. A bounded count lets it settle
        // without paying for a scene depth pass + four blur passes every frame.
        frames={look.contactShadow.frames}
      />
    </group>
  )
}
