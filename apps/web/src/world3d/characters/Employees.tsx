import { type DeepReadonly, type Employee, INITIAL_LAYOUT, type SlotKind } from '@empresa/core';
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { memo, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { type Group, type Mesh, Vector2, Vector3 } from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { useSimStore } from '../../bridge/sim-store.ts';
import { simulationHost } from '../../bridge/simulation-host.ts';
import { useUiStore } from '../../bridge/ui-store.ts';
import { STATUS_COLOR } from '../../ui/theme/labels.ts';
import { FLOOR_Y } from '../constants.ts';
import { floorOfRoomId } from '../floors.ts';
import { GEO, material } from '../materials.ts';
import { HighlightContext, SelectionRing } from '../objects/Part.tsx';
import { entityPositions } from '../registry.ts';
import { Animator } from './animator.ts';
import { outfitExtrasFor } from './appearance.ts';
import {
  ANIMATIONS_URL,
  allCharacterUrls,
  bodyUrl,
  buildCharacter,
  hairUrls,
  setHighlight,
} from './character-kit.ts';
import { advanceRoute, newRoute, REAL_WALK_M_PER_S, type Route } from './route.ts';
import { applyTyping } from './typing.ts';
import { isSeated, visualStateFor } from './visual-state.ts';

for (const url of allCharacterUrls()) useGLTF.preload(url);

const SLOT_KIND = new Map<string, SlotKind>(
  INITIAL_LAYOUT.objects.flatMap((o) => o.slots.map((s) => [s.id, s.kind] as const)),
);
const slotKindOf = (id: string) => SLOT_KIND.get(id);

/** Walk_Loop covers ~1.4 m/s at timeScale 1; the engine walks 1.5 m per minute (≈ s at 1×). */
const WALK_CLIP_RATE = 1.5 / 1.4;
const TURN_RATE = 10;
/** Real time: seconds the stand-up clip gets before the walk starts. */
const STAND_UP_S = 1.5;
const SEAT_LIFT = 0.05;
/** Visitors (interview candidates) wear a neutral shirt. */
const CANDIDATE_SHIRT = '#9aa0a6';
const HIDDEN_Y = -100;

/** Employees as rigged, animated characters driven by the engine state. */
export function Employees() {
  const employees = useSimStore((s) => s.employees);
  const departments = useSimStore((s) => s.departments);
  const deptColor = useMemo(() => new Map(departments.map((d) => [d.id, d.color])), [departments]);
  return (
    <Suspense fallback={null}>
      <group>
        {employees.map((e) => (
          <Avatar
            key={e.id}
            employee={e}
            shirt={
              e.employment === 'CANDIDATE'
                ? CANDIDATE_SHIRT
                : (deptColor.get(e.departmentId) ?? '#888888')
            }
          />
        ))}
      </group>
    </Suspense>
  );
}

const Avatar = memo(function Avatar({
  employee,
  shirt,
}: {
  employee: DeepReadonly<Employee>;
  shirt: string;
}) {
  const id = employee.id;
  const look = employee.appearance;
  // `appearance` keeps its identity until the engine replaces it (UpdateEmployeeAppearance).
  const urls = useMemo(() => [ANIMATIONS_URL, bodyUrl(look), ...hairUrls(look.hairStyle)], [look]);
  const loaded = useGLTF(urls) as unknown as GLTF[];
  const extras = useMemo(() => outfitExtrasFor(id), [id]);

  const instance = useMemo(() => {
    const [, body, ...hairs] = loaded;
    return buildCharacter(body as GLTF, hairs, look, {
      shirt,
      pants: extras.pants,
      shoes: extras.shoes,
    });
  }, [loaded, look, shirt, extras]);
  useEffect(() => () => instance.dispose(), [instance]);

  const formal = employee.seniority === 'STAFF' || employee.seniority === 'PRINCIPAL';
  const animator = useMemo(
    () => new Animator(instance.root, (loaded[0] as GLTF).animations, extras.phase, formal),
    [instance, loaded, extras.phase, formal],
  );
  useEffect(() => () => animator.dispose(), [animator]);

  const highlight = useUiStore((s) =>
    s.selection?.kind === 'employee' && s.selection.id === id
      ? 'selected'
      : s.hoveredId === id
        ? 'hover'
        : 'none',
  );
  useEffect(() => setHighlight(instance, highlight), [instance, highlight]);

  const group = useRef<Group>(null);
  const bubble = useRef<Mesh>(null);
  // Render-side motion state (refs, never React state — ADR-0004).
  const [motion] = useState(() => ({
    from: new Vector2(employee.position.x, employee.position.z),
    to: new Vector2(employee.position.x, employee.position.z),
    rendered: new Vector2(employee.position.x, employee.position.z),
    heading: employee.heading,
    world: new Vector3(employee.position.x, FLOOR_Y, employee.position.z),
    bubbleY: 2.1,
    lift: 0,
    typing: 0,
    /** Real time only: the walk being replayed on the render clock, and which one it is. */
    route: null as Route | null,
    routeKey: null as string | null,
    /** Real time: when this walker started standing up (render clock, seconds). */
    standingSince: null as number | null,
  }));

  useEffect(() => {
    entityPositions.set(id, motion.world);
    return () => {
      entityPositions.delete(id);
    };
  }, [id, motion]);

  useFrame(({ clock }, delta) => {
    const engine = simulationHost.engine;
    const state = engine.getState();
    const e = state.employees[id];
    const g = group.current;
    if (!e || !g) return;
    // Outside the building (not arrived yet, gone home, lunch out) or on another floor than
    // the one shown: not rendered.
    const outside =
      (e.location.roomId === null && e.movement === null) ||
      floorOfRoomId(e.location.roomId) !== useUiStore.getState().floor;
    g.visible = !outside;
    if (outside) {
      g.position.y = HIDDEN_Y;
      motion.world.copy(g.position);
      motion.from.set(e.position.x, e.position.z);
      motion.to.set(e.position.x, e.position.z);
      motion.rendered.set(e.position.x, e.position.z);
      motion.route = null;
      motion.routeKey = null;
      return;
    }

    // 1) Position. Real time (a step lasts a minute): replay the planned path at a real pace.
    // Faster clocks: interpolate between the last two simulation steps.
    const realTime = !state.clock.paused && state.clock.speed < 1;
    const m = e.movement;
    const prevX = motion.rendered.x;
    const prevZ = motion.rendered.y;
    let realWalk: boolean | null = null;
    if (realTime) {
      const start = m?.path[0];
      const key = m && start ? `${m.targetSlotId}|${m.path.length}|${start.x},${start.z}` : null;
      // Standing up is a whole step (a minute) in the simulation; on screen it takes a moment.
      if (m && m.delay > 0 && key !== motion.routeKey) {
        motion.standingSince ??= clock.elapsedTime;
      }
      const stoodUp =
        m !== null &&
        (m.delay === 0 || clock.elapsedTime - (motion.standingSince ?? 0) >= STAND_UP_S);
      if (m && stoodUp && key !== motion.routeKey) {
        motion.standingSince = null;
        motion.routeKey = key;
        motion.route = newRoute(
          { x: motion.rendered.x, z: motion.rendered.y },
          m.path.slice(m.segment + 1),
        );
      }
      if (motion.route && !motion.route.done) {
        const p = advanceRoute(motion.route, REAL_WALK_M_PER_S * delta);
        motion.rendered.set(p.x, p.z);
      } else if (!m) {
        motion.route = null;
        motion.routeKey = null;
        motion.standingSince = null;
        motion.rendered.set(e.position.x, e.position.z);
      }
      motion.from.set(e.position.x, e.position.z);
      motion.to.set(e.position.x, e.position.z);
      // Arrived on screen before the simulation's next step: stand there until it catches up.
      if (m && motion.route && motion.routeKey === key) realWalk = !motion.route.done;
    } else {
      motion.route = null;
      motion.routeKey = null;
      if (e.position.x !== motion.to.x || e.position.z !== motion.to.y) {
        motion.from.copy(motion.to);
        motion.to.set(e.position.x, e.position.z);
      }
      // Paused (or manual time skips) → no step in progress: show the latest state.
      const alpha = state.clock.paused ? 1 : Math.min(1, Math.max(0, engine.stepAlpha));
      motion.rendered.lerpVectors(motion.from, motion.to, alpha);
    }
    const dx = motion.rendered.x - prevX;
    const dz = motion.rendered.y - prevZ;
    g.position.set(motion.rendered.x, FLOOR_Y, motion.rendered.y);
    motion.world.copy(g.position);

    // 2) Facing: follow the walking direction, otherwise the logical heading.
    const target = dx * dx + dz * dz > 1e-8 ? Math.atan2(dx, dz) : e.heading;
    let diff = target - motion.heading;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    motion.heading += diff * (1 - Math.exp(-TURN_RATE * delta));
    g.rotation.y = motion.heading;

    // 3) Animation from the visual state.
    const visual =
      realWalk === null ? visualStateFor(e, slotKindOf) : realWalk ? 'WALK' : 'STAND_IDLE';
    // The clips seat the pelvis ~5 cm into our chairs: lift the body while seated.
    const lift = isSeated(visual) || animator.transitioning ? SEAT_LIFT : 0;
    motion.lift += (lift - motion.lift) * (1 - Math.exp(-8 * delta));
    instance.root.position.y = motion.lift;
    animator.setState(visual);
    const { paused, speed } = state.clock;
    const simRate = paused ? 0 : speed;
    let rate = 1;
    if (visual === 'WALK') rate = (realTime ? 1 : simRate) * WALK_CLIP_RATE;
    else if (animator.transitioning) rate = Math.max(simRate, 1);
    animator.update(delta * rate);
    const typing = visual === 'SIT_WORK' && !animator.transitioning ? 1 : 0;
    motion.typing += (typing - motion.typing) * (1 - Math.exp(-5 * delta));
    applyTyping(
      instance.bones,
      clock.elapsedTime + extras.phase * 10,
      e.status === 'FOCUSED',
      motion.typing,
    );

    // 4) Status marker above the head.
    const targetY = isSeated(visual) ? 1.65 : 2.15;
    motion.bubbleY += (targetY - motion.bubbleY) * (1 - Math.exp(-6 * delta));
    if (bubble.current) {
      bubble.current.position.y =
        motion.bubbleY + Math.sin(clock.elapsedTime * 2 + extras.phase * 6) * 0.05;
      bubble.current.rotation.y = clock.elapsedTime * 0.8 + extras.phase * 6;
    }
  });

  return (
    <group
      ref={group}
      position={[employee.position.x, FLOOR_Y, employee.position.z]}
      rotation={[0, employee.heading, 0]}
      userData={{ entityId: id }}
    >
      <primitive object={instance.root} />
      {/* Cheap picking proxy: skinned-mesh raycasts are expensive and imprecise. */}
      <mesh
        position={[0, 0.85, -0.1]}
        visible={false}
        onClick={(ev) => {
          ev.stopPropagation();
          useUiStore.getState().select({ kind: 'employee', id });
        }}
        onPointerOver={(ev) => {
          ev.stopPropagation();
          useUiStore.getState().hover(id);
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          useUiStore.getState().hover(null);
          document.body.style.cursor = '';
        }}
      >
        <boxGeometry args={[0.6, 1.7, 0.7]} />
        <meshBasicMaterial />
      </mesh>
      <HighlightContext.Provider value={highlight}>
        <SelectionRing radius={0.55} />
      </HighlightContext.Provider>
      <mesh
        ref={bubble}
        geometry={GEO.octa}
        material={material(STATUS_COLOR[employee.status], STATUS_COLOR[employee.status], 0.5)}
        scale={0.16}
      />
    </group>
  );
});
