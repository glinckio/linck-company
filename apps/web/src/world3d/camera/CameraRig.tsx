import { INITIAL_LAYOUT } from '@empresa/core';
import { CameraControls, OrthographicCamera, PerspectiveCamera } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { Box3, Vector3 } from 'three';
import { useUiStore } from '../../bridge/ui-store.ts';
import { entityPositions } from '../registry.ts';
import { cameraApi, registerRig } from './camera-api.ts';

const START: [number, number, number] = [26, 30, 32];
const half = { x: INITIAL_LAYOUT.size.width / 2, z: INITIAL_LAYOUT.size.depth / 2 };
/** The orbit target can never leave the building (you cannot "lose" the office). */
const TARGET_BOUNDARY = new Box3(new Vector3(-half.x, 0, -half.z), new Vector3(half.x, 2, half.z));

export function CameraRig() {
  const projection = useUiStore((s) => s.projection);
  const controls = useRef<CameraControls>(null);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);

  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    c.setBoundary(TARGET_BOUNDARY);
    registerRig({ controls: c, camera, size });
    return () => registerRig(null);
  }, [camera, size]);

  // Frame the whole office on first mount and whenever the projection changes.
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-run only on projection switch
  useEffect(() => {
    const id = requestAnimationFrame(() => cameraApi.overview(false));
    return () => cancelAnimationFrame(id);
  }, [projection]);

  const followTarget = useRef(new Vector3());
  useFrame(() => {
    const id = useUiStore.getState().followId;
    const c = controls.current;
    if (!id || !c) return;
    const p = entityPositions.get(id);
    if (!p) return;
    c.getTarget(followTarget.current);
    if (followTarget.current.distanceToSquared(p) > 0.0004) void c.moveTo(p.x, 0, p.z, true);
  });

  return (
    <>
      {projection === 'perspective' ? (
        <PerspectiveCamera key="persp" makeDefault position={START} fov={30} near={0.5} far={300} />
      ) : (
        <OrthographicCamera
          key="ortho"
          makeDefault
          position={START}
          zoom={24}
          near={-200}
          far={400}
        />
      )}
      <CameraControls
        key={projection}
        ref={controls}
        makeDefault
        minDistance={4}
        maxDistance={90}
        minZoom={8}
        maxZoom={160}
        minPolarAngle={0.25}
        maxPolarAngle={1.2}
        dollyToCursor
        smoothTime={0.35}
      />
    </>
  );
}
