import { describe, expect, it } from 'vitest';
import { seedDemoCompany } from '../src/application/seed.ts';
import {
  HAIR_STYLES,
  isValidAppearance,
  randomAppearance,
  SKIN_TONE_COUNT,
} from '../src/domain/employees/appearance.ts';
import { INITIAL_LAYOUT } from '../src/domain/world/initial-layout.ts';
import { SimulationEngine } from '../src/simulation/engine/simulation-engine.ts';
import { createRandomSource } from '../src/simulation/rng/rng.ts';

const engine = () => {
  const e = new SimulationEngine({
    layout: INITIAL_LAYOUT,
    seed: 'a',
    behaviors: [],
    wallClock: () => 0,
  });
  seedDemoCompany(e);
  return e;
};

describe('employee appearance', () => {
  it('validates shape and ranges', () => {
    const ok = { body: 'BODY_A', skinTone: 0, hairStyle: 'LONG', hairColor: '#aabbcc' };
    expect(isValidAppearance(ok)).toBe(true);
    expect(isValidAppearance({ ...ok, skinTone: SKIN_TONE_COUNT })).toBe(false);
    expect(isValidAppearance({ ...ok, skinTone: 1.5 })).toBe(false);
    expect(isValidAppearance({ ...ok, hairStyle: 'MOHAWK' })).toBe(false);
    expect(isValidAppearance({ ...ok, hairColor: 'red' })).toBe(false);
    expect(isValidAppearance({ ...ok, body: 'X' })).toBe(false);
    expect(isValidAppearance(null)).toBe(false);
  });

  it('random defaults are valid and deterministic', () => {
    const a = createRandomSource({ rngState: 42 });
    const b = createRandomSource({ rngState: 42 });
    for (let i = 0; i < 50; i++) {
      const x = randomAppearance(a);
      expect(isValidAppearance(x)).toBe(true);
      expect(randomAppearance(b)).toEqual(x);
    }
  });

  it('the seed gives everyone an explicit appearance', () => {
    const s = engine().getState();
    for (const e of Object.values(s.employees)) expect(isValidAppearance(e.appearance)).toBe(true);
    expect(s.employees.emp_1?.appearance.hairStyle).toBe('LONG');
  });

  it('UpdateEmployeeAppearance merges, validates and emits', () => {
    const e = engine();
    const r = e.dispatch({
      type: 'UpdateEmployeeAppearance',
      employeeId: 'emp_1',
      appearance: { hairStyle: 'BUNS' },
    });
    expect(r.ok && r.value.map((ev) => ev.type)).toEqual(['EmployeeAppearanceChanged']);
    expect(e.getState().employees.emp_1?.appearance).toMatchObject({
      hairStyle: 'BUNS',
      body: 'BODY_B',
    });
    expect(
      e.dispatch({
        type: 'UpdateEmployeeAppearance',
        employeeId: 'emp_1',
        appearance: { skinTone: 9 },
      }),
    ).toEqual({ ok: false, error: { code: 'INVALID_APPEARANCE' } });
    expect(
      e.dispatch({
        type: 'UpdateEmployeeAppearance',
        employeeId: 'emp_1',
        appearance: { hairStyle: 'BUNS' },
      }),
    ).toEqual({ ok: false, error: { code: 'NO_CHANGE' } });
    expect(HAIR_STYLES.length).toBeGreaterThan(4);
  });

  it('CreateEmployee rejects an invalid appearance', () => {
    const e = engine();
    const dept = Object.keys(e.getState().departments)[0] as string;
    const r = e.dispatch({
      type: 'CreateEmployee',
      name: 'Nova',
      role: 'QA_ENGINEER',
      seniority: 'JUNIOR',
      departmentId: dept,
      managerId: null,
      workstationId: null,
      appearance: { body: 'BODY_A', skinTone: -1, hairStyle: 'LONG', hairColor: '#000000' },
    });
    expect(r).toEqual({ ok: false, error: { code: 'INVALID_APPEARANCE' } });
  });
});
