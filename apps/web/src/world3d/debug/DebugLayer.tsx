import { INITIAL_LAYOUT, toWorld } from '@empresa/core';
import { Line, Stats } from '@react-three/drei';
import { useMemo } from 'react';
import { useSimStore } from '../../bridge/sim-store.ts';
import { useUiStore } from '../../bridge/ui-store.ts';
import { FLOOR_Y } from '../constants.ts';
import { GEO, material } from '../materials.ts';

const Y = FLOOR_Y + 0.03;

/** Navigation graph, slots (green free / red occupied) and FPS stats. Dev aid only. */
export function DebugLayer() {
  const enabled = useUiStore((s) => s.debug);
  const employees = useSimStore((s) => s.employees);
  const occupied = useMemo(() => new Set(employees.map((e) => e.location.slotId)), [employees]);

  const edges = useMemo(() => {
    const byId = new Map(INITIAL_LAYOUT.waypoints.map((w) => [w.id, w]));
    const seen = new Set<string>();
    const out: Array<[[number, number, number], [number, number, number]]> = [];
    for (const w of INITIAL_LAYOUT.waypoints) {
      for (const l of w.links) {
        const key = [w.id, l].sort().join('|');
        const t = byId.get(l);
        if (seen.has(key) || !t) continue;
        seen.add(key);
        out.push([
          [w.position.x, Y, w.position.z],
          [t.position.x, Y, t.position.z],
        ]);
      }
    }
    return out;
  }, []);

  const slots = useMemo(
    () =>
      INITIAL_LAYOUT.objects.flatMap((o) =>
        o.slots.map((s) => ({ id: s.id, p: toWorld(o.position, o.rotation, s.offset) })),
      ),
    [],
  );

  if (!enabled) return null;
  return (
    <group>
      <Stats />
      {edges.map(([a, b]) => (
        <Line
          key={`${a.join()}-${b.join()}`}
          points={[a, b]}
          color="#c8553d"
          lineWidth={2}
          dashed
          dashSize={0.3}
          gapSize={0.2}
        />
      ))}
      {INITIAL_LAYOUT.waypoints.map((w) => (
        <mesh
          key={w.id}
          geometry={GEO.sphere}
          material={material('#c8553d')}
          scale={0.22}
          position={[w.position.x, Y + 0.1, w.position.z]}
        />
      ))}
      {slots.map((s) => (
        <mesh
          key={s.id}
          geometry={GEO.cylinder}
          material={material(occupied.has(s.id) ? '#d1603d' : '#5fae5f')}
          scale={[0.3, 0.02, 0.3]}
          position={[s.p.x, Y, s.p.z]}
        />
      ))}
    </group>
  );
}
