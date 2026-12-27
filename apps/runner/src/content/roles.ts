import type { ContentStepKind } from './types.ts';

export const CONTENT_ROLES = [
  'CONTENT_MANAGER',
  'TREND_RESEARCHER',
  'SCRIPT_WRITER',
  'CREATIVE_DIRECTOR',
  'MOTION_DESIGNER',
  'THUMBNAIL_DESIGNER',
  'CONTENT_REVIEWER',
  'PUBLISHER',
  'PERFORMANCE_ANALYST',
] as const;
export type ContentRole = (typeof CONTENT_ROLES)[number];

export interface AgentRef {
  employeeId: string;
  agentName: string;
}

/** Whose avatar works on each step. */
export const STEP_ROLE: Readonly<Record<ContentStepKind, ContentRole>> = {
  RESEARCH: 'TREND_RESEARCHER',
  TOPIC: 'CONTENT_MANAGER',
  SCRIPT: 'SCRIPT_WRITER',
  STORYBOARD: 'CREATIVE_DIRECTOR',
  PRODUCTION: 'MOTION_DESIGNER',
  THUMBNAIL: 'THUMBNAIL_DESIGNER',
  RENDER: 'MOTION_DESIGNER',
  QA: 'CONTENT_REVIEWER',
};

export const STEP_LABEL: Readonly<Record<ContentStepKind, string>> = {
  RESEARCH: 'Pesquisa de tendências',
  TOPIC: 'Escolha da pauta',
  SCRIPT: 'Roteiro',
  STORYBOARD: 'Storyboard',
  PRODUCTION: 'Narração e cenas',
  THUMBNAIL: 'Thumbnail',
  RENDER: 'Renderização',
  QA: 'Revisão técnica',
};
