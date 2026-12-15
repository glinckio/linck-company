/**
 * The office is defined as data. The engine reasons about rooms, objects, slots and
 * waypoints by id; the renderer maps `kind` to a visual. Units: meters, ground plane X/Z,
 * Y up. `rotation` is yaw in radians; at 0 an object's front faces +Z.
 */
export interface Vec2 {
  x: number;
  z: number;
}

export interface Bounds {
  min: Vec2;
  max: Vec2;
}

export const ROOM_KINDS = [
  'RECEPTION',
  'DEVELOPMENT',
  'MEETING',
  'INTERVIEW',
  'BOARD',
  'CAFE',
  'PRODUCT_DESIGN',
  'CORRIDOR',
] as const;
export type RoomKind = (typeof ROOM_KINDS)[number];

export interface RoomDef {
  id: string;
  name: string;
  kind: RoomKind;
  bounds: Bounds;
  /** Max simultaneous occupants for scheduling purposes. */
  capacity: number;
}

export const OBJECT_KINDS = [
  'DESK',
  'CHAIR',
  'MONITOR',
  'MEETING_TABLE',
  'SMALL_TABLE',
  'SOFA',
  'TV',
  'WHITEBOARD',
  'PLANT',
  'COFFEE_MACHINE',
  'RECEPTION_COUNTER',
  'DOOR',
  'BOOKSHELF',
] as const;
export type ObjectKind = (typeof OBJECT_KINDS)[number];

export const SLOT_KINDS = ['SIT', 'STAND', 'USE'] as const;
export type SlotKind = (typeof SLOT_KINDS)[number];

/** A reservable spot on an object (a chair seat, a sofa seat, the coffee machine). */
export interface SlotDef {
  /** Globally unique, conventionally `${objectId}#${name}`. */
  id: string;
  kind: SlotKind;
  /** Offset from the object origin in object-local space (before rotation). */
  offset: Vec2;
}

export interface WorldObjectDef {
  id: string;
  kind: ObjectKind;
  roomId: string;
  position: Vec2;
  rotation: number;
  slots: SlotDef[];
}

export interface WaypointDef {
  id: string;
  position: Vec2;
  roomId: string;
  links: string[];
}

/** Desk + chair + monitor assigned to one employee. */
export interface WorkstationDef {
  id: string;
  roomId: string;
  deskId: string;
  chairId: string;
  monitorId: string;
  /** Seat slot the owner occupies when working. */
  seatSlotId: string;
  /** Not assignable to employees (e.g. the director's own desk). */
  reserved?: boolean;
}

export interface WorldLayout {
  id: string;
  version: number;
  size: { width: number; depth: number };
  rooms: RoomDef[];
  objects: WorldObjectDef[];
  waypoints: WaypointDef[];
  workstations: WorkstationDef[];
  /** Where new arrivals enter the building. */
  entranceWaypointId: string;
}

export function isInsideBounds(p: Vec2, b: Bounds): boolean {
  return p.x >= b.min.x && p.x <= b.max.x && p.z >= b.min.z && p.z <= b.max.z;
}

export function boundsCenter(b: Bounds): Vec2 {
  return { x: (b.min.x + b.max.x) / 2, z: (b.min.z + b.max.z) / 2 };
}

/** Converts an object-local offset into world space, applying the object's yaw. */
export function toWorld(origin: Vec2, rotation: number, offset: Vec2): Vec2 {
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  // Yaw around +Y (right-handed, as in three.js): x' = x·cos + z·sin, z' = −x·sin + z·cos
  return {
    x: origin.x + offset.x * cos + offset.z * sin,
    z: origin.z - offset.x * sin + offset.z * cos,
  };
}

/** World position and facing of a slot, or null if the slot does not exist. */
export function resolveSlot(
  layout: WorldLayout,
  slotId: string,
): { position: Vec2; rotation: number; objectId: string } | null {
  for (const o of layout.objects) {
    const slot = o.slots.find((s) => s.id === slotId);
    if (slot)
      return {
        position: toWorld(o.position, o.rotation, slot.offset),
        rotation: o.rotation,
        objectId: o.id,
      };
  }
  return null;
}
