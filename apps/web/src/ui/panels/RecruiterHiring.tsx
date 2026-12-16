import {
  type Candidate,
  type DeepReadonly,
  type JobPosition,
  ROLES,
  type Role,
  SENIORITIES,
  type Seniority,
} from '@empresa/core';
import { useState } from 'react';
import { useSimStore } from '../../bridge/sim-store.ts';
import { simulationHost } from '../../bridge/simulation-host.ts';
import { whenLabel } from '../shared/time.ts';
import { btn, btnPrimary, describeError, input } from '../shared/ui.tsx';
import { ROLE_LABEL, SENIORITY_LABEL } from '../theme/labels.ts';

function run(command: Parameters<typeof simulationHost.dispatch>[0]): string | null {
  const r = simulationHost.dispatch(command);
  return r.ok ? null : describeError(r.error);
}

const HIREABLE_ROLES = ROLES.filter((r) => r !== 'EXECUTIVE_ASSISTANT');
const card = 'mt-3 rounded-xl border border-line bg-paper-2/40 p-3';

/**
 * Hiring, inside the HR employee's inspector: the director only opens a position; the
 * recruiter interviews the candidates in the interview room and hires the best one.
 */
export function RecruiterHiring({ recruiterId }: { recruiterId: string }) {
  const positions = useSimStore((s) => s.positions);
  const own = positions.filter((p) => p.recruiterId === recruiterId);
  const [creating, setCreating] = useState(false);
  const sorted = [...own].sort(
    (a, b) =>
      Number(b.status === 'OPEN') - Number(a.status === 'OPEN') ||
      b.openedAtMinute - a.openedAtMinute,
  );
  return (
    <section data-testid="hiring" className={card}>
      <div className="flex items-center justify-between">
        <h4 className="text-[10px] font-semibold tracking-widest text-ink-soft uppercase">
          Contratação
        </h4>
        <button
          type="button"
          data-testid="position-new"
          className={btn}
          onClick={() => setCreating((c) => !c)}
        >
          {creating ? 'Fechar' : '+ Vaga'}
        </button>
      </div>
      {creating && <PositionForm recruiterId={recruiterId} onDone={() => setCreating(false)} />}
      {sorted.length === 0 && !creating && (
        <p className="mt-2 text-xs text-ink-soft">
          Nenhuma vaga. Abra uma e o RH entrevista e contrata sozinho.
        </p>
      )}
      <ul className="mt-2 space-y-2">
        {sorted.slice(0, 4).map((p) => (
          <PositionCard key={p.id} position={p} />
        ))}
      </ul>
    </section>
  );
}

function PositionForm({ recruiterId, onDone }: { recruiterId: string; onDone: () => void }) {
  const departments = useSimStore((s) => s.departments);
  const [role, setRole] = useState<Role>('FULLSTACK_DEVELOPER');
  const [departmentId, setDepartmentId] = useState(
    () => departments.find((d) => d.kind === 'ENGINEERING')?.id ?? departments[0]?.id ?? '',
  );
  const [seniority, setSeniority] = useState<Seniority>('MID');
  const [skills, setSkills] = useState('TypeScript, React');
  const [error, setError] = useState<string | null>(null);
  const submit = () => {
    const message = run({
      type: 'OpenJobPosition',
      title: `${ROLE_LABEL[role]} ${SENIORITY_LABEL[seniority]}`,
      role,
      departmentId,
      seniority,
      skills: skills
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      recruiterId,
    });
    if (message) setError(message);
    else onDone();
  };
  return (
    <div
      data-testid="position-form"
      className="mt-2 space-y-1.5 rounded-xl border border-line bg-paper p-2"
    >
      <select
        data-testid="position-role"
        aria-label="Cargo"
        className={input}
        value={role}
        onChange={(e) => setRole(e.target.value as Role)}
      >
        {HIREABLE_ROLES.map((r) => (
          <option key={r} value={r}>
            {ROLE_LABEL[r]}
          </option>
        ))}
      </select>
      <div className="flex gap-1">
        <select
          data-testid="position-dept"
          aria-label="Departamento"
          className={input}
          value={departmentId}
          onChange={(e) => setDepartmentId(e.target.value)}
        >
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Senioridade"
          className={input}
          value={seniority}
          onChange={(e) => setSeniority(e.target.value as Seniority)}
        >
          {SENIORITIES.map((s) => (
            <option key={s} value={s}>
              {SENIORITY_LABEL[s]}
            </option>
          ))}
        </select>
      </div>
      <input
        aria-label="Competências"
        className={input}
        placeholder="Competências, separadas por vírgula"
        value={skills}
        onChange={(e) => setSkills(e.target.value)}
      />
      {error && <p className="text-xs text-accent">{error}</p>}
      <button type="button" data-testid="position-open" className={btnPrimary} onClick={submit}>
        Abrir vaga
      </button>
    </div>
  );
}

const STAGE: Record<Candidate['status'], string> = {
  APPLIED: 'Na fila',
  INTERVIEW_SCHEDULED: 'Entrevista',
  INTERVIEWED: 'Entrevistado',
  HIRED: 'Contratado',
  REJECTED: 'Não seguiu',
};

function PositionCard({ position }: { position: DeepReadonly<JobPosition> }) {
  const candidates = useSimStore((s) => s.candidates);
  const departments = useSimStore((s) => s.departments);
  const meetings = useSimStore((s) => s.meetings);
  const employees = useSimStore((s) => s.employees);
  const startDate = useSimStore((s) => s.startDate);
  const day = useSimStore((s) => s.day);
  const [message, setMessage] = useState<string | null>(null);
  const own = position.candidateIds
    .map((id) => candidates.find((c) => c.id === id))
    .filter((c): c is DeepReadonly<Candidate> => c !== undefined)
    .filter((c) => position.status !== 'OPEN' || c.status !== 'REJECTED');
  const dept = departments.find((d) => d.id === position.departmentId);
  const open = position.status === 'OPEN';
  const hired = employees.find((e) => e.id === position.hiredEmployeeId);
  return (
    <li data-testid="position-item" className="rounded-lg bg-paper p-2 text-xs">
      <div className="flex items-start justify-between gap-2">
        <span>
          <span className="font-semibold">{position.title}</span>
          <span className="block text-[10px] text-ink-soft">{dept?.name}</span>
        </span>
        <span
          data-testid="position-status"
          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${open ? 'bg-accent/20 text-accent' : 'bg-line text-ink-soft'}`}
        >
          {open ? 'Em andamento' : position.status === 'FILLED' ? 'Preenchida' : 'Encerrada'}
        </span>
      </div>
      {hired && (
        <p className="mt-1 text-[11px]">
          Contratado(a): <b>{hired.name}</b>
        </p>
      )}
      {open && (
        <ul className="mt-2 space-y-1">
          {own.map((c) => {
            const meeting = meetings.find((m) => m.id === c.interviewMeetingId);
            return (
              <li key={c.id} data-testid={`candidate-${c.id}`} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate">{c.name}</span>
                <span className="shrink-0 text-[10px] text-ink-soft">
                  {c.status === 'INTERVIEW_SCHEDULED' && meeting
                    ? whenLabel(startDate, day, meeting.startMinute)
                    : c.status === 'INTERVIEWED'
                      ? `Nota ${c.interviewScore}`
                      : STAGE[c.status]}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {open && (
        <button
          type="button"
          data-testid="position-close"
          className="mt-2 text-[10px] text-ink-soft hover:text-accent"
          onClick={() => setMessage(run({ type: 'CloseJobPosition', positionId: position.id }))}
        >
          Encerrar vaga
        </button>
      )}
      {message && <p className="text-[11px] text-accent">{message}</p>}
    </li>
  );
}
