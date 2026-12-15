export function Lights() {
  return (
    <>
      <hemisphereLight args={['#fff6e8', '#b9a990', 1.6]} />
      <directionalLight
        castShadow
        position={[14, 24, 10]}
        intensity={2.2}
        color="#fff1dc"
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-20}
        shadow-camera-right={20}
        shadow-camera-top={16}
        shadow-camera-bottom={-16}
        shadow-camera-near={1}
        shadow-camera-far={60}
        shadow-bias={-0.0005}
      />
    </>
  );
}
