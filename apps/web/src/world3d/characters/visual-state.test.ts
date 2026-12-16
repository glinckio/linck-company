import type { DeepReadonly, Employee, Movement, SlotKind } from '@empresa/core';
import { describe, expect, it } from 'vitest';
import { CLIPS, clipPlan, isSeated, VISUAL_STATES, visualStateFor } from './visual-state.ts';

const SLOTS: Record<string, SlotKind> = { 'chair#seat': 'SIT', 'coffee#use': 'USE' };
const kindOf = (id: string) => SLOTS[id];

function employee(patch: Partial<Employee>): DeepReadonly<Employee> {
  return {
    id: 'emp_1',
    name: 'Teste',
    role: 'BACKEND_DEVELOPER',
    seniority: 'MID',
    departmentId: 'dept_1',
    managerId: null,
    workstationId: null,
    status: 'AVAILABLE',
    location: { roomId: 'room.x', waypointId: 'wp.x', slotId: 'chair#seat' },
    position: { x: 0, z: 0 },
    heading: 0,
    movement: null,
    appearance: { body: 'BODY_A', skinTone: 0, hairStyle: 'SHORT', hairColor: '#2a211c' },
    hiredAtMinute: 0,
    employment: 'STAFF',
    skills: [],
    routine: null,
    routineIntent: 'DESK',
    currentTaskId: null,
    meetingId: null,
    departing: false,
    agent: null,
    ...patch,
  };
}

const walking = (delay: number): Movement => ({
  path: [],
  segment: 0,
  progress: 0,
  delay,
  targetRoomId: 'room.y',
  targetSlotId: null,
  targetWaypointId: 'wp.y',
  exits: false,
  targetHeading: 0,
  arrivalStatus: 'AVAILABLE',
  reason: 't',
});

describe('visualStateFor', () => {
  it('maps seated statuses to sitting variants', () => {
    expect(visualStateFor(employee({ status: 'WORKING' }), kindOf)).toBe('SIT_WORK');
    expect(visualStateFor(employee({ status: 'FOCUSED' }), kindOf)).toBe('SIT_WORK');
    expect(visualStateFor(employee({ status: 'IN_MEETING' }), kindOf)).toBe('SIT_TALK');
    expect(visualStateFor(employee({ status: 'ON_BREAK' }), kindOf)).toBe('SIT_IDLE');
  });

  it('walks while moving, standing up first when leaving a seat', () => {
    expect(visualStateFor(employee({ status: 'WALKING', movement: walking(1) }), kindOf)).toBe(
      'STAND_UP',
    );
    expect(visualStateFor(employee({ status: 'WALKING', movement: walking(0) }), kindOf)).toBe(
      'WALK',
    );
  });

  it('uses objects and stands when there is no seat', () => {
    const atCoffee = employee({
      status: 'ON_BREAK',
      location: { roomId: 'r', waypointId: 'w', slotId: 'coffee#use' },
    });
    expect(visualStateFor(atCoffee, kindOf)).toBe('USE');
    const standing = employee({ location: { roomId: 'r', waypointId: 'w', slotId: null } });
    expect(visualStateFor(standing, kindOf)).toBe('STAND_IDLE');
    expect(visualStateFor({ ...standing, status: 'IN_MEETING' }, kindOf)).toBe('STAND_TALK');
  });
});

describe('clipPlan', () => {
  it('plays the sit-down intro only when arriving at a seat', () => {
    expect(clipPlan('WALK', 'SIT_TALK')).toEqual({
      intro: CLIPS.sitEnter,
      loop: CLIPS.sitTalk,
      holdLast: false,
    });
    expect(clipPlan('SIT_IDLE', 'SIT_WORK').intro).toBeNull();
    // First frame (no previous state): already seated, no intro.
    expect(clipPlan(null, 'SIT_WORK').intro).toBeNull();
  });

  it('stands up with a held one-shot and walks with a loop', () => {
    expect(clipPlan('SIT_WORK', 'STAND_UP')).toEqual({
      intro: null,
      loop: CLIPS.sitExit,
      holdLast: true,
    });
    expect(clipPlan('STAND_UP', 'WALK').loop).toBe(CLIPS.walk);
    expect(clipPlan('STAND_UP', 'WALK', true).loop).toBe(CLIPS.walkFormal);
  });

  it('has a plan for every state, using only clips we ship', () => {
    const shipped = new Set<string>(Object.values(CLIPS));
    for (const next of VISUAL_STATES) {
      const plan = clipPlan('WALK', next);
      expect(shipped.has(plan.loop)).toBe(true);
      if (plan.intro) expect(shipped.has(plan.intro)).toBe(true);
      expect(isSeated(next)).toBe(next.startsWith('SIT_'));
    }
  });
});
