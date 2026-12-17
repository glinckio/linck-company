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
  meetings: Record<
    string,
    { id: string; title: string; status: string; roomId: string; kind: string }
  >;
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

test('the director creates a project, concludes it and finds it by search', async ({ page }) => {
  test.slow();
  // Projects live in the development room's inspector.
  await page.getByTestId('cam-room').selectOption('room.engineering');
  await page.getByTestId('project-new').click();
  // A project is a GitHub repository: it takes the repository's name; the client is optional.
  await page.getByTestId('project-submit').click();
  await expect(page.getByTestId('project-form-error')).toContainText('dono/nome');
  await page.getByTestId('project-repository').fill('acme/loja-e2e');
  await page.getByTestId('project-client').fill('Cliente Teste');
  await page.getByTestId('project-submit').click();
  const project = page.getByTestId('project-item').filter({ hasText: 'loja-e2e' });
  await expect(project).toContainText('Cliente Teste');
  // The project opens in its own window; concluding it takes it off the room's list.
  await project.getByTestId('project-open').click();
  const modal = page.getByTestId('team-tasks');
  await expect(modal.getByTestId('project-status')).toHaveText('Em andamento');
  await modal.getByTestId('project-finish').click();
  await expect(modal.getByTestId('project-status')).toHaveText('Concluído');
  await page.keyboard.press('Escape');
  await expect(project).toHaveCount(0);
  // A finished project is still found by search, and can be reopened.
  await page.getByTestId('project-search').fill('loja');
  await expect(project).toContainText('Concluído');
  await project.getByTestId('project-open').click();
  await modal.getByTestId('project-reopen').click();
  await expect(modal.getByTestId('project-status')).toHaveText('Em andamento');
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

test('hiring: HR opens a position, interviews everyone and hires on her own', async ({ page }) => {
  await page.getByText('Sofia Andrade', { exact: true }).first().click();
  const hiring = page.getByTestId('hiring');
  await hiring.getByTestId('position-new').click();
  await hiring.getByTestId('position-open').click();
  const position = hiring.getByTestId('position-item').first();
  await expect(position.locator('[data-testid^="candidate-"]')).toHaveCount(3);
  await expect(position.getByTestId('position-status')).toHaveText('Em andamento');
  const staffBefore = await sim(
    page,
    (s) => Object.values(s.getState().employees).filter((e) => e.employment === 'STAFF').length,
  );

  // No director clicks: the recruiter schedules, interviews and decides.
  await stepToTime(page, 16, 0);
  await expect(position.getByTestId('position-status')).toHaveText('Preenchida');
  const state = await sim(page, (s) => s.getState());
  const interviews = Object.values(state.meetings).filter((m) => m.kind === 'INTERVIEW');
  expect(interviews.length).toBeGreaterThanOrEqual(3);
  expect(interviews.every((m) => m.roomId === 'room.interview')).toBe(true);
  expect(Object.values(state.employees).filter((e) => e.employment === 'STAFF').length).toBe(
    staffBefore + 1,
  );
  const hired = Object.values(state.candidates).find((c) => c.status === 'HIRED');
  expect(hired?.employeeId && state.employees[hired.employeeId]?.workstationId).toBeTruthy();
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
