import { CameraControls } from '@react-three/drei';

/** Phase 0: basic orbit/zoom/pan with limits. Presets, focus and follow arrive in Phase 1. */
export function CameraRig() {
  return (
    <CameraControls
      makeDefault
      minDistance={10}
      maxDistance={80}
      minPolarAngle={0.3}
      maxPolarAngle={1.15}
    />
  );
}
