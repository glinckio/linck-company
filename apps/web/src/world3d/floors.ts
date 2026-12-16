import { type FloorDef, type FloorId, INITIAL_LAYOUT, type WorldLayout } from '@empresa/core';

/** Building floors, ground floor first. */
export const FLOORS: readonly FloorDef[] = [...INITIAL_LAYOUT.floors].sort(
  (a, b) => a.level - b.level,
);

const ROOM_FLOOR = new Map<string, FloorId>(INITIAL_LAYOUT.rooms.map((r) => [r.id, r.floorId]));

/** Floor of a room. People outside the building (null room) count as ground floor. */
export function floorOfRoomId(roomId: string | null | undefined): FloorId {
  return ROOM_FLOOR.get(roomId ?? '') ?? (FLOORS[0] as FloorDef).id;
}

export function floorOfWorkstation(workstationId: string | null): FloorId | null {
  const ws = INITIAL_LAYOUT.workstations.find((w) => w.id === workstationId);
  return ws ? floorOfRoomId(ws.roomId) : null;
}

export function floorName(id: FloorId): string {
  return FLOORS.find((f) => f.id === id)?.name ?? id;
}

/** Short label: "1º andar". */
export function floorShort(id: FloorId): string {
  return floorName(id).split(' · ')[0] ?? id;
}

function viewOf(floorId: FloorId): WorldLayout {
  const rooms = INITIAL_LAYOUT.rooms.filter((r) => r.floorId === floorId);
  const ids = new Set(rooms.map((r) => r.id));
  return {
    ...INITIAL_LAYOUT,
    rooms,
    objects: INITIAL_LAYOUT.objects.filter((o) => ids.has(o.roomId)),
    waypoints: INITIAL_LAYOUT.waypoints.filter((w) => ids.has(w.roomId)),
    workstations: INITIAL_LAYOUT.workstations.filter((w) => ids.has(w.roomId)),
  };
}

/** What the scene draws for each floor (only one floor is shown at a time). */
export const FLOOR_LAYOUTS: Readonly<Record<FloorId, WorldLayout>> = Object.fromEntries(
  FLOORS.map((f) => [f.id, viewOf(f.id)]),
) as Record<FloorId, WorldLayout>;
