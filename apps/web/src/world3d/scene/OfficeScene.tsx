import { Canvas } from '@react-three/fiber';
import { useUiStore } from '../../bridge/ui-store.ts';
import { THEMES } from '../../theme/themes.ts';
import { CameraRig } from '../camera/CameraRig.tsx';
import { Employees } from '../characters/Employees.tsx';
import { DebugLayer } from '../debug/DebugLayer.tsx';
import { ThemeDecor } from '../decor/ThemeDecor.tsx';
import { Rooms } from '../environments/Rooms.tsx';
import { Walls } from '../environments/Walls.tsx';
import { LabelProjector } from '../labels/LabelProjector.tsx';
import { Furniture } from '../objects/Furniture.tsx';
import { Lights } from './Lights.tsx';

/** Root of the 3D view. Renders engine state; never mutates business state directly. */
export default function OfficeScene() {
  const themeId = useUiStore((s) => s.themeId);
  const theme = THEMES[themeId];
  // A call covers the office: stop drawing it meanwhile (ADR-0020).
  const inCall = useUiStore((s) => s.modal?.kind === 'call');
  return (
    <Canvas
      frameloop={inCall ? 'never' : 'always'}
      // three r18x removed PCFSoftShadowMap; 'percentage' = PCFShadowMap (no fallback warning).
      shadows="percentage"
      dpr={[1, 2]}
      onPointerMissed={() => useUiStore.getState().select(null)}
      onCreated={({ gl, scene }) => {
        if (import.meta.env.DEV) Object.assign(window, { __gl: gl, __scene: scene });
      }}
    >
      <color attach="background" args={[theme.background]} />
      <fog attach="fog" args={[theme.background, ...theme.fog]} />
      <Lights lights={theme.lights} />
      {/* Remounted per theme: every piece re-reads the live palette (theme/palette.ts). */}
      <group key={themeId}>
        <Rooms />
        <Walls />
        <Furniture />
      </group>
      <ThemeDecor />
      <Employees />
      <DebugLayer />
      <CameraRig />
      <LabelProjector />
    </Canvas>
  );
}
