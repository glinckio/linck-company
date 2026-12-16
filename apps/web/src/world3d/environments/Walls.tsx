import { useMemo } from 'react';
import { useUiStore } from '../../bridge/ui-store.ts';
import { EXTERIOR_WALL_HEIGHT, FLOOR_Y, WALL_HEIGHT, WALL_THICKNESS } from '../constants.ts';
import { FLOOR_LAYOUTS } from '../floors.ts';
import { GEO, material, PALETTE } from '../materials.ts';
import { computeWalls } from './walls.ts';

/** Low "cutaway" walls with a darker cap: reads like an architectural model from above. */
export function Walls() {
  const floor = useUiStore((s) => s.floor);
  const segments = useMemo(() => computeWalls(FLOOR_LAYOUTS[floor]), [floor]);
  return (
    <group>
      {segments.map((s) => {
        const length = s.to - s.from + (s.exterior ? WALL_THICKNESS : 0);
        const mid = (s.from + s.to) / 2;
        const h = s.exterior ? EXTERIOR_WALL_HEIGHT : WALL_HEIGHT;
        const [x, z] = s.axis === 'x' ? [mid, s.line] : [s.line, mid];
        const [sx, sz] = s.axis === 'x' ? [length, WALL_THICKNESS] : [WALL_THICKNESS, length];
        return (
          <group key={`${s.axis}${s.line}:${s.from}`} position={[x, FLOOR_Y, z]}>
            <mesh
              geometry={GEO.box}
              material={material(s.exterior ? PALETTE.wallExterior : PALETTE.wall)}
              scale={[sx, h, sz]}
              position={[0, h / 2, 0]}
              castShadow
              receiveShadow
            />
            <mesh
              geometry={GEO.box}
              material={material(PALETTE.wallCap)}
              scale={[sx + 0.02, 0.04, sz + 0.02]}
              position={[0, h + 0.02, 0]}
            />
          </group>
        );
      })}
    </group>
  );
}
