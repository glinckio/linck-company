import { type DeepReadonly, type Employee, INITIAL_LAYOUT, resolveSlot } from '@empresa/core';
import { useFrame } from '@react-three/fiber';
import { memo, useEffect, useMemo, useRef } from 'react';
import type { Group, Mesh } from 'three';
import { useSimStore } from '../../bridge/sim-store.ts';
import { useUiStore } from '../../bridge/ui-store.ts';
import { STATUS_COLOR } from '../../ui/theme/labels.ts';
import { FLOOR_Y } from '../constants.ts';
import { GEO, material } from '../materials.ts';
import { HighlightContext, SelectionRing } from '../objects/Part.tsx';
import { entityPositions } from '../registry.ts';
import { appearanceFor } from './appearance.ts';
import { Character } from './Character.tsx';

/** Employees rendered at their current slot. Positions are static until Phase 2 movement. */
export function Employees() {
  const employees = useSimStore((s) => s.employees);
  const departments = useSimStore((s) => s.departments);
  const deptColor = useMemo(() => new Map(departments.map((d) => [d.id, d.color])), [departments]);
  return (
    <group>
      {employees.map((e) => (
        <Avatar key={e.id} employee={e} shirt={deptColor.get(e.departmentId) ?? '#888888'} />
      ))}
    </group>
  );
}

const SEAT_HEIGHT = 0.02; // character origin sits on the chair seat via its own hip height

const Avatar = memo(function Avatar({
  employee,
  shirt,
}: {
  employee: DeepReadonly<Employee>;
  shirt: string;
}) {
  const slotId = employee.location.slotId;
  const slot = useMemo(() => (slotId ? resolveSlot(INITIAL_LAYOUT, slotId) : null), [slotId]);
  const look = useMemo(() => appearanceFor(employee.id), [employee.id]);
  const highlight = useUiStore((s) =>
    s.selection?.kind === 'employee' && s.selection.id === employee.id
      ? 'selected'
      : s.hoveredId === employee.id
        ? 'hover'
        : 'none',
  );
  const group = useRef<Group>(null);
  const bubble = useRef<Mesh>(null);
  const phase = useMemo(
    () => (Number.parseInt(employee.id.replace(/\D/g, ''), 10) || 0) * 0.7,
    [employee.id],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: re-register when the slot (position) changes
  useEffect(() => {
    const g = group.current;
    if (!g) return;
    g.updateWorldMatrix(true, false);
    entityPositions.set(employee.id, g.getWorldPosition(g.position.clone()));
    return () => {
      entityPositions.delete(employee.id);
    };
  }, [employee.id, slot]);

  // Render-only animation: mutate refs, never React state (see ADR-0004).
  useFrame(({ clock }) => {
    if (bubble.current) {
      bubble.current.position.y = 2.05 + Math.sin(clock.elapsedTime * 2 + phase) * 0.05;
      bubble.current.rotation.y = clock.elapsedTime * 0.8 + phase;
    }
  });

  if (!slot) return null;
  return (
    <group
      ref={group}
      position={[slot.position.x, FLOOR_Y + SEAT_HEIGHT, slot.position.z]}
      rotation={[0, slot.rotation, 0]}
      userData={{ entityId: employee.id }}
      onClick={(e) => {
        e.stopPropagation();
        useUiStore.getState().select({ kind: 'employee', id: employee.id });
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        useUiStore.getState().hover(employee.id);
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        useUiStore.getState().hover(null);
        document.body.style.cursor = '';
      }}
    >
      <HighlightContext.Provider value={highlight}>
        <Character look={look} shirt={shirt} pose="sit" />
        <SelectionRing radius={0.55} />
      </HighlightContext.Provider>
      <mesh
        ref={bubble}
        geometry={GEO.octa}
        material={material(STATUS_COLOR[employee.status], STATUS_COLOR[employee.status], 0.5)}
        scale={0.2}
      />
    </group>
  );
});
