import { boundsCenter, INITIAL_LAYOUT, type RoomDef } from '@empresa/core';
import { memo } from 'react';
import { useUiStore } from '../../bridge/ui-store.ts';
import { ROOM_FLOOR_COLOR } from '../../ui/theme/labels.ts';
import { FLOOR_Y } from '../constants.ts';
import { FLOOR_LAYOUTS } from '../floors.ts';
import { GEO, material, PALETTE } from '../materials.ts';

export function Rooms() {
  const { width, depth } = INITIAL_LAYOUT.size;
  const floor = useUiStore((s) => s.floor);
  return (
    <group>
      {/* Table surface the model stands on */}
      <mesh
        geometry={GEO.box}
        material={material(PALETTE.ground)}
        scale={[140, 0.2, 140]}
        position={[0, -0.42, 0]}
        receiveShadow
      />
      {/* Building base slab */}
      <mesh
        geometry={GEO.box}
        material={material(PALETTE.slab)}
        scale={[width + 0.8, 0.32, depth + 0.8]}
        position={[0, -0.16, 0]}
        receiveShadow
        castShadow
      />
      {FLOOR_LAYOUTS[floor].rooms.map((room) => (
        <RoomFloor key={room.id} room={room} />
      ))}
    </group>
  );
}

const RoomFloor = memo(function RoomFloor({ room }: { room: RoomDef }) {
  const highlight = useUiStore((s) =>
    s.selection?.kind === 'room' && s.selection.id === room.id
      ? 'selected'
      : s.hoveredId === room.id
        ? 'hover'
        : 'none',
  );
  const { min, max } = room.bounds;
  const center = boundsCenter(room.bounds);
  const color = ROOM_FLOOR_COLOR[room.kind];
  return (
    <group>
      <mesh
        geometry={GEO.box}
        material={
          highlight === 'selected'
            ? material(color, PALETTE.accent, 0.22)
            : highlight === 'hover'
              ? material(color, '#ffffff', 0.12)
              : material(color)
        }
        scale={[max.x - min.x - 0.04, FLOOR_Y, max.z - min.z - 0.04]}
        position={[center.x, FLOOR_Y / 2, center.z]}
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
      />
    </group>
  );
});
