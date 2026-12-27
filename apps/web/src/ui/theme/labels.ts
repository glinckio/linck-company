import {
  type AgendaKind,
  type AgendaSource,
  type CandidateStatus,
  type CoreEvent,
  DEFAULT_START_DATE,
  type EmployeeStatus,
  formatSimClock,
  INITIAL_LAYOUT,
  type MeetingKind,
  type MeetingStatus,
  type ObjectKind,
  type ProjectStatus,
  type Role,
  type RoutineIntent,
  type Seniority,
  type TaskPriority,
  type TaskStatus,
} from '@empresa/core';
import { floorShort } from '../../world3d/floors.ts';

export const STATUS_LABEL: Record<EmployeeStatus, string> = {
  AVAILABLE: 'Disponível',
  WORKING: 'Trabalhando',
  FOCUSED: 'Concentrado',
  WALKING: 'Caminhando',
  IN_MEETING: 'Em reunião',
  IN_INTERVIEW: 'Em entrevista',
  ON_BREAK: 'Em pausa',
  AT_LEISURE: 'Lazer',
  WAITING: 'Aguardando',
  OFFLINE: 'Fora',
};

export const STATUS_COLOR: Record<EmployeeStatus, string> = {
  AVAILABLE: '#8fbf6a',
  WORKING: '#3d7dca',
  FOCUSED: '#6c4ab6',
  WALKING: '#e9a23b',
  IN_MEETING: '#d1603d',
  IN_INTERVIEW: '#a33b2a',
  ON_BREAK: '#f2c14e',
  AT_LEISURE: '#2a9d8f',
  WAITING: '#9aa0a6',
  OFFLINE: '#55504b',
};

export const ROLE_LABEL: Record<Role, string> = {
  ENGINEERING_MANAGER: 'Engineering Manager',
  SOFTWARE_ARCHITECT: 'Arquiteto de Software',
  TECH_LEAD: 'Tech Lead',
  FRONTEND_DEVELOPER: 'Dev Frontend',
  BACKEND_DEVELOPER: 'Dev Backend',
  FULLSTACK_DEVELOPER: 'Dev Full Stack',
  MOBILE_DEVELOPER: 'Dev Mobile',
  DEVOPS_ENGINEER: 'DevOps',
  PRODUCT_MANAGER: 'Product Manager',
  PRODUCT_OWNER: 'Product Owner',
  BUSINESS_ANALYST: 'Analista de Negócios',
  QA_ENGINEER: 'QA',
  TEST_AUTOMATION_ENGINEER: 'Automação de Testes',
  SECURITY_ENGINEER: 'Segurança',
  CODE_REVIEWER: 'Revisão de código',
  PRODUCT_DESIGNER: 'Product Designer',
  UX_DESIGNER: 'UX Designer',
  UI_DESIGNER: 'Designer UI/UX',
  RECRUITER: 'Recrutamento',
  EXECUTIVE_ASSISTANT: 'Recepcionista e secretária',
  ACCOUNTANT: 'Contabilidade',
  PROJECT_MANAGER: 'Gerente de Projetos',
  DESIGN_REVIEWER: 'Revisor de UI/UX',
  CONTENT_MANAGER: 'Gerente editorial',
  TREND_RESEARCHER: 'Pesquisa de tendências',
  SCRIPT_WRITER: 'Roteiro técnico',
  CREATIVE_DIRECTOR: 'Direção criativa',
  MOTION_DESIGNER: 'Motion e edição',
  THUMBNAIL_DESIGNER: 'Design de thumbnails',
  CONTENT_REVIEWER: 'Revisão técnica',
  PUBLISHER: 'Publicação',
  PERFORMANCE_ANALYST: 'Análise de desempenho',
};

export const SENIORITY_LABEL: Record<Seniority, string> = {
  INTERN: 'Estágio',
  JUNIOR: 'Júnior',
  MID: 'Pleno',
  SENIOR: 'Sênior',
  STAFF: 'Staff',
  PRINCIPAL: 'Principal',
};

export const TASK_STATUS_LABEL: Record<TaskStatus, string> = {
  BACKLOG: 'Backlog',
  TODO: 'A fazer',
  IN_PROGRESS: 'Em andamento',
  BLOCKED: 'Bloqueada',
  IN_REVIEW: 'Em revisão',
  DONE: 'Concluída',
  CANCELLED: 'Cancelada',
};

export const TASK_STATUS_COLOR: Record<TaskStatus, string> = {
  BACKLOG: '#9aa0a6',
  TODO: '#8fbf6a',
  IN_PROGRESS: '#3d7dca',
  BLOCKED: '#a33b2a',
  IN_REVIEW: '#e9a23b',
  DONE: '#2a9d8f',
  CANCELLED: '#55504b',
};

export const PRIORITY_LABEL: Record<TaskPriority, string> = {
  LOW: 'Baixa',
  MEDIUM: 'Média',
  HIGH: 'Alta',
  URGENT: 'Urgente',
};

export const MEETING_KIND_LABEL: Record<MeetingKind, string> = {
  DAILY: 'Daily',
  PLANNING: 'Planning',
  REFINEMENT: 'Refinamento',
  RETROSPECTIVE: 'Retrospectiva',
  TECHNICAL: 'Técnica',
  ARCHITECTURE: 'Arquitetura',
  CLIENT: 'Cliente',
  INTERVIEW: 'Entrevista',
  MANAGEMENT: 'Gerencial',
};

export const MEETING_STATUS_LABEL: Record<MeetingStatus, string> = {
  SCHEDULED: 'Agendada',
  GATHERING: 'Reunindo',
  IN_PROGRESS: 'Acontecendo',
  DONE: 'Encerrada',
  CANCELLED: 'Cancelada',
};

export const AGENDA_KIND_LABEL: Record<AgendaKind, string> = {
  MEETING: 'Reunião',
  CLIENT: 'Cliente',
  EVENT: 'Compromisso',
  REMINDER: 'Lembrete',
  PERSONAL: 'Pessoal',
};

export const AGENDA_SOURCE_LABEL: Record<AgendaSource, string> = {
  MANUAL: 'Manual',
  GOOGLE: 'Google',
};

export const CANDIDATE_STATUS_LABEL: Record<CandidateStatus, string> = {
  APPLIED: 'Inscrito',
  INTERVIEW_SCHEDULED: 'Entrevista marcada',
  INTERVIEWED: 'Entrevistado',
  HIRED: 'Contratado',
  REJECTED: 'Recusado',
};

export const ROUTINE_INTENT_LABEL: Record<RoutineIntent, string> = {
  OUT: 'Fora do expediente',
  DESK: 'Na mesa',
  LUNCH: 'Almoço',
  BREAK: 'Pausa',
};

/** Floor tint per room kind ("architectural model" pastel palette). */
/** Floor color per room kind, from the active theme. */
export { ROOM_FLOOR_COLOR } from '../../theme/palette.ts';

export const INITIAL_START = DEFAULT_START_DATE;

/** Upper floors repeat floor-1 names, so they carry the floor. */
const ROOM_NAMES = new Map(
  INITIAL_LAYOUT.rooms.map((r) => [
    r.id,
    r.floorId === 'floor.1' ? r.name : `${r.name} (${floorShort(r.floorId)})`,
  ]),
);

export function roomName(roomId: string | null): string {
  return roomId ? (ROOM_NAMES.get(roomId) ?? roomId) : 'fora do prédio';
}

export function formatEvent(
  event: CoreEvent,
  names: ReadonlyMap<string, string>,
  startDate: string = INITIAL_START,
): string {
  const who = names.get(event.entityId) ?? event.entityId;
  const name = (id: string | null) => (id ? (names.get(id) ?? id) : 'ninguém');
  const hhmm = (m: number) => formatSimClock(startDate, m).slice(-5);
  switch (event.type) {
    case 'CompanyCreated':
      return `Empresa “${event.payload.name}” criada`;
    case 'DepartmentCreated':
      return `Departamento ${event.payload.name} criado`;
    case 'EmployeeCreated':
      return `${event.payload.name} entrou na empresa`;
    case 'EmployeeStatusChanged':
      return `${who}: ${STATUS_LABEL[event.payload.from]} → ${STATUS_LABEL[event.payload.to]}`;
    case 'EmployeeMovementStarted':
      return `${who} vai para ${roomName(event.payload.toRoomId)} (${event.payload.reason})`;
    case 'EmployeeArrived':
      return `${who} chegou: ${roomName(event.payload.roomId)}`;
    case 'EmployeeAppearanceChanged':
      return `${who} mudou a aparência`;
    case 'SimulationPaused':
      return 'Simulação pausada';
    case 'SimulationResumed':
      return 'Simulação retomada';
    case 'SimulationSpeedChanged':
      return `Velocidade ${event.payload.from}× → ${event.payload.to}×`;
    case 'SimulationHourChanged':
      return `${String(event.payload.hour).padStart(2, '0')}:00`;
    case 'ProjectCreated':
      return `Projeto ${event.payload.name}${event.payload.client ? ` (${event.payload.client})` : ''} criado`;
    case 'ProjectRepositoryChanged':
      return event.payload.to
        ? `Repositório do projeto: ${event.payload.to}`
        : 'Projeto sem repositório';
    case 'TaskCreated':
      return `Tarefa criada: ${event.payload.title}`;
    case 'TaskAssigned':
      return `${event.payload.title} → ${name(event.payload.assigneeId)}`;
    case 'TaskStatusChanged':
      return `${event.payload.title}: ${TASK_STATUS_LABEL[event.payload.from]} → ${TASK_STATUS_LABEL[event.payload.to]}`;
    case 'MeetingScheduled':
      return `Reunião agendada: ${event.payload.title} às ${hhmm(event.payload.startMinute)}`;
    case 'MeetingCancelled':
      return `Reunião cancelada: ${event.payload.title}`;
    case 'MeetingCallStarted':
      return `${name(event.payload.callerId)} foi chamar o pessoal para “${event.payload.title}”`;
    case 'MeetingGathering':
      return `Reunindo para “${event.payload.title}” em ${roomName(event.payload.roomId)}`;
    case 'MeetingStarted':
      return `Começou: ${event.payload.title} (${event.payload.attendeeIds.length}/${event.payload.participantIds.length} presentes)`;
    case 'MeetingEnded':
      return `Terminou: ${event.payload.title}`;
    case 'AgendaItemAdded':
      return `Na sua agenda: ${event.payload.title} às ${hhmm(event.payload.startMinute)}`;
    case 'AgendaItemCancelled':
      return `Compromisso cancelado: ${event.payload.title}`;
    case 'ExternalAgendaSynced': {
      const p = event.payload;
      return `Agenda ${AGENDA_SOURCE_LABEL[p.source]} sincronizada (+${p.added} ~${p.updated} −${p.removed})`;
    }
    case 'AgendaSourceRemoved':
      return `Agenda ${AGENDA_SOURCE_LABEL[event.payload.source]} desconectada`;
    case 'DirectorTaskAdded':
      return `Nova tarefa sua: ${event.payload.title}`;
    case 'DirectorTaskCompleted':
      return `Você concluiu: ${event.payload.title}`;
    case 'DirectorTaskCancelled':
      return `Tarefa sua cancelada: ${event.payload.title}`;
    case 'DirectorReminder':
      return `🔔 Lembrete: ${event.payload.title} às ${hhmm(event.payload.startMinute)}`;
    case 'DailyBriefingPrepared':
      return `Resumo do dia pronto: ${event.payload.agendaItems} compromisso(s), ${event.payload.approvalsPending} aprovação(ões) pendente(s)`;
    case 'JobPositionOpened':
      return `Vaga aberta: ${event.payload.title}`;
    case 'CandidateApplied':
      return `Candidatura: ${event.payload.name}`;
    case 'InterviewScheduled':
      return `Entrevista com ${event.payload.candidateName} às ${hhmm(event.payload.startMinute)}`;
    case 'InterviewCompleted':
      return `Entrevista de ${event.payload.candidateName} concluída (nota ${event.payload.score})`;
    case 'CandidateHired':
      return `${event.payload.name} foi contratado(a)`;
    case 'CandidateRejected':
      return `Candidatura recusada: ${event.payload.name}`;
    case 'JobPositionClosed':
      return `Vaga ${event.payload.reason === 'FILLED' ? 'preenchida' : 'encerrada'}: ${event.payload.title}`;
    case 'EmployeeAssignmentChanged':
      return `${who}: lotação atualizada`;
    case 'EmployeeDismissed':
      return `${event.payload.name} foi desligado(a)`;
    case 'EmployeeRemoved':
      return `${event.payload.name} saiu do prédio`;
    case 'ProjectStatusChanged':
      return `Projeto ${event.payload.name}: ${PROJECT_STATUS_LABEL[event.payload.to].toLowerCase()}`;
    case 'AgentActivityChanged':
      return event.payload.busy
        ? `${event.payload.name} começou: ${event.payload.summary ?? ''}`
        : `${event.payload.name} terminou o trabalho`;
  }
}

export const PROJECT_STATUS_LABEL: Record<ProjectStatus, string> = {
  ACTIVE: 'Em andamento',
  PAUSED: 'Pausado',
  DONE: 'Concluído',
};

export const OBJECT_LABEL: Record<ObjectKind, string> = {
  DESK: 'Mesa',
  CHAIR: 'Cadeira',
  MONITOR: 'Monitor',
  MEETING_TABLE: 'Mesa de reunião',
  SMALL_TABLE: 'Mesa',
  SOFA: 'Sofá',
  TV: 'Televisor',
  WHITEBOARD: 'Quadro branco',
  PLANT: 'Planta',
  COFFEE_MACHINE: 'Máquina de café',
  RECEPTION_COUNTER: 'Balcão da recepção',
  DOOR: 'Porta',
  BOOKSHELF: 'Estante',
  ELEVATOR: 'Elevador',
  FILM_CAMERA: 'Câmera',
  STUDIO_LIGHT: 'Luz de estúdio',
  STUDIO_BACKDROP: 'Cenário',
};
