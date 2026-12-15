import { type DeepReadonly, type Employee, INITIAL_LAYOUT, resolveSlot } from '@empresa/core';
import { useMemo } from 'react';
import { useSimStore } from '../../bridge/sim-store.ts';
import { useUiStore } from '../../bridge/ui-store.ts';
import { STATUS_COLOR } from '../../ui/theme/labels.ts';

/**
 * PLACEHOLDER avatars (Phase 0): capsule + status ring at the employee's seat.
 * Status changes arrive via the store (low frequency); positions are static until Phase 2.
 */
export function Employees() {
  const employees = useSimStore((s) => s.employees);
  const colors = useSimStore((s) => s.departments);
  const deptColor = useMemo(() => new Map(colors.map((d) => [d.id, d.color])), [colors]);
  return (
    <group>
      {employees.map((e) => (
        <Avatar key={e.id} employee={e} color={deptColor.get(e.departmentId) ?? '#888888'} />
      ))}
    </group>
  );
}

function Avatar({ employee, color }: { employee: DeepReadonly<Employee>; color: string }) {
  const slot = useMemo(
    () => (employee.location.slotId ? resolveSlot(INITIAL_LAYOUT, employee.location.slotId) : null),
    [employee.location.slotId],
  );
  const selected = useUiStore(
    (s) => s.selection?.kind === 'employee' && s.selection.id === employee.id,
  );
  if (!slot) return null;
  return (
    <group
      position={[slot.position.x, 0.08, slot.position.z]}
      userData={{ entityId: employee.id }}
      onClick={(e) => {
        e.stopPropagation();
        useUiStore.getState().select({ kind: 'employee', id: employee.id });
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        document.body.style.cursor = '';
      }}
    >
      <mesh position={[0, 0.85, 0]} castShadow>
        <capsuleGeometry args={[0.26, 0.7, 4, 12]} />
        <meshStandardMaterial color={color} />
      </mesh>
      <mesh position={[0, 1.55, 0]} castShadow>
        <sphereGeometry args={[0.2, 16, 12]} />
        <meshStandardMaterial color="#f1d3b3" />
      </mesh>
      <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.38, selected ? 0.58 : 0.48, 32]} />
        <meshBasicMaterial color={selected ? '#c8553d' : STATUS_COLOR[employee.status]} />
      </mesh>
    </group>
  );
}
