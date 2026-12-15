import { Canvas } from '@react-three/fiber';
import { useUiStore } from '../../bridge/ui-store.ts';
import { CameraRig } from '../camera/CameraRig.tsx';
import { Employees } from '../characters/Employees.tsx';
import { DebugLayer } from '../debug/DebugLayer.tsx';
import { Rooms } from '../environments/Rooms.tsx';
import { Walls } from '../environments/Walls.tsx';
import { LabelProjector } from '../labels/LabelProjector.tsx';
import { Furniture } from '../objects/Furniture.tsx';
import { Lights } from './Lights.tsx';

/** Root of the 3D view. Renders engine state; never mutates business state directly. */
export default function OfficeScene() {
  return (
    <Canvas
      // three r18x removed PCFSoftShadowMap; 'percentage' = PCFShadowMap (no fallback warning).
      shadows="percentage"
      dpr={[1, 2]}
      onPointerMissed={() => useUiStore.getState().select(null)}
      onCreated={({ gl, scene }) => {
        if (import.meta.env.DEV) Object.assign(window, { __gl: gl, __scene: scene });
      }}
    >
      <color attach="background" args={['#efe8dc']} />
      <fog attach="fog" args={['#efe8dc', 120, 260]} />
      <Lights />
      <Rooms />
      <Walls />
      <Furniture />
      <Employees />
      <DebugLayer />
      <CameraRig />
      <LabelProjector />
    </Canvas>
  );
}
