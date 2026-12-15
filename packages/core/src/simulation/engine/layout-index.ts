import type {
  RoomDef,
  WaypointDef,
  WorkstationDef,
  WorldLayout,
  WorldObjectDef,
} from '../../domain/world/layout.ts';
import { computeSlotPlacements, type SlotPlacement } from '../movement/navigation.ts';

/** Read-only lookup tables built once per layout. */
export interface LayoutIndex {
  readonly layout: WorldLayout;
  readonly rooms: ReadonlyMap<string, RoomDef>;
  readonly objects: ReadonlyMap<string, WorldObjectDef>;
  readonly waypoints: ReadonlyMap<string, WaypointDef>;
  readonly workstations: ReadonlyMap<string, WorkstationDef>;
  readonly slotIds: ReadonlySet<string>;
  /** How each slot is approached and used (see simulation/movement/navigation). */
  readonly slots: ReadonlyMap<string, SlotPlacement>;
  /** seatSlotId → workstation, to tell personal seats from shared ones. */
  readonly workstationBySeat: ReadonlyMap<string, WorkstationDef>;
}

export function indexLayout(layout: WorldLayout): LayoutIndex {
  return {
    layout,
    rooms: new Map(layout.rooms.map((r) => [r.id, r])),
    objects: new Map(layout.objects.map((o) => [o.id, o])),
    waypoints: new Map(layout.waypoints.map((w) => [w.id, w])),
    workstations: new Map(layout.workstations.map((w) => [w.id, w])),
    slotIds: new Set(layout.objects.flatMap((o) => o.slots.map((s) => s.id))),
    slots: computeSlotPlacements(layout),
    workstationBySeat: new Map(layout.workstations.map((w) => [w.seatSlotId, w])),
  };
}
