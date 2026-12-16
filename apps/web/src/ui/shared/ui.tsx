import type { CommandError } from '@empresa/core';
import type { ReactNode } from 'react';

export const btn = 'rounded-full border border-line px-2.5 py-1 text-xs hover:bg-paper-2';
export const btnPrimary =
  'rounded-full bg-accent px-3 py-1 text-xs font-semibold text-night hover:brightness-110 disabled:opacity-40';
export const input = 'w-full rounded-lg border border-line bg-paper px-2 py-1 text-xs';

const FIELD_LABEL: Record<string, string> = {
  link: 'link (use https://…)',
  durationMinutes: 'duração',
  location: 'local (até 80 letras)',
  roomId: 'sala (escolha uma sala para chamar participantes)',
  repository: 'repositório (use dono/nome do GitHub)',
};

export function SectionTitle({ children, extra }: { children: ReactNode; extra?: ReactNode }) {
  return (
    <div className="mt-3 mb-1 flex items-center justify-between first:mt-0">
      <h3 className="text-[10px] font-semibold tracking-widest text-ink-soft uppercase">
        {children}
      </h3>
      {extra}
    </div>
  );
}

export function Dot({ color }: { color: string }) {
  return <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: color }} />;
}

/** Human message for a rejected command (pt-BR). */
export function describeError(error: CommandError): string {
  switch (error.code) {
    case 'NO_FREE_SLOT':
      return 'Não há lugar livre nessa sala.';
    case 'SLOT_UNAVAILABLE':
      return 'Esse lugar está ocupado ou reservado.';
    case 'NO_CHANGE':
      return 'Nada mudou.';
    case 'NO_WORKSTATION':
      return 'Sem estação de trabalho atribuída.';
    case 'INVALID_STATUS_TRANSITION':
      return 'Não pode fazer isso agora.';
    case 'INVALID_NAME':
      return 'Preencha o título/nome.';
    case 'IN_THE_PAST':
      return 'Esse horário já passou.';
    case 'ROOM_CAPACITY':
      return `A sala comporta ${error.capacity} pessoa(s).`;
    case 'ROOM_CONFLICT':
      return 'A sala já está reservada nesse horário.';
    case 'PARTICIPANT_CONFLICT':
      return 'Um dos participantes já tem reunião nesse horário.';
    case 'DIRECTOR_CONFLICT':
      return `Conflito na sua agenda com “${error.title}”.`;
    case 'ROOM_NOT_BOOKABLE':
      return 'Essa sala não pode ser reservada.';
    case 'WORKSTATION_TAKEN':
      return 'Essa mesa já tem dono.';
    case 'WORKSTATION_RESERVED':
      return 'Essa mesa é reservada.';
    case 'POSITION_NOT_OPEN':
      return 'A vaga não está aberta.';
    case 'INVALID_CANDIDATE_STATE':
      return 'Não é possível nesse estágio da candidatura.';
    case 'INVALID_TASK_TRANSITION':
      return 'Essa mudança de estado não é permitida.';
    case 'NOT_STAFF':
      return 'Só funcionários ativos.';
    case 'FLOOR_MISMATCH':
      return 'Andares não se misturam: só quem trabalha neste andar pode pegar esse trabalho.';
    case 'INVALID_FIELD':
      return `Campo inválido: ${FIELD_LABEL[error.field] ?? error.field}.`;
    default:
      return `Não foi possível (${error.code}).`;
  }
}
