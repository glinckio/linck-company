import {
  type CoreEvent,
  type EmployeeStatus,
  type HairStyle,
  INITIAL_LAYOUT,
  type ObjectKind,
  type Role,
  type RoomKind,
} from '@empresa/core';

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

export const HAIR_STYLE_LABEL: Record<HairStyle, string> = {
  SHORT: 'Curto',
  BUZZED: 'Raspado',
  BUZZED_SOFT: 'Raspado suave',
  LONG: 'Longo',
  BUNS: 'Coques',
  SHORT_BEARD: 'Curto + barba',
  BUZZED_BEARD: 'Raspado + barba',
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
  PRODUCT_DESIGNER: 'Product Designer',
  UX_DESIGNER: 'UX Designer',
  UI_DESIGNER: 'UI Designer',
  RECRUITER: 'Recrutamento',
};

/** Floor tint per room kind ("architectural model" pastel palette). */
export const ROOM_FLOOR_COLOR: Record<RoomKind, string> = {
  RECEPTION: '#e8d9c0',
  DEVELOPMENT: '#d6e2ef',
  MEETING: '#f0d5c9',
  INTERVIEW: '#efe0cf',
  BOARD: '#e6cfc8',
  CAFE: '#dfe8cf',
  PRODUCT_DESIGN: '#f2e3c4',
  CORRIDOR: '#ece6dc',
};

const ROOM_NAMES = new Map(INITIAL_LAYOUT.rooms.map((r) => [r.id, r.name]));

export function roomName(roomId: string | null): string {
  return roomId ? (ROOM_NAMES.get(roomId) ?? roomId) : '—';
}

export function formatEvent(event: CoreEvent, names: ReadonlyMap<string, string>): string {
  const who = names.get(event.entityId) ?? event.entityId;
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
  }
}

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
};
