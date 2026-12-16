import { isInsideBounds, type WorldLayout } from './layout.ts';

export interface LayoutIssue {
  readonly code:
    | 'DUPLICATE_ID'
    | 'UNKNOWN_ROOM'
    | 'UNKNOWN_FLOOR'
    | 'OUT_OF_BOUNDS'
    | 'UNKNOWN_WAYPOINT_LINK'
    | 'ASYMMETRIC_LINK'
    | 'DISCONNECTED_WAYPOINT'
    | 'BAD_WORKSTATION'
    | 'UNKNOWN_ENTRANCE'
    | 'UNREACHABLE_SLOT';
  readonly id: string;
  readonly message: string;
}

/** Structural integrity checks. Run in tests and when a layout is loaded. */
export function validateLayout(layout: WorldLayout): LayoutIssue[] {
  const issues: LayoutIssue[] = [];
  const seen = new Set<string>();
  const claim = (id: string) => {
    if (seen.has(id)) issues.push({ code: 'DUPLICATE_ID', id, message: `Duplicate id "${id}"` });
    seen.add(id);
  };

  const rooms = new Map(layout.rooms.map((r) => [r.id, r]));
  const floors = new Set<string>(layout.floors.map((f) => f.id));
  for (const r of layout.rooms) {
    claim(r.id);
    if (!floors.has(r.floorId)) {
      issues.push({
        code: 'UNKNOWN_FLOOR',
        id: r.id,
        message: `Room on unknown floor ${r.floorId}`,
      });
    }
  }

  const objects = new Map(layout.objects.map((o) => [o.id, o]));
  for (const o of layout.objects) {
    claim(o.id);
    for (const s of o.slots) claim(s.id);
    const room = rooms.get(o.roomId);
    if (!room) {
      issues.push({
        code: 'UNKNOWN_ROOM',
        id: o.id,
        message: `Object in unknown room ${o.roomId}`,
      });
    } else if (!isInsideBounds(o.position, room.bounds)) {
      issues.push({ code: 'OUT_OF_BOUNDS', id: o.id, message: `Object outside room ${room.id}` });
    }
  }

  const waypoints = new Map(layout.waypoints.map((w) => [w.id, w]));
  for (const w of layout.waypoints) {
    claim(w.id);
    const room = rooms.get(w.roomId);
    if (!room) {
      issues.push({
        code: 'UNKNOWN_ROOM',
        id: w.id,
        message: `Waypoint in unknown room ${w.roomId}`,
      });
    } else if (!isInsideBounds(w.position, room.bounds)) {
      issues.push({ code: 'OUT_OF_BOUNDS', id: w.id, message: `Waypoint outside room ${room.id}` });
    }
    for (const link of w.links) {
      const target = waypoints.get(link);
      if (!target) {
        issues.push({
          code: 'UNKNOWN_WAYPOINT_LINK',
          id: w.id,
          message: `Link to unknown ${link}`,
        });
      } else if (!target.links.includes(w.id)) {
        issues.push({ code: 'ASYMMETRIC_LINK', id: w.id, message: `${link} does not link back` });
      }
    }
  }

  if (!waypoints.has(layout.entranceWaypointId)) {
    issues.push({
      code: 'UNKNOWN_ENTRANCE',
      id: layout.entranceWaypointId,
      message: 'Unknown entrance',
    });
  } else {
    const reached = new Set<string>([layout.entranceWaypointId]);
    const queue = [layout.entranceWaypointId];
    while (queue.length > 0) {
      const current = waypoints.get(queue.shift() as string);
      for (const next of current?.links ?? []) {
        if (waypoints.has(next) && !reached.has(next)) {
          reached.add(next);
          queue.push(next);
        }
      }
    }
    for (const w of layout.waypoints) {
      if (!reached.has(w.id)) {
        issues.push({
          code: 'DISCONNECTED_WAYPOINT',
          id: w.id,
          message: 'Unreachable from entrance',
        });
      }
    }
  }

  for (const ws of layout.workstations) {
    claim(ws.id);
    const desk = objects.get(ws.deskId);
    const chair = objects.get(ws.chairId);
    const monitor = objects.get(ws.monitorId);
    const ok =
      (desk?.kind === 'DESK' || desk?.kind === 'RECEPTION_COUNTER') &&
      chair?.kind === 'CHAIR' &&
      monitor?.kind === 'MONITOR' &&
      chair.slots.some((s) => s.id === ws.seatSlotId) &&
      [desk, chair, monitor].every((o) => o.roomId === ws.roomId);
    if (!ok) {
      issues.push({
        code: 'BAD_WORKSTATION',
        id: ws.id,
        message: 'Invalid desk/chair/monitor/seat',
      });
    }
  }

  // Every reservable slot needs a waypoint in its room to be approached from.
  const roomsWithWaypoints = new Set(layout.waypoints.map((w) => w.roomId));
  for (const o of layout.objects) {
    if (o.slots.length > 0 && !roomsWithWaypoints.has(o.roomId)) {
      for (const s of o.slots) {
        issues.push({ code: 'UNREACHABLE_SLOT', id: s.id, message: `No waypoint in ${o.roomId}` });
      }
    }
  }

  return issues;
}
