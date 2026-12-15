import { INITIAL_LAYOUT, type RoomDef } from '@empresa/core';
import { useUiStore } from '../../bridge/ui-store.ts';
import { ROOM_FLOOR_COLOR } from '../../ui/theme/labels.ts';

const FLOOR_HEIGHT = 0.08;

export function Rooms() {
  return (
    <group>
      {/* Building base slab */}
      <mesh position={[0, -0.15, 0]} receiveShadow>
        <boxGeometry args={[INITIAL_LAYOUT.size.width + 1, 0.3, INITIAL_LAYOUT.size.depth + 1]} />
        <meshStandardMaterial color="#cfc3ae" />
      </mesh>
      {INITIAL_LAYOUT.rooms.map((room) => (
        <RoomFloor key={room.id} room={room} />
      ))}
    </group>
  );
}

function RoomFloor({ room }: { room: RoomDef }) {
  const selected = useUiStore((s) => s.selection?.kind === 'room' && s.selection.id === room.id);
  const hovered = useUiStore((s) => s.hoveredId === room.id);
  const { min, max } = room.bounds;
  const gap = 0.06; // thin seam between rooms reads like a model's floor joints
  const width = max.x - min.x - gap;
  const depth = max.z - min.z - gap;
  return (
    <mesh
      position={[(min.x + max.x) / 2, FLOOR_HEIGHT / 2, (min.z + max.z) / 2]}
      receiveShadow
      userData={{ entityId: room.id }}
      onClick={(e) => {
        e.stopPropagation();
        useUiStore.getState().select({ kind: 'room', id: room.id });
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        useUiStore.getState().hover(room.id);
      }}
      onPointerOut={() => useUiStore.getState().hover(null)}
    >
      <boxGeometry args={[width, FLOOR_HEIGHT, depth]} />
      <meshStandardMaterial
        color={ROOM_FLOOR_COLOR[room.kind]}
        emissive={selected ? '#c8553d' : hovered ? '#ffffff' : '#000000'}
        emissiveIntensity={selected ? 0.18 : hovered ? 0.08 : 0}
      />
    </mesh>
  );
}
