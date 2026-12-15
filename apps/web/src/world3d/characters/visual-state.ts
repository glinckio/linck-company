import type { DeepReadonly, Employee, SlotKind } from '@empresa/core';

/**
 * What the body is doing on screen. Derived from business state every frame; it never
 * feeds back into the engine (business logic does not wait for animations).
 */
export const VISUAL_STATES = [
  'WALK',
  'STAND_UP',
  'SIT_IDLE',
  'SIT_WORK',
  'SIT_TALK',
  'STAND_IDLE',
  'STAND_TALK',
  'USE',
] as const;
export type VisualState = (typeof VISUAL_STATES)[number];

/** Clip names inside animations.glb (Quaternius Universal Animation Library, CC0). */
export const CLIPS = {
  idle: 'Idle_Loop',
  talk: 'Idle_Talking_Loop',
  walk: 'Walk_Loop',
  walkFormal: 'Walk_Formal_Loop',
  sitEnter: 'Sitting_Enter',
  sitExit: 'Sitting_Exit',
  sitIdle: 'Sitting_Idle_Loop',
  sitTalk: 'Sitting_Talking_Loop',
  interact: 'Interact',
} as const;
export type ClipName = (typeof CLIPS)[keyof typeof CLIPS];

export function visualStateFor(
  employee: DeepReadonly<Employee>,
  slotKindOf: (slotId: string) => SlotKind | undefined,
): VisualState {
  const m = employee.movement;
  if (m) return m.delay > 0 ? 'STAND_UP' : 'WALK';
  const slotKind = employee.location.slotId ? slotKindOf(employee.location.slotId) : undefined;
  const talking = employee.status === 'IN_MEETING' || employee.status === 'IN_INTERVIEW';
  if (slotKind === 'SIT') {
    if (employee.status === 'WORKING' || employee.status === 'FOCUSED') return 'SIT_WORK';
    return talking ? 'SIT_TALK' : 'SIT_IDLE';
  }
  if (slotKind === 'USE') return 'USE';
  return talking ? 'STAND_TALK' : 'STAND_IDLE';
}

export const isSeated = (s: VisualState) =>
  s === 'SIT_IDLE' || s === 'SIT_WORK' || s === 'SIT_TALK';

export interface ClipPlan {
  /** One-shot played first (e.g. sitting down), then `loop` takes over. */
  intro: ClipName | null;
  loop: ClipName;
  /** True when `loop` itself is a one-shot that should hold its last frame. */
  holdLast: boolean;
}

/** Which clips to play when the visual state changes from `prev` to `next`. */
export function clipPlan(
  prev: VisualState | null,
  next: VisualState,
  formalWalk = false,
): ClipPlan {
  const sittingDown = isSeated(next) && prev !== null && !isSeated(prev);
  const intro = sittingDown ? CLIPS.sitEnter : null;
  switch (next) {
    case 'WALK':
      return { intro: null, loop: formalWalk ? CLIPS.walkFormal : CLIPS.walk, holdLast: false };
    case 'STAND_UP':
      return { intro: null, loop: CLIPS.sitExit, holdLast: true };
    case 'SIT_IDLE':
    case 'SIT_WORK':
      return { intro, loop: CLIPS.sitIdle, holdLast: false };
    case 'SIT_TALK':
      return { intro, loop: CLIPS.sitTalk, holdLast: false };
    case 'STAND_TALK':
      return { intro: null, loop: CLIPS.talk, holdLast: false };
    case 'USE':
      return { intro: null, loop: CLIPS.interact, holdLast: false };
    case 'STAND_IDLE':
      return { intro: null, loop: CLIPS.idle, holdLast: false };
  }
}
