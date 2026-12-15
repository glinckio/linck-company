import { INITIAL_LAYOUT, type ObjectKind, type WorldObjectDef } from '@empresa/core';

/**
 * PLACEHOLDER furniture (Phase 0): simple boxes so seats and desks are readable.
 * Phase 1 replaces this with a kind → component registry and styled low-poly pieces.
 */
const SIZE: Partial<Record<ObjectKind, [w: number, h: number, d: number, color: string]>> = {
  DESK: [1.5, 0.75, 0.8, '#b98b5e'],
  RECEPTION_COUNTER: [2.4, 1.05, 0.8, '#8c6a4f'],
  MEETING_TABLE: [4, 0.75, 1.6, '#a77b52'],
  SMALL_TABLE: [1, 0.75, 1, '#a77b52'],
  CHAIR: [0.5, 0.45, 0.5, '#4a4540'],
  SOFA: [2, 0.6, 0.9, '#6f8f7a'],
  MONITOR: [0.6, 0.4, 0.05, '#222222'],
  COFFEE_MACHINE: [0.6, 1.2, 0.5, '#3b3b3b'],
  BOOKSHELF: [1.8, 2, 0.4, '#8c6a4f'],
  WHITEBOARD: [2.4, 1.3, 0.08, '#f7f7f2'],
  TV: [1.8, 1, 0.08, '#1f1f1f'],
  PLANT: [0.5, 1.1, 0.5, '#5f8f4e'],
};

const ELEVATION: Partial<Record<ObjectKind, number>> = { MONITOR: 0.75, WHITEBOARD: 0.8, TV: 0.9 };

export function Furniture() {
  return (
    <group>
      {INITIAL_LAYOUT.objects.map((o) => (
        <Piece key={o.id} object={o} />
      ))}
    </group>
  );
}

function Piece({ object }: { object: WorldObjectDef }) {
  const spec = SIZE[object.kind];
  if (!spec) return null;
  const [w, h, d, color] = spec;
  const y = (ELEVATION[object.kind] ?? 0.08) + h / 2;
  return (
    <mesh
      position={[object.position.x, y, object.position.z]}
      rotation={[0, object.rotation, 0]}
      castShadow
      receiveShadow
      userData={{ entityId: object.id }}
    >
      <boxGeometry args={[w, h, d]} />
      <meshStandardMaterial color={color} />
    </mesh>
  );
}
