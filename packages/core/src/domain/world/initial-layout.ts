import type {
  FloorDef,
  FloorId,
  ObjectKind,
  RoomDef,
  SlotDef,
  Vec2,
  WaypointDef,
  WorkstationDef,
  WorldLayout,
  WorldObjectDef,
} from './layout.ts';

/*
 * Three-floor building (layout v4, ADR-0025). Every floor is 32 m × 22 m, centered at the
 * origin, linked by an elevator at the east end of each corridor.
 *
 * Floor 1 — the director's personal floor (receptionist, freelance and personal projects).
 * Ids are the ones of layout v2, so older saves keep working.
 *
 *   z=-11 ┌──────────┬────────────────────┬──────────────┐
 *         │ Recepção │   Desenvolvimento  │   Reuniões   │
 *   z=-1  ├──────────┴────────────────────┴──────────────┤
 *         │                 Corredor                   │
 *   z=1   ├─────────┬─────────┬──────┬───────┬────────────┤
 *         │Diretoria│Entrevis.│Finan-│ Copa/ │ Produto &  │
 *         │         │         │ ceiro│ Desc. │  Design    │
 *   z=11  └─────────┴─────────┴──────┴───────┴────────────┘
 *       x=-16     -9        -3      1       6           16
 *
 * The finance room (ADR-0015) took the west part of the old cafe.
 */

const HALF_PI = Math.PI / 2;
const PI = Math.PI;

const floors: FloorDef[] = [
  { id: 'floor.1', name: '1º andar · Pessoal', level: 0 },
  { id: 'floor.2', name: '2º andar · Trabalho', level: 1 },
  { id: 'floor.3', name: '3º andar · Conteúdo', level: 2 },
];

const rooms: RoomDef[] = [
  room('room.reception', 'Recepção', 'RECEPTION', [-16, -11], [-8, -1], 6),
  room('room.engineering', 'Desenvolvimento', 'DEVELOPMENT', [-8, -11], [6, -1], 12),
  room('room.meeting', 'Sala de Reuniões', 'MEETING', [6, -11], [16, -1], 8),
  room('room.corridor', 'Corredor', 'CORRIDOR', [-16, -1], [16, 1], 20),
  room('room.board', 'Diretoria', 'BOARD', [-16, 1], [-9, 11], 4),
  room('room.interview', 'Sala de Entrevistas', 'INTERVIEW', [-9, 1], [-3, 11], 3),
  room('room.finance', 'Financeiro', 'FINANCE', [-3, 1], [1, 11], 2),
  room('room.cafe', 'Copa e Descanso', 'CAFE', [1, 1], [6, 11], 8),
  room('room.product', 'Produto e Design', 'PRODUCT_DESIGN', [6, 1], [16, 11], 8),
  // Floor 2 — the company the director works for (work projects only).
  //
  //   z=-11 ┌───────────────────────┬────────────────────┐
  //         │    Desenvolvimento    │  Sala de Reuniões  │
  //   z=-1  ├───────────────────────┴────────────────────┤
  //         │                Corredor             [elev.]│
  //   z=1   ├─────────┬───────────────┬──────────────────┤
  //         │Diretoria│ Copa e Desc.  │ Produto & Design │
  //   z=11  └─────────┴───────────────┴──────────────────┘
  //       x=-16     -9              6                  16
  room('f2.room.engineering', 'Desenvolvimento', 'DEVELOPMENT', [-16, -11], [2, -1], 12, 'floor.2'),
  room('f2.room.meeting', 'Sala de Reuniões', 'MEETING', [2, -11], [16, -1], 8, 'floor.2'),
  room('f2.room.corridor', 'Corredor', 'CORRIDOR', [-16, -1], [16, 1], 20, 'floor.2'),
  room('f2.room.board', 'Diretoria', 'BOARD', [-16, 1], [-9, 11], 4, 'floor.2'),
  room('f2.room.cafe', 'Copa e Descanso', 'CAFE', [-9, 1], [6, 11], 10, 'floor.2'),
  room('f2.room.product', 'Produto e Design', 'PRODUCT_DESIGN', [6, 1], [16, 11], 8, 'floor.2'),
  // Floor 3 — the content house of the director's channel (ADR-0025).
  //
  //   z=-11 ┌──────────────┬───────────────────────────────┐
  //         │   Redação    │            Estúdio            │
  //   z=-1  ├──────────────┴───────────────────────────────┤
  //         │                Corredor               [elev.]│
  //   z=1   ├──────────────┬──────────────┬────────────────┤
  //         │   Revisão e  │ Copa e Desc. │ Sala de Exibição│
  //         │  Publicação  │              │                │
  //   z=11  └──────────────┴──────────────┴────────────────┘
  //       x=-16          -6              4               16
  room('f3.room.newsroom', 'Redação', 'NEWSROOM', [-16, -11], [-4, -1], 6, 'floor.3'),
  room('f3.room.studio', 'Estúdio', 'STUDIO', [-4, -11], [16, -1], 8, 'floor.3'),
  room('f3.room.corridor', 'Corredor', 'CORRIDOR', [-16, -1], [16, 1], 20, 'floor.3'),
  room('f3.room.review', 'Revisão e Publicação', 'REVIEW', [-16, 1], [-6, 11], 6, 'floor.3'),
  room('f3.room.cafe', 'Copa e Descanso', 'CAFE', [-6, 1], [4, 11], 8, 'floor.3'),
  room('f3.room.screening', 'Sala de Exibição', 'SCREENING', [4, 1], [16, 11], 6, 'floor.3'),
];

const objects: WorldObjectDef[] = [];
const workstations: WorkstationDef[] = [];

// --- Engineering: two rows of four desks facing each other across a central aisle.
for (const [i, x] of [-6, -4, 2, 4].entries()) {
  addWorkstation(`ws.eng.${i + 1}`, 'room.engineering', { x, z: -9 }, 'NORTH');
  addWorkstation(`ws.eng.${i + 5}`, 'room.engineering', { x, z: -3 }, 'SOUTH');
}
obj('whiteboard.eng', 'WHITEBOARD', 'room.engineering', { x: -7.8, z: -6 }, HALF_PI);
obj('plant.eng.1', 'PLANT', 'room.engineering', { x: -7.4, z: -10.4 });
obj('plant.eng.2', 'PLANT', 'room.engineering', { x: 5.4, z: -10.4 });

// --- Product & Design: two rows facing the same direction.
for (const [i, x] of [8.5, 13.5].entries()) {
  addWorkstation(`ws.prd.${i + 1}`, 'room.product', { x, z: 5 }, 'SOUTH');
  addWorkstation(`ws.prd.${i + 3}`, 'room.product', { x, z: 8.5 }, 'SOUTH');
}
// Fifth desk against the back wall, in the central aisle (layout v2, free for hiring).
addWorkstation('ws.prd.5', 'room.product', { x: 11, z: 10 }, 'SOUTH');
obj('bookshelf.prd', 'BOOKSHELF', 'room.product', { x: 15.6, z: 6 }, -HALF_PI);
obj('plant.prd', 'PLANT', 'room.product', { x: 6.6, z: 10.4 });

// --- Meeting room: table for eight and a TV.
obj('table.meeting', 'MEETING_TABLE', 'room.meeting', { x: 11, z: -6.5 });
for (const [i, x] of [9.5, 10.5, 11.5, 12.5].entries()) {
  seat(`chair.meeting.${i + 1}`, 'room.meeting', { x, z: -7.7 }, 0);
  seat(`chair.meeting.${i + 5}`, 'room.meeting', { x, z: -5.3 }, PI);
}
obj('tv.meeting', 'TV', 'room.meeting', { x: 11, z: -10.8 });
obj('plant.meeting', 'PLANT', 'room.meeting', { x: 15.4, z: -10.4 });

// --- Interview room: interviewer faces two candidate chairs.
obj('table.interview', 'SMALL_TABLE', 'room.interview', { x: -6, z: 7 });
seat('chair.interview.host', 'room.interview', { x: -6, z: 8 }, PI);
seat('chair.interview.guest.1', 'room.interview', { x: -6.5, z: 6 }, 0);
seat('chair.interview.guest.2', 'room.interview', { x: -5.5, z: 6 }, 0);
obj('plant.interview', 'PLANT', 'room.interview', { x: -8.5, z: 10.4 });
// HR (recruiter) desk: interviews happen at the table next to it.
addWorkstation('ws.people', 'room.interview', { x: -4.2, z: 9.6 }, 'SOUTH');

// --- Board (director's office). The director is the user (no avatar): the desk is reserved.
addWorkstation('ws.board', 'room.board', { x: -12.5, z: 8 }, 'NORTH');
(workstations[workstations.length - 1] as WorkstationDef).reserved = true;
// Executive assistant, by the door of the board room (layout v2).
addWorkstation('ws.board.assistant', 'room.board', { x: -10.4, z: 3.4 }, 'NORTH');
sofa('sofa.board', 'room.board', { x: -15.4, z: 4 }, HALF_PI);
obj('bookshelf.board', 'BOOKSHELF', 'room.board', { x: -12.5, z: 10.7 }, PI);

// --- Cafe / rest area.
obj('coffee.cafe', 'COFFEE_MACHINE', 'room.cafe', { x: 4, z: 10.6 }, PI, [
  { id: 'coffee.cafe#use', kind: 'USE', offset: { x: 0, z: 0.7 } },
]);
sofa('sofa.cafe', 'room.cafe', { x: 1.6, z: 6.5 }, HALF_PI);
obj('table.cafe', 'SMALL_TABLE', 'room.cafe', { x: 4.3, z: 6.5 });
seat('chair.cafe.1', 'room.cafe', { x: 4.3, z: 5.6 }, 0);
seat('chair.cafe.2', 'room.cafe', { x: 4.3, z: 7.4 }, PI);
obj('tv.cafe', 'TV', 'room.cafe', { x: 2.2, z: 10.8 }, 0);
obj('plant.cafe', 'PLANT', 'room.cafe', { x: 5.4, z: 1.6 });

// --- Finance (ADR-0015): the accountant's desk, a shelf of ledgers and a wall panel.
addWorkstation('ws.finance', 'room.finance', { x: -1.6, z: 7.5 }, 'NORTH');
obj('bookshelf.finance', 'BOOKSHELF', 'room.finance', { x: 0.6, z: 4.5 }, -HALF_PI);
obj('tv.finance', 'TV', 'room.finance', { x: -2.85, z: 5 }, HALF_PI);
obj('plant.finance', 'PLANT', 'room.finance', { x: -2.5, z: 10.4 });

// --- Reception.
addWorkstation('ws.reception', 'room.reception', { x: -12, z: -8 }, 'SOUTH', 'RECEPTION_COUNTER');
sofa('sofa.reception', 'room.reception', { x: -15.4, z: -3.5 }, HALF_PI);
obj('plant.reception.1', 'PLANT', 'room.reception', { x: -15.4, z: -10.4 });
obj('plant.reception.2', 'PLANT', 'room.reception', { x: -8.6, z: -10.4 });

// --- Doors (one per room onto the corridor, plus the building entrance).
obj('door.entrance', 'DOOR', 'room.reception', { x: -16, z: -5 }, HALF_PI);
obj('door.reception', 'DOOR', 'room.reception', { x: -12, z: -1 });
obj('door.engineering', 'DOOR', 'room.engineering', { x: -1, z: -1 });
obj('door.meeting', 'DOOR', 'room.meeting', { x: 11, z: -1 });
obj('door.board', 'DOOR', 'room.board', { x: -12, z: 1 });
obj('door.interview', 'DOOR', 'room.interview', { x: -6, z: 1 });
obj('door.finance', 'DOOR', 'room.finance', { x: -1, z: 1 });
obj('door.cafe', 'DOOR', 'room.cafe', { x: 3.5, z: 1 });
obj('door.product', 'DOOR', 'room.product', { x: 11, z: 1 });
obj('elevator', 'ELEVATOR', 'room.corridor', { x: 15.6, z: 0 }, -HALF_PI);

// ======================= Floor 2 (work) =======================

// Engineering: same desk geometry as floor 1, shifted west (hub at x = -6).
for (const [i, x] of [-11, -9, -3, -1].entries()) {
  addWorkstation(`f2.ws.eng.${i + 1}`, 'f2.room.engineering', { x, z: -9 }, 'NORTH');
  addWorkstation(`f2.ws.eng.${i + 5}`, 'f2.room.engineering', { x, z: -3 }, 'SOUTH');
}
obj('f2.whiteboard.eng', 'WHITEBOARD', 'f2.room.engineering', { x: -15.8, z: -6 }, HALF_PI);
obj('f2.plant.eng.1', 'PLANT', 'f2.room.engineering', { x: -15.4, z: -10.4 });
obj('f2.plant.eng.2', 'PLANT', 'f2.room.engineering', { x: 1.4, z: -10.4 });

obj('f2.table.meeting', 'MEETING_TABLE', 'f2.room.meeting', { x: 11, z: -6.5 });
for (const [i, x] of [9.5, 10.5, 11.5, 12.5].entries()) {
  seat(`f2.chair.meeting.${i + 1}`, 'f2.room.meeting', { x, z: -7.7 }, 0);
  seat(`f2.chair.meeting.${i + 5}`, 'f2.room.meeting', { x, z: -5.3 }, PI);
}
obj('f2.tv.meeting', 'TV', 'f2.room.meeting', { x: 11, z: -10.8 });
obj('f2.plant.meeting', 'PLANT', 'f2.room.meeting', { x: 15.4, z: -10.4 });

// The director's desk at work (reserved, as on floor 1).
addWorkstation('f2.ws.board', 'f2.room.board', { x: -12.5, z: 8 }, 'NORTH');
(workstations[workstations.length - 1] as WorkstationDef).reserved = true;
sofa('f2.sofa.board', 'f2.room.board', { x: -15.4, z: 4 }, HALF_PI);
obj('f2.bookshelf.board', 'BOOKSHELF', 'f2.room.board', { x: -12.5, z: 10.7 }, PI);

obj('f2.coffee.cafe', 'COFFEE_MACHINE', 'f2.room.cafe', { x: 4, z: 10.6 }, PI, [
  { id: 'f2.coffee.cafe#use', kind: 'USE', offset: { x: 0, z: 0.7 } },
]);
sofa('f2.sofa.cafe', 'f2.room.cafe', { x: -2.4, z: 7 }, HALF_PI);
obj('f2.table.cafe', 'SMALL_TABLE', 'f2.room.cafe', { x: 1.5, z: 7 });
seat('f2.chair.cafe.1', 'f2.room.cafe', { x: 1.5, z: 6.1 }, 0);
seat('f2.chair.cafe.2', 'f2.room.cafe', { x: 1.5, z: 7.9 }, PI);
obj('f2.tv.cafe', 'TV', 'f2.room.cafe', { x: 1.5, z: 10.8 }, 0);
obj('f2.plant.cafe', 'PLANT', 'f2.room.cafe', { x: 5.4, z: 1.6 });

for (const [i, x] of [8.5, 13.5].entries()) {
  addWorkstation(`f2.ws.prd.${i + 1}`, 'f2.room.product', { x, z: 5 }, 'SOUTH');
  addWorkstation(`f2.ws.prd.${i + 3}`, 'f2.room.product', { x, z: 8.5 }, 'SOUTH');
}
obj('f2.bookshelf.prd', 'BOOKSHELF', 'f2.room.product', { x: 15.6, z: 6 }, -HALF_PI);
obj('f2.plant.prd', 'PLANT', 'f2.room.product', { x: 6.6, z: 10.4 });

obj('f2.door.engineering', 'DOOR', 'f2.room.engineering', { x: -6, z: -1 });
obj('f2.door.meeting', 'DOOR', 'f2.room.meeting', { x: 11, z: -1 });
obj('f2.door.board', 'DOOR', 'f2.room.board', { x: -12, z: 1 });
obj('f2.door.cafe', 'DOOR', 'f2.room.cafe', { x: -1, z: 1 });
obj('f2.door.product', 'DOOR', 'f2.room.product', { x: 11, z: 1 });
obj('f2.elevator', 'ELEVATOR', 'f2.room.corridor', { x: 15.6, z: 0 }, -HALF_PI);

// ======================= Floor 3 (content house, ADR-0025) =======================

// Newsroom: managing editor, trend researcher and script writer around one hub (x = -11).
addWorkstation('f3.ws.news.1', 'f3.room.newsroom', { x: -14, z: -9 }, 'NORTH');
addWorkstation('f3.ws.news.2', 'f3.room.newsroom', { x: -8, z: -9 }, 'NORTH');
addWorkstation('f3.ws.news.3', 'f3.room.newsroom', { x: -14, z: -3 }, 'SOUTH');
obj('f3.whiteboard.news', 'WHITEBOARD', 'f3.room.newsroom', { x: -15.8, z: -6 }, HALF_PI);
obj('f3.bookshelf.news', 'BOOKSHELF', 'f3.room.newsroom', { x: -11, z: -10.7 });
obj('f3.plant.news', 'PLANT', 'f3.room.newsroom', { x: -4.7, z: -10.4 });

// Studio: editing desks on the west side, a small recording set on the east side.
addWorkstation('f3.ws.std.1', 'f3.room.studio', { x: 2, z: -9 }, 'NORTH');
addWorkstation('f3.ws.std.2', 'f3.room.studio', { x: 8, z: -9 }, 'NORTH');
addWorkstation('f3.ws.std.3', 'f3.room.studio', { x: 2, z: -3 }, 'SOUTH');
addWorkstation('f3.ws.std.4', 'f3.room.studio', { x: 8, z: -3 }, 'SOUTH');
obj('f3.whiteboard.std', 'WHITEBOARD', 'f3.room.studio', { x: -3.8, z: -6 }, HALF_PI);
obj('f3.tv.std', 'TV', 'f3.room.studio', { x: 5, z: -10.7 });
obj('f3.backdrop', 'STUDIO_BACKDROP', 'f3.room.studio', { x: 13.2, z: -10.2 });
obj('f3.camera', 'FILM_CAMERA', 'f3.room.studio', { x: 13.2, z: -5.8 }, PI);
obj('f3.light.1', 'STUDIO_LIGHT', 'f3.room.studio', { x: 11.2, z: -7 }, PI * 0.82);
obj('f3.light.2', 'STUDIO_LIGHT', 'f3.room.studio', { x: 15.2, z: -7 }, -PI * 0.82);
obj('f3.plant.std', 'PLANT', 'f3.room.studio', { x: -3.4, z: -10.4 });

// Review and publishing: technical reviewer, publisher and performance analyst.
addWorkstation('f3.ws.rev.1', 'f3.room.review', { x: -13.5, z: 5 }, 'SOUTH');
addWorkstation('f3.ws.rev.2', 'f3.room.review', { x: -8.5, z: 5 }, 'SOUTH');
addWorkstation('f3.ws.rev.3', 'f3.room.review', { x: -13.5, z: 8.5 }, 'SOUTH');
obj('f3.tv.rev', 'TV', 'f3.room.review', { x: -15.7, z: 6.8 }, HALF_PI);
obj('f3.plant.rev', 'PLANT', 'f3.room.review', { x: -15.4, z: 10.4 });

obj('f3.coffee.cafe', 'COFFEE_MACHINE', 'f3.room.cafe', { x: 2, z: 10.6 }, PI, [
  { id: 'f3.coffee.cafe#use', kind: 'USE', offset: { x: 0, z: 0.7 } },
]);
sofa('f3.sofa.cafe', 'f3.room.cafe', { x: -4.4, z: 7 }, HALF_PI);
obj('f3.table.cafe', 'SMALL_TABLE', 'f3.room.cafe', { x: -0.5, z: 7 });
seat('f3.chair.cafe.1', 'f3.room.cafe', { x: -0.5, z: 6.1 }, 0);
seat('f3.chair.cafe.2', 'f3.room.cafe', { x: -0.5, z: 7.9 }, PI);
obj('f3.plant.cafe', 'PLANT', 'f3.room.cafe', { x: 3.4, z: 1.6 });

// Screening room: where the director watches the video before deciding.
obj('f3.tv.screening', 'TV', 'f3.room.screening', { x: 4.35, z: 6.6 }, HALF_PI);
sofa('f3.sofa.screening.1', 'f3.room.screening', { x: 8.8, z: 5.4 }, -HALF_PI);
sofa('f3.sofa.screening.2', 'f3.room.screening', { x: 8.8, z: 7.8 }, -HALF_PI);
obj('f3.table.screening', 'SMALL_TABLE', 'f3.room.screening', { x: 13, z: 7 });
seat('f3.chair.screening.1', 'f3.room.screening', { x: 13, z: 6.1 }, 0);
seat('f3.chair.screening.2', 'f3.room.screening', { x: 13, z: 7.9 }, PI);
obj('f3.plant.screening', 'PLANT', 'f3.room.screening', { x: 15.4, z: 10.4 });

obj('f3.door.newsroom', 'DOOR', 'f3.room.newsroom', { x: -11, z: -1 });
obj('f3.door.studio', 'DOOR', 'f3.room.studio', { x: 5, z: -1 });
obj('f3.door.review', 'DOOR', 'f3.room.review', { x: -11, z: 1 });
obj('f3.door.cafe', 'DOOR', 'f3.room.cafe', { x: -0.5, z: 1 });
obj('f3.door.screening', 'DOOR', 'f3.room.screening', { x: 10, z: 1 });
obj('f3.elevator', 'ELEVATOR', 'f3.room.corridor', { x: 15.6, z: 0 }, -HALF_PI);

// --- Navigation graph. Room hubs + extra points so that the straight line from a room
// waypoint to any seat approach never crosses furniture (see simulation/movement).
const waypointDefs: Array<[id: string, roomId: string, x: number, z: number]> = [
  ['wp.entrance', 'room.reception', -16, -5],
  ['wp.reception', 'room.reception', -12, -5],
  ['wp.reception.side', 'room.reception', -9.8, -6.5],
  ['wp.reception.desk', 'room.reception', -9.8, -9.6],
  ['wp.door.reception', 'room.reception', -12, -1],
  ['wp.hall.w', 'room.corridor', -12, 0],
  ['wp.hall.cw', 'room.corridor', -6, 0],
  ['wp.hall.c', 'room.corridor', -1, 0],
  ['wp.hall.e', 'room.corridor', 11, 0],
  ['wp.door.board', 'room.board', -12, 1],
  ['wp.board', 'room.board', -12.5, 4],
  ['wp.board.desk', 'room.board', -10.6, 8.8],
  ['wp.door.interview', 'room.interview', -6, 1],
  ['wp.interview', 'room.interview', -6, 3.5],
  ['wp.interview.host', 'room.interview', -7.9, 8.8],
  ['wp.interview.desk', 'room.interview', -4.2, 4.2],
  ['wp.door.engineering', 'room.engineering', -1, -1],
  ['wp.engineering', 'room.engineering', -1, -6],
  ['wp.hall.ce', 'room.corridor', 3.5, 0],
  ['wp.door.finance', 'room.finance', -1, 1],
  ['wp.finance', 'room.finance', -1, 3.5],
  ['wp.finance.desk', 'room.finance', 0.3, 8.3],
  ['wp.door.cafe', 'room.cafe', 3.5, 1],
  ['wp.cafe', 'room.cafe', 3, 3.5],
  ['wp.cafe.e', 'room.cafe', 3, 8.8],
  ['wp.door.meeting', 'room.meeting', 11, -1],
  ['wp.meeting', 'room.meeting', 11, -3],
  ['wp.meeting.sw', 'room.meeting', 8, -3.5],
  ['wp.meeting.nw', 'room.meeting', 8, -8.8],
  ['wp.meeting.n', 'room.meeting', 11, -8.8],
  ['wp.door.product', 'room.product', 11, 1],
  ['wp.product', 'room.product', 11, 3],
  ['wp.elevator', 'room.corridor', 14.6, 0],
  // Floor 2.
  ['f2.wp.elevator', 'f2.room.corridor', 14.6, 0],
  ['f2.wp.hall.w', 'f2.room.corridor', -12, 0],
  ['f2.wp.hall.cw', 'f2.room.corridor', -6, 0],
  ['f2.wp.hall.c', 'f2.room.corridor', -1, 0],
  ['f2.wp.hall.e', 'f2.room.corridor', 11, 0],
  ['f2.wp.door.engineering', 'f2.room.engineering', -6, -1],
  ['f2.wp.engineering', 'f2.room.engineering', -6, -6],
  ['f2.wp.door.board', 'f2.room.board', -12, 1],
  ['f2.wp.board', 'f2.room.board', -12.5, 4],
  ['f2.wp.board.desk', 'f2.room.board', -10.6, 8.8],
  ['f2.wp.door.cafe', 'f2.room.cafe', -1, 1],
  ['f2.wp.cafe', 'f2.room.cafe', 1.5, 3.5],
  ['f2.wp.cafe.e', 'f2.room.cafe', 4, 7.5],
  ['f2.wp.door.meeting', 'f2.room.meeting', 11, -1],
  ['f2.wp.meeting', 'f2.room.meeting', 11, -3],
  ['f2.wp.meeting.sw', 'f2.room.meeting', 8, -3.5],
  ['f2.wp.meeting.nw', 'f2.room.meeting', 8, -8.8],
  ['f2.wp.meeting.n', 'f2.room.meeting', 11, -8.8],
  ['f2.wp.door.product', 'f2.room.product', 11, 1],
  ['f2.wp.product', 'f2.room.product', 11, 3],
  // Floor 3.
  ['f3.wp.elevator', 'f3.room.corridor', 14.6, 0],
  ['f3.wp.hall.w', 'f3.room.corridor', -11, 0],
  ['f3.wp.hall.c', 'f3.room.corridor', -0.5, 0],
  ['f3.wp.hall.ce', 'f3.room.corridor', 5, 0],
  ['f3.wp.hall.e', 'f3.room.corridor', 10, 0],
  ['f3.wp.door.newsroom', 'f3.room.newsroom', -11, -1],
  ['f3.wp.newsroom', 'f3.room.newsroom', -11, -6],
  ['f3.wp.door.studio', 'f3.room.studio', 5, -1],
  ['f3.wp.studio', 'f3.room.studio', 5, -6],
  ['f3.wp.door.review', 'f3.room.review', -11, 1],
  ['f3.wp.review', 'f3.room.review', -11, 3],
  ['f3.wp.door.cafe', 'f3.room.cafe', -0.5, 1],
  ['f3.wp.cafe', 'f3.room.cafe', -0.5, 3.5],
  ['f3.wp.cafe.e', 'f3.room.cafe', 2, 7.5],
  ['f3.wp.door.screening', 'f3.room.screening', 10, 1],
  ['f3.wp.screening', 'f3.room.screening', 10, 3],
  ['f3.wp.screening.sw', 'f3.room.screening', 6.8, 3],
  ['f3.wp.screening.front', 'f3.room.screening', 6.8, 6.6],
  ['f3.wp.screening.e', 'f3.room.screening', 13, 3.5],
  ['f3.wp.screening.se', 'f3.room.screening', 15, 7],
];
const edges: Array<[string, string]> = [
  ['wp.entrance', 'wp.reception'],
  ['wp.reception', 'wp.door.reception'],
  ['wp.reception', 'wp.reception.side'],
  ['wp.reception.side', 'wp.reception.desk'],
  ['wp.door.reception', 'wp.hall.w'],
  ['wp.hall.w', 'wp.door.board'],
  ['wp.door.board', 'wp.board'],
  ['wp.board', 'wp.board.desk'],
  ['wp.hall.w', 'wp.hall.cw'],
  ['wp.hall.cw', 'wp.door.interview'],
  ['wp.door.interview', 'wp.interview'],
  ['wp.interview', 'wp.interview.host'],
  ['wp.interview', 'wp.interview.desk'],
  ['wp.hall.cw', 'wp.hall.c'],
  ['wp.hall.c', 'wp.door.engineering'],
  ['wp.door.engineering', 'wp.engineering'],
  ['wp.hall.c', 'wp.door.finance'],
  ['wp.door.finance', 'wp.finance'],
  ['wp.finance', 'wp.finance.desk'],
  ['wp.hall.c', 'wp.hall.ce'],
  ['wp.hall.ce', 'wp.door.cafe'],
  ['wp.door.cafe', 'wp.cafe'],
  ['wp.cafe', 'wp.cafe.e'],
  ['wp.hall.ce', 'wp.hall.e'],
  ['wp.hall.e', 'wp.door.meeting'],
  ['wp.door.meeting', 'wp.meeting'],
  ['wp.meeting', 'wp.meeting.sw'],
  ['wp.meeting.sw', 'wp.meeting.nw'],
  ['wp.meeting.nw', 'wp.meeting.n'],
  ['wp.hall.e', 'wp.door.product'],
  ['wp.door.product', 'wp.product'],
  ['wp.hall.e', 'wp.elevator'],
  // The elevator: both cabins share the same X/Z, one floor apart.
  ['wp.elevator', 'f2.wp.elevator'],
  ['f2.wp.elevator', 'f2.wp.hall.e'],
  ['f2.wp.hall.e', 'f2.wp.hall.c'],
  ['f2.wp.hall.c', 'f2.wp.hall.cw'],
  ['f2.wp.hall.cw', 'f2.wp.hall.w'],
  ['f2.wp.hall.cw', 'f2.wp.door.engineering'],
  ['f2.wp.door.engineering', 'f2.wp.engineering'],
  ['f2.wp.hall.w', 'f2.wp.door.board'],
  ['f2.wp.door.board', 'f2.wp.board'],
  ['f2.wp.board', 'f2.wp.board.desk'],
  ['f2.wp.hall.c', 'f2.wp.door.cafe'],
  ['f2.wp.door.cafe', 'f2.wp.cafe'],
  ['f2.wp.cafe', 'f2.wp.cafe.e'],
  ['f2.wp.hall.e', 'f2.wp.door.meeting'],
  ['f2.wp.door.meeting', 'f2.wp.meeting'],
  ['f2.wp.meeting', 'f2.wp.meeting.sw'],
  ['f2.wp.meeting.sw', 'f2.wp.meeting.nw'],
  ['f2.wp.meeting.nw', 'f2.wp.meeting.n'],
  ['f2.wp.hall.e', 'f2.wp.door.product'],
  ['f2.wp.door.product', 'f2.wp.product'],
  // Floor 3, one more stop of the same elevator.
  ['f2.wp.elevator', 'f3.wp.elevator'],
  ['f3.wp.elevator', 'f3.wp.hall.e'],
  ['f3.wp.hall.e', 'f3.wp.hall.ce'],
  ['f3.wp.hall.ce', 'f3.wp.hall.c'],
  ['f3.wp.hall.c', 'f3.wp.hall.w'],
  ['f3.wp.hall.w', 'f3.wp.door.newsroom'],
  ['f3.wp.door.newsroom', 'f3.wp.newsroom'],
  ['f3.wp.hall.w', 'f3.wp.door.review'],
  ['f3.wp.door.review', 'f3.wp.review'],
  ['f3.wp.hall.ce', 'f3.wp.door.studio'],
  ['f3.wp.door.studio', 'f3.wp.studio'],
  ['f3.wp.hall.c', 'f3.wp.door.cafe'],
  ['f3.wp.door.cafe', 'f3.wp.cafe'],
  ['f3.wp.cafe', 'f3.wp.cafe.e'],
  ['f3.wp.hall.e', 'f3.wp.door.screening'],
  ['f3.wp.door.screening', 'f3.wp.screening'],
  ['f3.wp.screening', 'f3.wp.screening.sw'],
  ['f3.wp.screening.sw', 'f3.wp.screening.front'],
  ['f3.wp.screening', 'f3.wp.screening.e'],
  ['f3.wp.screening.e', 'f3.wp.screening.se'],
];
const waypoints: WaypointDef[] = waypointDefs.map(([id, roomId, x, z]) => ({
  id,
  roomId,
  position: { x, z },
  links: edges.flatMap(([a, b]) => (a === id ? [b] : b === id ? [a] : [])),
}));

export const INITIAL_LAYOUT: WorldLayout = {
  id: 'office.v4',
  version: 4,
  size: { width: 32, depth: 22 },
  floors,
  rooms,
  objects,
  waypoints,
  workstations,
  entranceWaypointId: 'wp.entrance',
};

// ---------------------------------------------------------------------------------------

function room(
  id: string,
  name: string,
  kind: RoomDef['kind'],
  [minX, minZ]: [number, number],
  [maxX, maxZ]: [number, number],
  capacity: number,
  floorId: FloorId = 'floor.1',
): RoomDef {
  return {
    id,
    name,
    kind,
    floorId,
    bounds: { min: { x: minX, z: minZ }, max: { x: maxX, z: maxZ } },
    capacity,
  };
}

function obj(
  id: string,
  kind: ObjectKind,
  roomId: string,
  position: Vec2,
  rotation = 0,
  slots: SlotDef[] = [],
): WorldObjectDef {
  const o: WorldObjectDef = { id, kind, roomId, position, rotation, slots };
  objects.push(o);
  return o;
}

function seat(id: string, roomId: string, position: Vec2, rotation: number): WorldObjectDef {
  return obj(id, 'CHAIR', roomId, position, rotation, [
    { id: `${id}#seat`, kind: 'SIT', offset: { x: 0, z: 0 } },
  ]);
}

function sofa(id: string, roomId: string, position: Vec2, rotation: number): WorldObjectDef {
  return obj(id, 'SOFA', roomId, position, rotation, [
    { id: `${id}#seat.1`, kind: 'SIT', offset: { x: -0.5, z: 0 } },
    { id: `${id}#seat.2`, kind: 'SIT', offset: { x: 0.5, z: 0 } },
  ]);
}

/**
 * Desk + chair + monitor. `facing` is where the seated person looks:
 * NORTH = towards -Z (person sits on the +Z side of the desk), SOUTH = towards +Z.
 */
function addWorkstation(
  id: string,
  roomId: string,
  desk: Vec2,
  facing: 'NORTH' | 'SOUTH',
  deskKind: ObjectKind = 'DESK',
): void {
  const north = facing === 'NORTH';
  const deskId = `${id}.desk`;
  const chairId = `${id}.chair`;
  const monitorId = `${id}.monitor`;
  obj(deskId, deskKind, roomId, desk, north ? 0 : PI);
  seat(chairId, roomId, { x: desk.x, z: desk.z + (north ? 0.8 : -0.8) }, north ? PI : 0);
  obj(
    monitorId,
    'MONITOR',
    roomId,
    { x: desk.x, z: desk.z + (north ? -0.2 : 0.2) },
    north ? 0 : PI,
  );
  workstations.push({ id, roomId, deskId, chairId, monitorId, seatSlotId: `${chairId}#seat` });
}
