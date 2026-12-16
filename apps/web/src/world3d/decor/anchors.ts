import {
  boundsCenter,
  type RoomDef,
  type RoomKind,
  toWorld,
  type Vec2,
  type WorldLayout,
} from '@empresa/core';
import { computeWalls, type WallSegment } from '../environments/walls.ts';

/** A place for a decoration. `rot` = yaw the piece's front (+Z) should face. */
export interface Spot {
  x: number;
  z: number;
  rot: number;
  roomId: string;
  roomKind: RoomKind;
}

/** Where themed decorations can go on one floor, derived from the plan (pure, tested). */
export interface DecorAnchors {
  /** Free floor spots near room corners. */
  corners: Spot[];
  /**
   * Free floor spots inside rooms for big pieces: away from furniture, doors and the lines
   * people walk along, at least FLOOR_SPACING apart.
   */
  floor: Spot[];
  /** Spots against a room wall, facing into the room (banners, posters, torches). */
  walls: Spot[];
  /** Free corner of each desk top (y = DESK_TOP). */
  desks: Spot[];
  /** Centers of meeting/small tables (y = TABLE_TOP). */
  tables: Spot[];
  /** Room centers (things floating above the room). */
  rooms: Array<Spot & { width: number; depth: number }>;
  /** Wall runs (garlands along the wall caps). */
  wallRuns: WallSegment[];
  /** Points along the corridor center line. */
  corridor: Spot[];
}

export const DESK_TOP = 0.745;

/** Stable React key for anything placed at a point. */
export function keyOf(p: Vec2): string {
  return `${p.x.toFixed(2)},${p.z.toFixed(2)}`;
}
export const TABLE_TOP = 0.78;

const dist = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.z - b.z);
const FLOOR_SPACING = 2.4;

/** Distance from p to segment ab. */
function segmentDistance(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len2 = dx * dx + dz * dz;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / len2));
  return Math.hypot(p.x - (a.x + dx * t), p.z - (a.z + dz * t));
}

export function computeAnchors(layout: WorldLayout): DecorAnchors {
  const objects = layout.objects;
  const doors = objects.filter((o) => o.kind === 'DOOR');
  const blockers = [
    ...objects.filter((o) => o.kind !== 'DOOR').map((o) => o.position),
    ...layout.waypoints.map((w) => w.position),
  ];
  const free = (p: Vec2, clearance: number, doorClearance = 1.6) =>
    blockers.every((b) => dist(b, p) >= clearance) &&
    doors.every((d) => dist(d.position, p) >= doorClearance);

  const byId = new Map(layout.waypoints.map((w) => [w.id, w.position]));
  const walkways: Array<[Vec2, Vec2]> = [];
  for (const w of layout.waypoints) {
    for (const l of w.links) {
      const to = byId.get(l);
      if (to && w.id < l) walkways.push([w.position, to]);
    }
  }
  const offPath = (p: Vec2) => walkways.every(([a, b]) => segmentDistance(p, a, b) >= 0.8);

  const floor: Spot[] = [];
  const corners: Spot[] = [];
  const walls: Spot[] = [];
  const rooms: DecorAnchors['rooms'] = [];
  for (const room of layout.rooms) {
    const { min, max } = room.bounds;
    const c = boundsCenter(room.bounds);
    const spot = (x: number, z: number, rot: number): Spot => ({
      x,
      z,
      rot,
      roomId: room.id,
      roomKind: room.kind,
    });
    rooms.push({ ...spot(c.x, c.z, 0), width: max.x - min.x, depth: max.z - min.z });
    if (room.kind === 'CORRIDOR') continue;
    const inset = 0.55;
    for (const [x, z] of [
      [min.x + inset, min.z + inset],
      [max.x - inset, min.z + inset],
      [min.x + inset, max.z - inset],
      [max.x - inset, max.z - inset],
    ] as const) {
      if (free({ x, z }, 0.9)) corners.push(spot(x, z, Math.atan2(c.x - x, c.z - z)));
    }
    walls.push(...wallSpots(room, free, spot));
    for (let x = min.x + 0.8; x <= max.x - 0.8; x += 0.5) {
      for (let z = min.z + 0.8; z <= max.z - 0.8; z += 0.5) {
        const p = { x, z };
        if (!free(p, 1.1) || !offPath(p)) continue;
        if (floor.some((f) => dist(f, p) < FLOOR_SPACING)) continue;
        floor.push(spot(x, z, Math.atan2(c.x - x, c.z - z)));
      }
    }
  }

  const desks: Spot[] = [];
  const tables: Spot[] = [];
  const kindOf = new Map(layout.rooms.map((r) => [r.id, r.kind]));
  for (const o of objects) {
    const roomKind = kindOf.get(o.roomId) ?? 'CORRIDOR';
    if (o.kind === 'DESK') {
      const p = toWorld(o.position, o.rotation, { x: -0.5, z: -0.15 });
      desks.push({ ...p, rot: o.rotation, roomId: o.roomId, roomKind });
    } else if (o.kind === 'MEETING_TABLE' || o.kind === 'SMALL_TABLE') {
      tables.push({ ...o.position, rot: o.rotation, roomId: o.roomId, roomKind });
    }
  }

  const corridor: Spot[] = [];
  for (const room of layout.rooms.filter((r) => r.kind === 'CORRIDOR')) {
    const { min, max } = room.bounds;
    const z = (min.z + max.z) / 2;
    for (let x = min.x + 2; x <= max.x - 2; x += 4) {
      corridor.push({ x, z, rot: 0, roomId: room.id, roomKind: room.kind });
    }
  }

  return { corners, floor, walls, desks, tables, rooms, wallRuns: computeWalls(layout), corridor };
}

/** Up to two spots per room side, against the wall and away from doors and furniture. */
function wallSpots(
  room: RoomDef,
  free: (p: Vec2, clearance: number) => boolean,
  spot: (x: number, z: number, rot: number) => Spot,
): Spot[] {
  const { min, max } = room.bounds;
  const off = 0.25;
  const sides: Array<{ from: Vec2; to: Vec2; normal: Vec2 }> = [
    {
      from: { x: min.x, z: min.z + off },
      to: { x: max.x, z: min.z + off },
      normal: { x: 0, z: 1 },
    },
    {
      from: { x: min.x, z: max.z - off },
      to: { x: max.x, z: max.z - off },
      normal: { x: 0, z: -1 },
    },
    {
      from: { x: min.x + off, z: min.z },
      to: { x: min.x + off, z: max.z },
      normal: { x: 1, z: 0 },
    },
    {
      from: { x: max.x - off, z: min.z },
      to: { x: max.x - off, z: max.z },
      normal: { x: -1, z: 0 },
    },
  ];
  const out: Spot[] = [];
  for (const side of sides) {
    const length = dist(side.from, side.to);
    const rot = Math.atan2(side.normal.x, side.normal.z);
    let taken = 0;
    for (const t of [0.5, 0.25, 0.75]) {
      if (taken >= 2 || length < 3) break;
      const p = {
        x: side.from.x + (side.to.x - side.from.x) * t,
        z: side.from.z + (side.to.z - side.from.z) * t,
      };
      if (!free(p, 1.0)) continue;
      out.push(spot(p.x, p.z, rot));
      taken += 1;
    }
  }
  return out;
}
