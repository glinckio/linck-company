import type { ObjectKind, WorldObjectDef } from '@empresa/core';
import { memo } from 'react';
import { useUiStore } from '../../bridge/ui-store.ts';
import { FLOOR_Y } from '../constants.ts';
import { FLOOR_LAYOUTS } from '../floors.ts';
import { FURNITURE } from './library.tsx';
import { HighlightContext, SelectionRing } from './Part.tsx';

/** Floor ring radius per kind (≈ half the footprint diagonal). */
const RING_RADIUS: Partial<Record<ObjectKind, number>> = {
  MEETING_TABLE: 2.3,
  RECEPTION_COUNTER: 1.4,
  SOFA: 1.15,
  COFFEE_MACHINE: 0.85,
  BOOKSHELF: 1,
  WHITEBOARD: 1.25,
  TV: 1,
  DESK: 0.9,
  DOOR: 0.75,
  ELEVATOR: 1.1,
  CHAIR: 0.4,
  MONITOR: 0.4,
  PLANT: 0.4,
  SMALL_TABLE: 0.6,
  FILM_CAMERA: 0.5,
  STUDIO_LIGHT: 0.5,
  STUDIO_BACKDROP: 1.9,
};

/** Renders every layout object through the kind → component registry. */
export function Furniture() {
  const floor = useUiStore((s) => s.floor);
  return (
    <group>
      {FLOOR_LAYOUTS[floor].objects.map((o) => (
        <Piece key={o.id} object={o} />
      ))}
    </group>
  );
}

const Piece = memo(function Piece({ object }: { object: WorldObjectDef }) {
  const highlight = useUiStore((s) =>
    s.selection?.kind === 'object' && s.selection.id === object.id
      ? 'selected'
      : s.hoveredId === object.id
        ? 'hover'
        : 'none',
  );
  const Model = FURNITURE[object.kind];
  return (
    <group
      position={[object.position.x, FLOOR_Y, object.position.z]}
      rotation={[0, object.rotation, 0]}
      userData={{ entityId: object.id }}
      onClick={(e) => {
        e.stopPropagation();
        useUiStore.getState().select({ kind: 'object', id: object.id });
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        useUiStore.getState().hover(object.id);
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        useUiStore.getState().hover(null);
        document.body.style.cursor = '';
      }}
    >
      <HighlightContext.Provider value={highlight}>
        <Model />
        <SelectionRing radius={RING_RADIUS[object.kind] ?? 0.8} />
      </HighlightContext.Provider>
    </group>
  );
});
