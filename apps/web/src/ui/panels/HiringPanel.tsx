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
import { useUiStore } from '../../bridge/ui-store.ts';
import { freeDesks } from '../shared/desks.ts';
import { minuteFromInput, suggestTime, whenLabel } from '../shared/time.ts';
import { btn, btnPrimary, describeError, input, SectionTitle } from '../shared/ui.tsx';
import { CANDIDATE_STATUS_LABEL, ROLE_LABEL, roomName, SENIORITY_LABEL } from '../theme/labels.ts';
import { panelBox } from './SidePanel.tsx';

function run(command: Parameters<typeof simulationHost.dispatch>[0]): string | null {
  const r = simulationHost.dispatch(command);
  return r.ok ? null : describeError(r.error);
}

const HIREABLE_ROLES = ROLES.filter((r) => r !== 'EXECUTIVE_ASSISTANT');

/** Phase 4: open positions, interview fictional candidates, hire. */
export function HiringPanel() {
  const positions = useSimStore((s) => s.positions);
  const [creating, setCreating] = useState(positions.length === 0);
  const sorted = [...positions].sort(
    (a, b) =>
      Number(b.status === 'OPEN') - Number(a.status === 'OPEN') ||
      b.openedAtMinute - a.openedAtMinute,
  );
  return (
    <section data-testid="hiring" className={panelBox}>
      <SectionTitle
        extra={
          <button
            type="button"
            data-testid="position-new"
            className={btn}
            onClick={() => setCreating((c) => !c)}
          >
            {creating ? 'Fechar' : '+ Vaga'}
          </button>
        }
      >
        Vagas
      </SectionTitle>
      {creating && <PositionForm onDone={() => setCreating(false)} />}
      {sorted.length === 0 && !creating && (
        <p className="text-xs text-ink-soft">Nenhuma vaga aberta.</p>
      )}
      <ul className="space-y-2">
        {sorted.map((p) => (
          <PositionCard key={p.id} position={p} />
        ))}
      </ul>
    </section>
  );
}

function PositionForm({ onDone }: { onDone: () => void }) {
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
    });
    if (message) setError(message);
    else onDone();
  };
  return (
    <div data-testid="position-form" className="mb-2 space-y-1.5 rounded-xl border border-line p-2">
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

function PositionCard({ position }: { position: DeepReadonly<JobPosition> }) {
  const candidates = useSimStore((s) => s.candidates);
  const departments = useSimStore((s) => s.departments);
  const own = position.candidateIds
    .map((id) => candidates.find((c) => c.id === id))
    .filter((c): c is DeepReadonly<Candidate> => c !== undefined);
  const dept = departments.find((d) => d.id === position.departmentId);
  const open = position.status === 'OPEN';
  return (
    <li data-testid="position-item" className="rounded-xl bg-paper-2 p-2 text-xs">
      <div className="flex items-start justify-between gap-2">
        <span>
          <span className="font-semibold">{position.title}</span>
          <span className="block text-[10px] text-ink-soft">
            {dept?.name} · {position.skills.join(', ') || 'sem competências definidas'}
          </span>
        </span>
        <span className="shrink-0 text-[10px] text-ink-soft">
          {open ? 'Aberta' : position.status === 'FILLED' ? 'Preenchida' : 'Encerrada'}
        </span>
      </div>
      {open && (
        <ul className="mt-2 space-y-1.5">
          {own.map((c) => (
            <CandidateCard key={c.id} candidate={c} />
          ))}
        </ul>
      )}
      {open && (
        <button
          type="button"
          className={`${btn} mt-2`}
          onClick={() => run({ type: 'CloseJobPosition', positionId: position.id })}
        >
          Encerrar vaga
        </button>
      )}
    </li>
  );
}

function CandidateCard({ candidate: c }: { candidate: DeepReadonly<Candidate> }) {
  const startDate = useSimStore((s) => s.startDate);
  const minute = useSimStore((s) => s.minute);
  const day = useSimStore((s) => s.day);
  const employees = useSimStore((s) => s.employees);
  const meetings = useSimStore((s) => s.meetings);
  const select = useUiStore((s) => s.select);
  const staff = employees.filter((e) => e.employment === 'STAFF' && !e.departing);
  const recruiter = staff.find((e) => e.role === 'RECRUITER') ?? staff[0];
  const [interviewerId, setInterviewerId] = useState(recruiter?.id ?? '');
  const [time, setTime] = useState(() => suggestTime(startDate, minute, 45));
  const [deskId, setDeskId] = useState('');
  const [managerId, setManagerId] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const meeting = meetings.find((m) => m.id === c.interviewMeetingId);
  const visitor = employees.find((e) => e.id === c.employeeId);
  // New hires join the floor being viewed (floors never share people's work).
  const floor = useUiStore((s) => s.floor);
  const available = freeDesks(employees, floor);
  const desk = deskId || available[0] || '';

  return (
    <li data-testid={`candidate-${c.id}`} className="rounded-lg bg-paper p-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-semibold">{c.name}</span>
        <span className="text-[10px] text-ink-soft">{CANDIDATE_STATUS_LABEL[c.status]}</span>
      </div>
      <p className="text-[10px] text-ink-soft">
        {SENIORITY_LABEL[c.seniority]} · {c.summary}
      </p>
      {c.status === 'APPLIED' && (
        <div className="mt-1 flex flex-wrap items-center gap-1">
          <select
            data-testid="interviewer-select"
            aria-label="Entrevistador"
            className="rounded border border-line bg-paper px-1 text-[11px]"
            value={interviewerId}
            onChange={(e) => setInterviewerId(e.target.value)}
          >
            {staff.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>
          <input
            data-testid="interview-time"
            aria-label="Horário da entrevista"
            type="time"
            className="rounded border border-line bg-paper px-1 text-[11px]"
            value={time}
            onChange={(e) => setTime(e.target.value)}
          />
          <button
            type="button"
            data-testid="schedule-interview"
            className={btnPrimary}
            onClick={() => {
              const start = minuteFromInput(startDate, day, time);
              setMessage(
                start === null
                  ? 'Horário inválido.'
                  : run({
                      type: 'ScheduleInterview',
                      candidateId: c.id,
                      interviewerId,
                      startMinute: start,
                    }),
              );
            }}
          >
            Agendar entrevista
          </button>
        </div>
      )}
      {c.status === 'INTERVIEW_SCHEDULED' && meeting && (
        <p className="mt-1 text-[11px]">
          Entrevista {whenLabel(startDate, day, meeting.startMinute)} em {roomName(meeting.roomId)}{' '}
          com {employees.find((e) => e.id === c.interviewerId)?.name}
          {visitor && (
            <button
              type="button"
              className={`${btn} ml-1`}
              onClick={() => select({ kind: 'employee', id: visitor.id })}
            >
              Ver
            </button>
          )}
        </p>
      )}
      {c.status === 'INTERVIEWED' && (
        <div className="mt-1 space-y-1">
          <p data-testid="interview-result" className="text-[11px]">
            Nota <b>{c.interviewScore}</b> — {c.interviewNotes}
          </p>
          <div className="flex flex-wrap items-center gap-1">
            <select
              data-testid="hire-desk"
              aria-label="Mesa"
              className="rounded border border-line bg-paper px-1 text-[11px]"
              value={desk}
              onChange={(e) => setDeskId(e.target.value)}
            >
              {available.length === 0 && <option value="">Sem mesa livre</option>}
              {available.map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))}
            </select>
            <select
              data-testid="hire-manager"
              aria-label="Gestor"
              className="rounded border border-line bg-paper px-1 text-[11px]"
              value={managerId}
              onChange={(e) => setManagerId(e.target.value)}
            >
              <option value="">Sem gestor</option>
              {staff.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex gap-1">
            <button
              type="button"
              data-testid="hire"
              className={btnPrimary}
              disabled={!desk}
              onClick={() =>
                setMessage(
                  run({
                    type: 'HireCandidate',
                    candidateId: c.id,
                    workstationId: desk,
                    managerId: managerId || null,
                  }),
                )
              }
            >
              Contratar
            </button>
            <button
              type="button"
              data-testid="reject"
              className={btn}
              onClick={() => setMessage(run({ type: 'RejectCandidate', candidateId: c.id }))}
            >
              Recusar
            </button>
          </div>
          {available.length === 0 && (
            <p className="text-[10px] text-ink-soft">
              Libere uma mesa (trocar de mesa ou desligar alguém) para contratar.
            </p>
          )}
        </div>
      )}
      {(c.status === 'APPLIED' || c.status === 'INTERVIEW_SCHEDULED') && (
        <button
          type="button"
          className="mt-1 text-[10px] text-ink-soft hover:text-accent"
          onClick={() => setMessage(run({ type: 'RejectCandidate', candidateId: c.id }))}
        >
          Recusar candidatura
        </button>
      )}
      {message && <p className="text-[11px] text-accent">{message}</p>}
    </li>
  );
}
