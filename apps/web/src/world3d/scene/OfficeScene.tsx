import { Canvas } from '@react-three/fiber';
import { useUiStore } from '../../bridge/ui-store.ts';
import { CameraRig } from '../camera/CameraRig.tsx';
import { Employees } from '../characters/Employees.tsx';
import { Rooms } from '../environments/Rooms.tsx';
import { Furniture } from '../objects/Furniture.tsx';
import { Lights } from './Lights.tsx';

/** Root of the 3D view. Renders engine state; never mutates business state directly. */
export function OfficeScene() {
  return (
    <Canvas
      // three r18x removed PCFSoftShadowMap; 'percentage' = PCFShadowMap (no fallback warning).
      shadows="percentage"
      dpr={[1, 2]}
      camera={{ position: [24, 26, 28], fov: 30, near: 0.5, far: 300 }}
      onPointerMissed={() => useUiStore.getState().select(null)}
    >
      <color attach="background" args={['#f4efe6']} />
      <Lights />
      <Rooms />
      <Furniture />
      <Employees />
      <CameraRig />
    </Canvas>
  );
}
