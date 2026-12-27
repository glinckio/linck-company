import type {
  AccountBalance,
  ExpectedItem,
  FinanceEntry,
  FinanceNote,
  RecurringItem,
  UsualSpending,
} from '../finance/book.ts';
import type { TurnRequest } from './validate.ts';

/**
 * A profile's "desk" (ADR-0021, ADR-0022): server-side data the runner adds to the turn and
 * the actions the agent may take. The browser never sends either.
 */
export type TurnAction =
  // Accountant: done on the runner's finance book; the call shows an undo.
  | { kind: 'entry_added'; entry: FinanceEntry }
  | { kind: 'entry_removed'; entry: FinanceEntry }
  | { kind: 'entry_changed'; before: FinanceEntry; entry: FinanceEntry }
  // `entryIds`: entries the new item already made (its day had come); the undo removes them.
  | { kind: 'recurring_added'; item: RecurringItem; entryIds: string[] }
  | { kind: 'recurring_changed'; before: RecurringItem; item: RecurringItem }
  | { kind: 'expected_added'; item: ExpectedItem }
  | { kind: 'expected_changed'; before: ExpectedItem; item: ExpectedItem }
  | { kind: 'expected_confirmed'; item: ExpectedItem; entry: FinanceEntry }
  | { kind: 'expected_dropped'; item: ExpectedItem }
  | { kind: 'usual_set'; before: UsualSpending | null; item: UsualSpending }
  | { kind: 'usual_removed'; item: UsualSpending }
  | { kind: 'note_added'; note: FinanceNote }
  | { kind: 'note_removed'; note: FinanceNote }
  | { kind: 'balance_set'; balance: AccountBalance }
  // Recruiter: a job position, opened by the browser (people live in the simulation).
  | { kind: 'position_requested'; role: string; seniority: string; skills: string[] }
  // Project manager. Checked here, carried out by the browser (projects live in the
  // simulation; the browser holds the team): a project and a task start at once, a new
  // repository and a plan wait for the director's "Confirmar".
  | {
      kind: 'project_requested';
      name: string;
      client: string | null;
      repository: string | null;
      description: string;
    }
  | {
      kind: 'repo_requested';
      repoName: string;
      projectName: string;
      client: string | null;
      description: string;
    }
  | { kind: 'task_requested'; project: string; title: string; description: string }
  | { kind: 'plan_requested'; project: string; goal: string; budgetUsd: number }
  // Project manager, done here: reading code (read-only run) and studying a repository.
  | { kind: 'code_answered'; repository: string; question: string; answer: string }
  | { kind: 'study_started'; repository: string }
  | { kind: 'rejected'; reason: string };

export interface TurnDesk {
  /** Context the runner adds to the turn (data the browser must not be trusted with). */
  context(turn: TurnRequest): Promise<string>;
  /**
   * Applies the agent's `acoes`; invalid ones come back as `rejected`. `signal` aborts long
   * work (the director hung up or interrupted).
   */
  apply(actions: unknown[], turn: TurnRequest, signal?: AbortSignal): Promise<TurnAction[]>;
}

export const MAX_ACTIONS = 5;

export const REPOSITORY = /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/;
export const REPO_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,99}$/;

/** One line of free text, collapsed; null when missing or longer than `max`. */
export function oneLine(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null;
  const t = v.replace(/\s+/g, ' ').trim();
  return t && t.length <= max ? t : null;
}

export const asRecord = (raw: unknown): Record<string, unknown> =>
  (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;

export const validRepository = (v: unknown): string | null => {
  const repo = typeof v === 'string' ? v.trim() : '';
  return REPOSITORY.test(repo) && !repo.endsWith('.git') ? repo : null;
};
