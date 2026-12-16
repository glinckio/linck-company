import type { SceneLights } from '../../theme/themes.ts';

/** Soft "studio" light for a tabletop model, tinted by the theme. One shadow caster only. */
export function Lights({ lights: l }: { lights: SceneLights }) {
  return (
    <>
      <hemisphereLight args={[l.sky, l.ground, l.hemi]} />
      <ambientLight intensity={l.ambient} />
      <directionalLight
        castShadow
        position={[-14, 26, 16]}
        intensity={l.sunIntensity}
        color={l.sun}
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-22}
        shadow-camera-right={22}
        shadow-camera-top={18}
        shadow-camera-bottom={-18}
        shadow-camera-near={1}
        shadow-camera-far={70}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
      />
      {/* Cool rim light from the opposite side adds depth without extra shadows */}
      <directionalLight position={[18, 10, -14]} intensity={l.rimIntensity} color={l.rim} />
    </>
  );
}
