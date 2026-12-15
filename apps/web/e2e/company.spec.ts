import { expect, type Page, test } from '@playwright/test';
import { openApp } from './setup.ts';

/**
 * Phases 3–4 acceptance: the company runs on its own (routine, dailies, tasks), the
 * director manages their day, projects and hiring from the side panel, and the session
 * survives a reload. The engine is driven through the dev hook `__sim` for speed.
 */
type Emp = {
  id: string;
  name: string;
  status: string;
  employment: string;
  workstationId: string | null;
  location: { roomId: string | null };
  meetingId: string | null;
};
type State = {
  clock: { minute: number };
  employees: Record<string, Emp>;
  meetings: Record<string, { id: string; title: string; status: string; roomId: string }>;
  candidates: Record<string, { id: string; status: string; employeeId: string | null }>;
  positions: Record<string, { id: string; status: string }>;
  directorTasks: Record<string, { title: string; status: string }>;
  agenda: Record<string, { title: string }>;
  projects: Record<string, { name: string }>;
  tasks: Record<string, { title: string; projectId: string }>;
};
type Sim = {
  dispatch: (c: unknown) => { ok: boolean };
  step: (n: number) => void;
  getState: () => State;
  save: () => boolean;
  restored: boolean;
};

const consoleErrors = new WeakMap<Page, string[]>();

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  consoleErrors.set(page, errors);
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  await openApp(page);
  await expect(page.getByTestId('company-name')).toHaveText('Forja Digital');
  await sim(page, (s) => s.dispatch({ type: 'PauseSimulation' }));
});

test.afterEach(async ({ page }) => {
  expect(consoleErrors.get(page)).toEqual([]);
});

function sim<T>(page: Page, fn: (s: Sim) => T): Promise<T> {
  return page.evaluate(`(${fn.toString()})(window.__sim)`) as Promise<T>;
}

/** Steps the paused engine up to `hh:mm` of the first day (start = 08:00). */
function stepToTime(page: Page, hh: number, mm = 0) {
  return page.evaluate(
    (target) => {
      const s = (window as unknown as { __sim: Sim }).__sim;
      s.step(Math.max(0, target - s.getState().clock.minute));
    },
    (hh - 8) * 60 + mm,
  );
}

test("the assistant prepares the director's day and the director manages it", async ({ page }) => {
  await page.getByTestId('tab-day').click();
  await stepToTime(page, 8, 10);
  await expect(page.getByTestId('briefing')).toBeVisible();
  // Seeded agenda (client meeting, event, reminder) is listed.
  await expect(page.getByTestId('agenda-item').first()).toBeVisible();

  // New personal task, then done.
  await page.getByTestId('dtask-input').fill('Revisar proposta e2e');
  await page.getByTestId('dtask-add').click();
  const item = page.getByTestId('dtask-item').filter({ hasText: 'Revisar proposta e2e' });
  await expect(item).toBeVisible();
  await item.locator('[data-testid^="dtask-done-"]').click();
  await expect
    .poll(() =>
      sim(
        page,
        (s) =>
          Object.values(s.getState().directorTasks).find((t) => t.title === 'Revisar proposta e2e')
            ?.status,
      ),
    )
    .toBe('DONE');

  // New appointment in the agenda.
  await page.getByTestId('agenda-new').click();
  await page.getByTestId('event-title').fill('Ligação e2e');
  await page.getByTestId('event-time').fill('15:30');
  await page.getByTestId('event-submit').click();
  await expect(page.getByTestId('event-modal')).toHaveCount(0);
  await expect(page.getByTestId('agenda-item').filter({ hasText: 'Ligação e2e' })).toBeVisible();
});

test('the director creates a project and a task in it', async ({ page }) => {
  await page.getByTestId('tab-projects').click();
  await page.getByTestId('project-new').click();
  await page.getByTestId('project-name').fill('Loja virtual e2e');
  await page.getByTestId('project-client').fill('Cliente Teste');
  await page.getByTestId('project-submit').click();
  const project = page.getByTestId('project-item').filter({ hasText: 'Loja virtual e2e' });
  await expect(project).toBeVisible();
  await project.getByRole('button').first().click();
  await project.getByTestId('task-title').fill('Tela de checkout');
  await project.getByTestId('task-submit').click();
  await expect(
    project.getByTestId('task-item').filter({ hasText: 'Tela de checkout' }),
  ).toBeVisible();
});

test('the engineering daily gathers its people in the meeting room', async ({ page }) => {
  await stepToTime(page, 9, 40);
  const state = await sim(page, (s) => s.getState());
  const daily = Object.values(state.meetings).find(
    (m) => m.status === 'IN_PROGRESS' && m.roomId === 'room.meeting',
  );
  expect(daily).toBeTruthy();
  const inside = Object.values(state.employees).filter(
    (e) => e.meetingId === daily?.id && e.status === 'IN_MEETING',
  );
  expect(inside.length).toBeGreaterThanOrEqual(4);
  for (const e of inside) expect(e.location.roomId).toBe('room.meeting');
});

test('people go home at the end of the day and their avatars disappear', async ({ page }) => {
  await stepToTime(page, 19, 30);
  const present = await sim(
    page,
    (s) =>
      Object.values(s.getState().employees).filter(
        (e) => e.employment === 'STAFF' && e.location.roomId !== null,
      ).length,
  );
  expect(present).toBe(0);
  await expect(page.getByTestId('sim-clock')).toContainText('19:30');
});

test('the session survives a page reload', async ({ page }) => {
  await stepToTime(page, 10, 0);
  await page.getByTestId('tab-day').click();
  await page.getByTestId('dtask-input').fill('Persistida e2e');
  await page.getByTestId('dtask-add').click();
  const minute = await sim(page, (s) => {
    s.save();
    return s.getState().clock.minute;
  });
  await page.reload();
  await expect(page.getByTestId('company-name')).toHaveText('Forja Digital');
  expect(await sim(page, (s) => s.restored)).toBe(true);
  const after = await sim(page, (s) => s.getState());
  expect(after.clock.minute).toBeGreaterThanOrEqual(minute);
  expect(Object.values(after.directorTasks).some((t) => t.title === 'Persistida e2e')).toBe(true);
});

test('hiring: open a position, interview a candidate and hire them', async ({ page }) => {
  await page.getByTestId('tab-hiring').click();
  // With no positions yet the form opens by itself.
  await expect(page.getByTestId('position-form')).toBeVisible();
  await page.getByTestId('position-open').click();
  const position = page.getByTestId('position-item').first();
  await expect(position.locator('[data-testid^="candidate-"]')).toHaveCount(3);

  const first = position.locator('[data-testid^="candidate-"]').first();
  await first.getByTestId('interview-time').fill('14:00');
  await first.getByTestId('schedule-interview').click();
  await expect(first).toContainText('Entrevista');

  // The visitor arrives, is interviewed in the interview room and waits at reception.
  await stepToTime(page, 14, 50);
  await expect(first.getByTestId('interview-result')).toBeVisible();
  const staffBefore = await sim(
    page,
    (s) => Object.values(s.getState().employees).filter((e) => e.employment === 'STAFF').length,
  );
  await first.getByTestId('hire').click();
  await expect
    .poll(() =>
      sim(
        page,
        (s) => Object.values(s.getState().employees).filter((e) => e.employment === 'STAFF').length,
      ),
    )
    .toBe(staffBefore + 1);
  // The new hire walks to their desk.
  await stepToTime(page, 15, 30);
  const hired = await sim(page, (s) => {
    const st = s.getState();
    const c = Object.values(st.candidates).find((x) => x.status === 'HIRED');
    return c?.employeeId ? st.employees[c.employeeId] : null;
  });
  expect(hired?.workstationId).toBeTruthy();
  expect(hired?.location.roomId).not.toBeNull();
});

test('dismissing an employee frees their desk', async ({ page }) => {
  await page.getByTestId('employee-emp_5').click();
  await page.getByTestId('inspector-manage').locator('summary').click();
  await page.getByTestId('dismiss').click();
  await page.getByTestId('dismiss-confirm').click();
  await stepToTime(page, 9, 30);
  const gone = await sim(page, (s) => s.getState().employees.emp_5 === undefined);
  expect(gone).toBe(true);
  await expect(page.getByTestId('employee-emp_5')).toHaveCount(0);
});
