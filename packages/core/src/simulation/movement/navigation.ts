import type { PathPoint } from '../../domain/employees/employee.ts';
import type {
  ObjectKind,
  SlotKind,
  Vec2,
  WaypointDef,
  WorldLayout,
} from '../../domain/world/layout.ts';
import { toWorld } from '../../domain/world/layout.ts';

/**
 * Walking speed in meters per simulated minute. Time is compressed (1 minute ≈ 1 s at 1×),
 * so this is tuned for watchability: at 1× it looks like a natural 1.5 m/s walk.
 */
export const WALK_SPEED_M_PER_MIN = 1.5;

/**
 * Meters walked in one step at a given clock speed (simulated minutes per real second).
 * Below 1× (real time, ADR-0010) a step lasts longer than a second, so people walk more per
 * step to keep a real 1.5 m/s pace; otherwise a 20 m walk would take 13 real minutes.
 */
export function walkBudgetPerStep(speed: number): number {
  return speed > 0 && speed < 1 ? WALK_SPEED_M_PER_MIN / speed : WALK_SPEED_M_PER_MIN;
}

/**
 * Seated people keep their feet this far in front of the seat center. Matches the
 * "Sitting_*" clips, whose pelvis ends ~0.33 m behind the standing root.
 */
export const SIT_FORWARD_OFFSET = 0.33;
/** Chairs are approached from the side (never through the backrest or the desk). */
export const CHAIR_SIDE_OFFSET = 0.55;
/** Sofas are approached from the front. */
export const SOFA_FRONT_OFFSET = 0.9;

/** Where and how a person uses a slot. Precomputed per layout. */
export interface SlotPlacement {
  slotId: string;
  slotKind: SlotKind;
  objectId: string;
  objectKind: ObjectKind;
  roomId: string;
  /** Feet position while using the slot (seated: in front of the seat). */
  stand: Vec2;
  /** Yaw while using the slot. */
  heading: number;
  /** Points walked from the access waypoint to `stand` (last one is `stand`). */
  approach: Vec2[];
  /** Room waypoint the approach starts from. */
  accessWaypointId: string;
}

const dist = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.z - b.z);

/** Unit vector an object "looks" along for yaw `r` (0 → +Z). */
export function forwardOf(r: number): Vec2 {
  return { x: Math.sin(r), z: Math.cos(r) };
}

/** Unit vector to the object's local +X for yaw `r`. */
export function rightOf(r: number): Vec2 {
  return { x: Math.cos(r), z: -Math.sin(r) };
}

const add = (p: Vec2, d: Vec2, k: number): Vec2 => ({ x: p.x + d.x * k, z: p.z + d.z * k });

/** Nearest waypoint of a room; ties broken by id so results never depend on array order. */
function nearestWaypoint(roomWaypoints: readonly WaypointDef[], p: Vec2): WaypointDef | null {
  let best: WaypointDef | null = null;
  let bestD = Number.POSITIVE_INFINITY;
  for (const w of roomWaypoints) {
    const d = dist(w.position, p);
    if (d < bestD - 1e-9 || (Math.abs(d - bestD) <= 1e-9 && best !== null && w.id < best.id)) {
      best = w;
      bestD = d;
    }
  }
  return best;
}

/** Computes how every slot of the layout is reached and used. Slots in rooms without
 * waypoints are skipped (validateLayout reports them). */
export function computeSlotPlacements(layout: WorldLayout): Map<string, SlotPlacement> {
  const byRoom = new Map<string, WaypointDef[]>();
  for (const w of layout.waypoints) {
    const list = byRoom.get(w.roomId) ?? [];
    list.push(w);
    byRoom.set(w.roomId, list);
  }
  const out = new Map<string, SlotPlacement>();
  for (const o of layout.objects) {
    const roomWps = byRoom.get(o.roomId) ?? [];
    for (const slot of o.slots) {
      const seat = toWorld(o.position, o.rotation, slot.offset);
      const sitting = slot.kind === 'SIT';
      // Seated people face where the seat faces; standing users face the object.
      const heading = sitting ? o.rotation : o.rotation + Math.PI;
      const stand = sitting ? add(seat, forwardOf(o.rotation), SIT_FORWARD_OFFSET) : seat;

      let approach: Vec2[] = [stand];
      if (sitting && o.kind === 'CHAIR') {
        const right = rightOf(o.rotation);
        const sides = [add(seat, right, CHAIR_SIDE_OFFSET), add(seat, right, -CHAIR_SIDE_OFFSET)];
        let pick = sides[0] as Vec2;
        let pickD = Number.POSITIVE_INFINITY;
        for (const s of sides) {
          const w = nearestWaypoint(roomWps, s);
          const d = w ? dist(w.position, s) : Number.POSITIVE_INFINITY;
          if (d < pickD - 1e-9) {
            pick = s;
            pickD = d;
          }
        }
        approach = [pick, stand];
      } else if (sitting) {
        approach = [add(seat, forwardOf(o.rotation), SOFA_FRONT_OFFSET), stand];
      }

      const access = nearestWaypoint(roomWps, approach[0] as Vec2);
      if (!access) continue;
      out.set(slot.id, {
        slotId: slot.id,
        slotKind: slot.kind,
        objectId: o.id,
        objectKind: o.kind,
        roomId: o.roomId,
        stand,
        heading: normalizeAngle(heading),
        approach,
        accessWaypointId: access.id,
      });
    }
  }
  return out;
}

/**
 * Shortest waypoint route (Dijkstra, Euclidean edge lengths). Deterministic: equal-cost
 * candidates are resolved by id. Returns the ids from `fromId` to `toId` inclusive.
 */
export function findWaypointRoute(
  waypoints: ReadonlyMap<string, WaypointDef>,
  fromId: string,
  toId: string,
): string[] | null {
  if (!waypoints.has(fromId) || !waypoints.has(toId)) return null;
  const distance = new Map<string, number>([[fromId, 0]]);
  const previous = new Map<string, string>();
  const done = new Set<string>();
  while (true) {
    let current: string | null = null;
    let currentD = Number.POSITIVE_INFINITY;
    for (const [id, d] of distance) {
      if (done.has(id)) continue;
      if (d < currentD || (d === currentD && current !== null && id < current)) {
        current = id;
        currentD = d;
      }
    }
    if (current === null) return null;
    if (current === toId) break;
    done.add(current);
    const node = waypoints.get(current) as WaypointDef;
    for (const nextId of node.links) {
      const next = waypoints.get(nextId);
      if (!next || done.has(nextId)) continue;
      const d = currentD + dist(node.position, next.position);
      const known = distance.get(nextId);
      if (known === undefined || d < known - 1e-9) {
        distance.set(nextId, d);
        previous.set(nextId, current);
      }
    }
  }
  const route = [toId];
  while (route[0] !== fromId) route.unshift(previous.get(route[0] as string) as string);
  return route;
}

/** Total length of a polyline. */
export function pathLength(path: readonly PathPoint[]): number {
  let total = 0;
  for (let i = 1; i < path.length; i++) total += dist(path[i - 1] as Vec2, path[i] as Vec2);
  return total;
}

/** Appends a point unless it repeats the previous one. */
export function pushPoint(path: PathPoint[], p: Vec2, waypointId: string | null): void {
  const last = path[path.length - 1];
  // Two different waypoints at the same spot (the elevator cabins on each floor) are both
  // kept: crossing that zero-length segment is what moves a person to the other floor.
  const otherWaypoint = !!waypointId && !!last?.waypointId && last.waypointId !== waypointId;
  if (last && dist(last, p) < 1e-6 && !otherWaypoint) {
    if (waypointId && !last.waypointId) last.waypointId = waypointId;
    return;
  }
  path.push({ x: p.x, z: p.z, waypointId });
}

export function normalizeAngle(a: number): number {
  const twoPi = Math.PI * 2;
  let r = a % twoPi;
  if (r <= -Math.PI) r += twoPi;
  if (r > Math.PI) r -= twoPi;
  return r;
}
