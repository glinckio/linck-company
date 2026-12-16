import { expect, type Page, test } from '@playwright/test';
import { openApp } from './setup.ts';

/**
 * Phase 2 acceptance: rigged characters walk, sit, stand up, work (type), meet, change
 * rooms; several move at once and never share a seat. The engine is driven through the
 * dev hooks (`__sim`) to keep the tests fast and deterministic; the 3D scene is inspected
 * through `__scene` (dev only).
 */
type Emp = {
  id: string;
  status: string;
  position: { x: number; z: number };
  location: { roomId: string | null; slotId: string | null };
  movement: { targetSlotId: string | null } | null;
  appearance: { hairStyle: string };
};
type Sim = {
  dispatch: (c: unknown) => { ok: boolean };
  step: (n: number) => void;
  getState: () => { employees: Record<string, Emp>; occupancy: Record<string, string> };
};

const consoleErrors = new WeakMap<Page, string[]>();

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  consoleErrors.set(page, errors);
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  await openApp(page);
  await expect(page.locator('[data-testid="scene"] canvas')).toBeVisible();
  // Wait until the rigged characters are in the scene (GLBs loaded).
  await expect.poll(() => avatarCount(page), { timeout: 20_000 }).toBe(14);
  await sim(page, (s) => s.dispatch({ type: 'PauseSimulation' }));
  // These tests drive people by hand: clear the seeded calendar (dailies, client meeting)
  // so scheduled meetings don't pull anyone away mid-test.
  await sim(page, (s) => {
    const st = s.getState() as unknown as {
      recurringMeetings: Record<string, unknown>;
      meetings: Record<string, { status: string }>;
    };
    for (const id of Object.keys(st.recurringMeetings)) {
      s.dispatch({ type: 'DeleteRecurringMeeting', recurringMeetingId: id });
    }
    for (const [id, m] of Object.entries(st.meetings)) {
      if (m.status !== 'DONE' && m.status !== 'CANCELLED') {
        s.dispatch({ type: 'CancelMeeting', meetingId: id });
      }
    }
  });
});

test.afterEach(async ({ page }) => {
  expect(consoleErrors.get(page)).toEqual([]);
});

function sim<T>(page: Page, fn: (s: Sim) => T): Promise<T> {
  return page.evaluate(`(${fn.toString()})(window.__sim)`) as Promise<T>;
}

function avatarCount(page: Page) {
  return page.evaluate(() => {
    let n = 0;
    (
      window as unknown as { __scene?: { traverse: (f: (o: unknown) => void) => void } }
    ).__scene?.traverse((o) => {
      const obj = o as {
        userData?: { entityId?: string };
        getObjectByName?: (n: string) => unknown;
      };
      if (obj.userData?.entityId?.startsWith('emp_') && obj.getObjectByName?.('pelvis')) n++;
    });
    return n;
  });
}

/** Rendered avatar data: group position and the right hand in avatar-local space. */
function avatar(page: Page, id: string) {
  return page.evaluate((entityId) => {
    type O = {
      userData: { entityId?: string };
      position: { x: number; z: number; clone: () => O['position'] };
      getObjectByName: (n: string) => {
        getWorldPosition: (v: unknown) => { x: number; y: number; z: number };
      };
      worldToLocal: (v: unknown) => { x: number; y: number; z: number };
    };
    let g: O | null = null;
    (window as unknown as { __scene: { traverse: (f: (o: O) => void) => void } }).__scene.traverse(
      (o) => {
        if (o.userData?.entityId === entityId) g = o;
      },
    );
    if (!g) return null;
    const grp = g as O;
    const V = (grp.position as unknown as { constructor: new () => unknown }).constructor;
    const hand = grp.worldToLocal(grp.getObjectByName('hand_r').getWorldPosition(new V()));
    return { x: grp.position.x, z: grp.position.z, handY: hand.y, handZ: hand.z };
  }, id);
}

test('an employee walks to the meeting room, sits and meets', async ({ page }) => {
  await page.getByText('Larissa Couto', { exact: true }).first().click();
  await sim(page, (s) =>
    s.dispatch({
      type: 'MoveEmployee',
      employeeId: 'emp_5',
      destination: { kind: 'ROOM', roomId: 'room.meeting' },
    }),
  );
  await expect(page.getByTestId('inspector-status')).toHaveText('Caminhando');
  const start = await avatar(page, 'emp_5');

  // Partway: the rendered avatar left the desk.
  await sim(page, (s) => s.step(8));
  await expect
    .poll(async () => {
      const a = await avatar(page, 'emp_5');
      return a && start ? Math.hypot(a.x - start.x, a.z - start.z) : 0;
    })
    .toBeGreaterThan(3);

  await sim(page, (s) => s.step(40));
  await expect(page.getByTestId('inspector-status')).toHaveText('Em reunião');
  const e = await sim(page, (s) => s.getState().employees.emp_5);
  expect(e?.location.roomId).toBe('room.meeting');
  expect(e?.location.slotId).toMatch(/^chair\.meeting\./);
  // The avatar is drawn where the engine says it is.
  await expect
    .poll(async () => {
      const a = await avatar(page, 'emp_5');
      return a && e ? Math.hypot(a.x - e.position.x, a.z - e.position.z) : 99;
    })
    .toBeLessThan(0.01);

  // Back to the desk: stands up, walks, sits and works again.
  await sim(page, (s) =>
    s.dispatch({ type: 'MoveEmployee', employeeId: 'emp_5', destination: { kind: 'WORKSTATION' } }),
  );
  // Arrival sets WORKING; the work behavior may then toggle WORKING/AVAILABLE/FOCUSED.
  await sim(page, (s) => s.step(60));
  const back = await sim(page, (s) => s.getState().employees.emp_5);
  expect(back?.location.slotId).toBe('ws.eng.5.chair#seat');
  expect(back?.movement).toBeNull();
  expect(['WORKING', 'AVAILABLE', 'FOCUSED']).toContain(back?.status);
});

test('working employees type on the keyboard (hands on the desk)', async ({ page }) => {
  await sim(page, (s) =>
    s.dispatch({ type: 'ChangeEmployeeStatus', employeeId: 'emp_1', to: 'WORKING', reason: 'e2e' }),
  );
  // The typing pose fades in over a fraction of a second.
  // Hands move forward over the desk and up to its height.
  await expect.poll(async () => (await avatar(page, 'emp_1'))?.handZ ?? 0).toBeGreaterThan(0.12);
  expect((await avatar(page, 'emp_1'))?.handY).toBeGreaterThan(0.78);

  await sim(page, (s) =>
    s.dispatch({
      type: 'ChangeEmployeeStatus',
      employeeId: 'emp_1',
      to: 'AVAILABLE',
      reason: 'e2e',
    }),
  );
  // Back to the seated idle pose: hands in the lap.
  await expect.poll(async () => (await avatar(page, 'emp_1'))?.handZ ?? 1).toBeLessThan(0);
});

test('calling a meeting moves several people at once without sharing seats', async ({ page }) => {
  await page.locator('select').filter({ hasText: 'Ir para sala' }).selectOption('room.meeting');
  await page.getByTestId('meeting-call').click();
  // Count only people heading to the meeting (a coffee break may already be under way).
  const walking = await sim(
    page,
    (s) =>
      Object.values(s.getState().employees).filter(
        (e) => (e.movement as { targetRoomId?: string } | null)?.targetRoomId === 'room.meeting',
      ).length,
  );
  expect(walking).toBe(4);
  await sim(page, (s) => s.step(60));
  const state = await sim(page, (s) => s.getState());
  const inMeeting = Object.values(state.employees).filter((e) => e.status === 'IN_MEETING');
  expect(inMeeting).toHaveLength(4);
  const seats = inMeeting.map((e) => e.location.slotId);
  expect(new Set(seats).size).toBe(4);
  const holders = Object.values(state.occupancy);
  expect(new Set(holders).size).toBe(holders.length);

  await page.getByTestId('meeting-end').click();
  await sim(page, (s) => s.step(60));
  const after = await sim(
    page,
    (s) => Object.values(s.getState().employees).filter((e) => e.status === 'IN_MEETING').length,
  );
  expect(after).toBe(0);
});

test('a changed appearance rebuilds the character', async ({ page }) => {
  await sim(page, (s) =>
    s.dispatch({
      type: 'UpdateEmployeeAppearance',
      employeeId: 'emp_1',
      appearance: { hairStyle: 'BUNS' },
    }),
  );
  await expect
    .poll(() => sim(page, (s) => s.getState().employees.emp_1?.appearance.hairStyle))
    .toBe('BUNS');
  // The rebuilt character is back in the scene.
  await expect.poll(() => avatarCount(page)).toBe(14);
});

test('a full room rejects one more person', async ({ page }) => {
  // Interview room has 4 seats (table + the HR desk); send 5 people.
  for (const id of ['emp_1', 'emp_2', 'emp_3', 'emp_4']) {
    await page.evaluate(
      (employeeId) =>
        (window as unknown as { __sim: Sim }).__sim.dispatch({
          type: 'MoveEmployee',
          employeeId,
          destination: { kind: 'ROOM', roomId: 'room.interview' },
        }),
      id,
    );
  }
  const r = await sim(page, (s) =>
    s.dispatch({
      type: 'MoveEmployee',
      employeeId: 'emp_5',
      destination: { kind: 'ROOM', roomId: 'room.interview' },
    }),
  );
  expect(r.ok).toBe(false);
});
