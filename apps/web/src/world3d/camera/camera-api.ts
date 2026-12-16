import { boundsCenter, INITIAL_LAYOUT } from '@empresa/core';
import type { CameraControls } from '@react-three/drei';
import type { Camera, OrthographicCamera, PerspectiveCamera } from 'three';
import { useUiStore } from '../../bridge/ui-store.ts';
import { entityPositions } from '../registry.ts';
import {
  type Framing,
  framingForBounds,
  orthographicZoom,
  perspectiveDistance,
} from './framing.ts';

/**
 * Imperative camera commands callable from panels (outside the Canvas). The CameraRig
 * registers the live controls here. Calls before registration are ignored.
 */
interface Rig {
  controls: CameraControls;
  camera: Camera;
  size: { width: number; height: number };
}

let rig: Rig | null = null;

export function registerRig(next: Rig | null): void {
  rig = next;
}

const BUILDING: Framing = framingForBounds(
  {
    min: { x: -INITIAL_LAYOUT.size.width / 2, z: -INITIAL_LAYOUT.size.depth / 2 },
    max: { x: INITIAL_LAYOUT.size.width / 2, z: INITIAL_LAYOUT.size.depth / 2 },
  },
  0.72, // tilted view foreshortens depth: the full diagonal is too conservative
);

function frame(f: Framing, smooth = true): void {
  if (!rig) return;
  const { controls, camera, size } = rig;
  void controls.moveTo(f.center.x, 0, f.center.z, smooth);
  if (isPerspective(camera)) {
    void controls.dollyTo(
      perspectiveDistance(f.radius, camera.fov, size.width / size.height),
      smooth,
    );
  } else if (isOrthographic(camera)) {
    void controls.zoomTo(orthographicZoom(f.radius, size.width, size.height), smooth);
  }
}

export const cameraApi = {
  overview(smooth = true) {
    frame(BUILDING, smooth);
  },
  focusRoom(roomId: string) {
    const room = INITIAL_LAYOUT.rooms.find((r) => r.id === roomId);
    if (!room) return;
    useUiStore.getState().setFloor(room.floorId);
    frame(framingForBounds(room.bounds));
  },
  focusEntity(id: string, radius = 3.2) {
    const p = entityPositions.get(id);
    if (p) frame({ center: { x: p.x, z: p.z }, radius });
  },
  rotate(quarterTurns: number) {
    void rig?.controls.rotate((quarterTurns * Math.PI) / 2, 0, true);
  },
  zoom(factor: number) {
    if (!rig) return;
    const { controls, camera } = rig;
    if (isOrthographic(camera)) void controls.zoomTo(camera.zoom * factor, true);
    else void controls.dollyTo(controls.distance / factor, true);
  },
};

export function roomCenter(roomId: string) {
  const room = INITIAL_LAYOUT.rooms.find((r) => r.id === roomId);
  return room ? boundsCenter(room.bounds) : null;
}

// Type flags instead of instanceof: keeps three.js out of the panels chunk.
function isPerspective(c: Camera): c is PerspectiveCamera {
  return (c as Partial<PerspectiveCamera>).isPerspectiveCamera === true;
}
function isOrthographic(c: Camera): c is OrthographicCamera {
  return (c as Partial<OrthographicCamera>).isOrthographicCamera === true;
}
