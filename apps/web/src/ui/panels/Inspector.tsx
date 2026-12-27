import { INITIAL_LAYOUT, type RoomKind } from '@empresa/core';
import type { ReactNode } from 'react';
import { useSimStore } from '../../bridge/sim-store.ts';
import { useUiStore } from '../../bridge/ui-store.ts';
import { canCall } from '../../conversation/profiles.ts';
import { cameraApi } from '../../world3d/camera/camera-api.ts';
import { OBJECT_LABEL, ROLE_LABEL, STATUS_COLOR, STATUS_LABEL } from '../theme/labels.ts';
import { AccountantBooks } from './AccountantBooks.tsx';
import { ContentPanel } from './ContentPanel.tsx';
import { EmployeeDetails, EmployeeManagement, RoomSchedule } from './EmployeeDetails.tsx';
import { MeetingActions } from './MeetingActions.tsx';
import { MeetingsPanel } from './MeetingsPanel.tsx';
import { ProjectsPanel } from './ProjectsPanel.tsx';
import { RecruiterHiring } from './RecruiterHiring.tsx';

const action = 'rounded-full border border-line px-2.5 py-1 text-xs hover:bg-paper-2';

/** 3rd-floor rooms that show the channel's video (ADR-0025). */
const CONTENT_ROOMS: readonly RoomKind[] = ['NEWSROOM', 'STUDIO', 'REVIEW', 'SCREENING'];

export function Inspector() {
  const selection = useUiStore((s) => s.selection);
  const followId = useUiStore((s) => s.followId);
  const employees = useSimStore((s) => s.employees);
  const departments = useSimStore((s) => s.departments);
  if (!selection) return null;

  const roomName = (id: string | null) =>
    id === null ? 'Fora do prédio' : (INITIAL_LAYOUT.rooms.find((r) => r.id === id)?.name ?? '—');
  // Includes reservations: someone walking to a seat already holds it.
  const occupantOf = (slotId: string) =>
    employees.find((e) => e.location.slotId === slotId || e.movement?.targetSlotId === slotId);
  let title = '';
  let body: ReactNode = null;
  let wide = false;

  if (selection.kind === 'employee') {
    const e = employees.find((x) => x.id === selection.id);
    if (!e) return null;
    const dept = departments.find((d) => d.id === e.departmentId);
    const manager = employees.find((x) => x.id === e.managerId);
    const following = followId === e.id;
    const visitor = e.employment === 'CANDIDATE';
    title = visitor ? 'Candidato(a) em visita' : 'Funcionário';
    wide = e.role === 'ACCOUNTANT' && !visitor;
    const initials = e.name
      .split(' ')
      .map((w) => w[0])
      .slice(0, 2)
      .join('');
    body = (
      <>
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent/15 text-sm font-bold text-accent ring-1 ring-accent/40">
            {initials}
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-base leading-tight font-bold">{e.name}</h3>
            <p className="truncate text-xs text-ink-soft">
              {ROLE_LABEL[e.role]} · {e.seniority}
            </p>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          <span
            data-testid="inspector-status"
            className="flex items-center gap-1.5 rounded-full border border-line px-2 py-0.5 font-semibold"
          >
            <span className="h-2 w-2 rounded-full" style={{ background: STATUS_COLOR[e.status] }} />
            {STATUS_LABEL[e.status]}
          </span>
          <span className="text-ink-soft">{roomName(e.location.roomId)}</span>
          <span className="ml-auto flex gap-1">
            <button
              type="button"
              data-testid="inspector-focus"
              title="Focar a câmera"
              className={action}
              onClick={() => cameraApi.focusEntity(e.id)}
            >
              Focar
            </button>
            <button
              type="button"
              data-testid="inspector-follow"
              aria-pressed={following}
              title="A câmera acompanha a pessoa"
              className={following ? `${action} bg-accent text-night` : action}
              onClick={() => {
                useUiStore.getState().follow(following ? null : e.id);
                if (!following) cameraApi.focusEntity(e.id);
              }}
            >
              {following ? 'Parar' : 'Seguir'}
            </button>
          </span>
        </div>
        {e.agent && (
          <p
            data-testid="inspector-agent"
            className="mt-3 rounded-xl border border-accent-2/40 bg-accent-2/10 px-3 py-2 text-xs"
          >
            <span className="font-semibold text-accent-2">Agente de IA · Claude Code</span>
            {e.agent.activity ? (
              <span data-testid="inspector-agent-activity" className="block text-ink">
                Trabalhando agora: {e.agent.activity.summary}
              </span>
            ) : (
              <span className="block text-ink-soft">
                {dept?.kind === 'CONTENT'
                  ? 'Faz a sua etapa do vídeo do canal. Só trabalha quando há um vídeo em produção.'
                  : e.role === 'ACCOUNTANT'
                    ? 'Cuida dos livros: lê no runner quanto os agentes gastaram.'
                    : 'Trabalha de verdade só quando recebe uma tarefa de um projeto com repositório. Fora disso, segue a rotina da empresa.'}
              </span>
            )}
          </p>
        )}
        {canCall(e) && (
          <button
            type="button"
            data-testid="inspector-call"
            className="mt-3 w-full rounded-full bg-accent px-3 py-2 text-sm font-semibold text-night hover:brightness-110"
            onClick={() => useUiStore.getState().openModal({ kind: 'call', employeeId: e.id })}
          >
            Iniciar conversa
          </button>
        )}
        {!visitor && <EmployeeDetails employee={e} />}
        {!visitor && e.role === 'RECRUITER' && <RecruiterHiring recruiterId={e.id} />}
        {!visitor && e.role === 'ACCOUNTANT' && <AccountantBooks />}
        {dept?.kind === 'CONTENT' && <ContentPanel />}
        <details data-testid="inspector-more" className="mt-3 text-xs">
          <summary className="cursor-pointer text-ink-soft">Mais detalhes</summary>
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
            <dt className="text-ink-soft">Departamento</dt>
            <dd>{dept?.name ?? '—'}</dd>
            <dt className="text-ink-soft">Gestor</dt>
            <dd>{manager?.name ?? '—'}</dd>
            <dt className="text-ink-soft">Estação</dt>
            <dd className="font-mono">{e.workstationId ?? '—'}</dd>
            <dt className="text-ink-soft">ID</dt>
            <dd className="font-mono">{e.id}</dd>
          </dl>
        </details>
        {!visitor && <EmployeeManagement employee={e} />}
      </>
    );
  } else if (selection.kind === 'room') {
    const room = INITIAL_LAYOUT.rooms.find((r) => r.id === selection.id);
    if (!room) return null;
    const inside = employees.filter((e) => e.location.roomId === room.id);
    const seats = INITIAL_LAYOUT.objects
      .filter((o) => o.roomId === room.id)
      .flatMap((o) => o.slots);
    title = 'Sala';
    const clientMeetings = room.kind === 'MEETING' && !room.id.startsWith('f2.');
    const contentRoom = CONTENT_ROOMS.includes(room.kind);
    wide = room.kind === 'DEVELOPMENT' || room.kind === 'FINANCE' || clientMeetings || contentRoom;
    body = (
      <>
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-lg leading-tight font-bold">{room.name}</h3>
            <p className="text-xs text-ink-soft">
              {inside.length === 0 ? 'Ninguém aqui agora' : `${inside.length} pessoa(s) aqui agora`}{' '}
              · {seats.length} lugar(es)
            </p>
          </div>
          <button
            type="button"
            data-testid="inspector-focus"
            className={action}
            onClick={() => cameraApi.focusRoom(room.id)}
          >
            Focar sala
          </button>
        </div>
        {inside.length > 0 && (
          <ul className="mt-2 flex flex-wrap gap-1 text-xs">
            {inside.map((e) => (
              <li key={e.id}>
                <button
                  type="button"
                  className="rounded-full border border-line px-2 py-0.5 hover:bg-paper-2"
                  onClick={() => useUiStore.getState().select({ kind: 'employee', id: e.id })}
                >
                  {e.name.split(' ')[0]}
                </button>
              </li>
            ))}
          </ul>
        )}
        <RoomSchedule roomId={room.id} />
        {room.kind === 'DEVELOPMENT' && <ProjectsPanel />}
        {room.kind === 'FINANCE' && <AccountantBooks />}
        {clientMeetings && <MeetingsPanel />}
        {contentRoom && <ContentPanel />}
        {(room.kind === 'MEETING' || room.kind === 'CAFE') && <MeetingActions roomId={room.id} />}
      </>
    );
  } else {
    const object = INITIAL_LAYOUT.objects.find((o) => o.id === selection.id);
    if (!object) return null;
    title = 'Objeto';
    body = (
      <>
        <h3 className="text-base font-bold">{OBJECT_LABEL[object.kind]}</h3>
        <p className="text-sm text-ink-soft">{roomName(object.roomId)}</p>
        {object.slots.length > 0 && (
          <ul data-testid="inspector-slots" className="mt-2 space-y-0.5 text-xs">
            {object.slots.map((s) => {
              const who = occupantOf(s.id);
              return (
                <li key={s.id} className="flex items-center gap-1.5">
                  <span className={`h-2 w-2 rounded-full ${who ? 'bg-accent' : 'bg-[#5fae5f]'}`} />
                  {who
                    ? who.movement
                      ? `Reservado por ${who.name}`
                      : `Ocupado por ${who.name}`
                    : 'Livre'}
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-1 font-mono text-[10px] text-ink-soft">{object.id}</p>
      </>
    );
  }

  return (
    <aside
      data-testid="inspector"
      className={`glass panel-in pointer-events-auto max-h-full overflow-y-auto rounded-2xl p-4 ${wide ? 'w-96' : 'w-80'}`}
    >
      <div className="mb-1 flex items-center justify-between">
        <span className="text-[10px] font-semibold tracking-widest text-ink-soft uppercase">
          {title}
        </span>
        <button
          type="button"
          aria-label="Fechar"
          className="text-ink-soft hover:text-accent"
          onClick={() => useUiStore.getState().select(null)}
        >
          ✕
        </button>
      </div>
      {body}
    </aside>
  );
}
