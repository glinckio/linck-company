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

/** Building floors. Each floor is a separate business context with its own credentials. */
export const FLOOR_IDS = ['floor.1', 'floor.2', 'floor.3'] as const;
export type FloorId = (typeof FLOOR_IDS)[number];

/** Floors that take software projects; the 3rd one only makes videos (ADR-0025). */
export const PROJECT_FLOOR_IDS = ['floor.1', 'floor.2'] as const satisfies readonly FloorId[];
export type ProjectFloorId = (typeof PROJECT_FLOOR_IDS)[number];

export interface FloorDef {
  id: FloorId;
  name: string;
  /** 0 = ground floor. */
  level: number;
}

export const ROOM_KINDS = [
  'RECEPTION',
  'DEVELOPMENT',
  'MEETING',
  'INTERVIEW',
  'BOARD',
  'CAFE',
  'PRODUCT_DESIGN',
  'FINANCE',
  // 3rd floor (ADR-0025): the channel's content house.
  'NEWSROOM',
  'STUDIO',
  'REVIEW',
  'SCREENING',
  'CORRIDOR',
] as const;
export type RoomKind = (typeof ROOM_KINDS)[number];

export interface RoomDef {
  id: string;
  name: string;
  kind: RoomKind;
  floorId: FloorId;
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
  'ELEVATOR',
  'FILM_CAMERA',
  'STUDIO_LIGHT',
  'STUDIO_BACKDROP',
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
  floors: FloorDef[];
  rooms: RoomDef[];
  objects: WorldObjectDef[];
  waypoints: WaypointDef[];
  workstations: WorkstationDef[];
  /** Where new arrivals enter the building. */
  entranceWaypointId: string;
}

export function isProjectFloorId(value: unknown): value is ProjectFloorId {
  return typeof value === 'string' && (PROJECT_FLOOR_IDS as readonly string[]).includes(value);
}

export function isFloorId(value: unknown): value is FloorId {
  return typeof value === 'string' && (FLOOR_IDS as readonly string[]).includes(value);
}

/** Floor of a room, or null for unknown rooms. */
export function floorOfRoom(layout: WorldLayout, roomId: string | null): FloorId | null {
  if (roomId === null) return null;
  return layout.rooms.find((r) => r.id === roomId)?.floorId ?? null;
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
