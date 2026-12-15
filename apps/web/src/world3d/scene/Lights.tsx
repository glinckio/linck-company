/** Warm, soft "studio" light for a tabletop model. One shadow-casting light only. */
export function Lights() {
  return (
    <>
      <hemisphereLight args={['#eef4ff', '#3a4766', 1.6]} />
      <ambientLight intensity={0.15} />
      <directionalLight
        castShadow
        position={[-14, 26, 16]}
        intensity={2.4}
        color="#f4f8ff"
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
      <directionalLight position={[18, 10, -14]} intensity={0.45} color="#dbe6ff" />
    </>
  );
}
