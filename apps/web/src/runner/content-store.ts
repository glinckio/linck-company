import type { DeepReadonly, Employee, Role } from '@empresa/core';
import { create } from 'zustand';
import {
  type ContentBrief,
  type ContentCycle,
  type ContentSettings,
  type ContentStepKind,
  type ContentTeam,
  type ContentView,
  type CycleAction,
  type CycleStatus,
  connectYouTube,
  contentAction,
  disconnectYouTube,
  readContent,
  saveContentSettings,
  startContent,
  type VoiceAlert,
} from './content-api.ts';
import { RunnerError } from './runner-api.ts';
import { runnerAuth } from './runner-store.ts';

/** The channel's studio (ADR-0025) as the app sees it. The runner owns every decision. */
interface ContentState {
  /** Always up to date (comes with the avatars' activity); null = no open video. */
  brief: ContentBrief | null;
  /** Also comes with the activity: set only while the voice credits are low. */
  voiceAlert: VoiceAlert | null;
  /** Read while the studio window or a 3rd-floor panel is open. */
  view: ContentView | null;
  error: string | null;
}

export const useContentStore = create<ContentState>(() => ({
  brief: null,
  voiceAlert: null,
  view: null,
  error: null,
}));

export function setContentBrief(brief: ContentBrief | null): void {
  const now = useContentStore.getState().brief;
  if (now?.id === brief?.id && now?.status === brief?.status && now?.title === brief?.title) return;
  useContentStore.setState({ brief });
}

export function setVoiceAlert(voiceAlert: VoiceAlert | null): void {
  if (useContentStore.getState().voiceAlert?.remaining === voiceAlert?.remaining) return;
  useContentStore.setState({ voiceAlert });
}

const say = (e: unknown) =>
  e instanceof RunnerError ? e.message : 'Não consegui falar com o runner.';

export async function loadContent(): Promise<void> {
  const auth = runnerAuth();
  if (!auth) {
    useContentStore.setState({ view: null, error: null });
    return;
  }
  try {
    const view = await readContent(auth.url, auth.token);
    if (!Array.isArray(view.cycles) || !view.settings) {
      throw new RunnerError('Este runner ainda não tem o 3º andar: publique a versão nova.');
    }
    useContentStore.setState({ view, error: null });
    const open = openCycle(view);
    setContentBrief(
      open ? { id: open.id, status: open.status, title: cycleTitle(open), demo: open.demo } : null,
    );
  } catch (e) {
    useContentStore.setState({ error: say(e) });
  }
}

/** Exported for the channel's numbers, which only one tab shows. */
export const contentError = say;

/** Runs a change on the runner and reloads. Returns a pt-BR error, or null. */
async function change(
  run: (auth: { url: string; token: string }) => Promise<unknown>,
): Promise<string | null> {
  const auth = runnerAuth();
  if (!auth) return 'Conecte o runner primeiro.';
  let error: string | null = null;
  try {
    await run(auth);
  } catch (e) {
    error = say(e);
  }
  await loadContent();
  return error;
}

export const startVideo = (team: ContentTeam, topic: string) =>
  change((a) => startContent(a.url, a.token, { team, topic }));

export const actOnVideo = (id: string, action: CycleAction) =>
  change((a) => contentAction(a.url, a.token, id, action));

export const saveSettings = (
  patch: Partial<Omit<ContentSettings, 'nextAt'>> & { team?: ContentTeam },
) => change((a) => saveContentSettings(a.url, a.token, patch));

/** Opens Google's consent page in `tab`, which the click itself had to open. */
export const startYouTube = (tab: Window | null) =>
  change(async (a) => {
    try {
      const { url } = await connectYouTube(a.url, a.token);
      if (!tab)
        throw new RunnerError('O navegador bloqueou a aba do Google; libere e tente de novo.');
      tab.location.href = url;
    } catch (e) {
      tab?.close();
      throw e;
    }
  });

export const stopYouTube = () => change((a) => disconnectYouTube(a.url, a.token));

// --- Reading the state ----------------------------------------------------------------------

const CLOSED: readonly CycleStatus[] = ['SCHEDULED', 'COMPLETED', 'REJECTED', 'CANCELLED'];
export const WORKING: readonly CycleStatus[] = [
  'RESEARCHING',
  'SCRIPTING',
  'STORYBOARDING',
  'PRODUCING',
  'RENDERING',
  'QA',
];

/** The video holding the single slot, if any. */
export const openCycle = (view: ContentView | null): ContentCycle | null =>
  view?.cycles.find((c) => !CLOSED.includes(c.status)) ?? null;

export const cycleTitle = (c: ContentCycle): string =>
  c.video?.title ?? c.topic?.title ?? c.requestedTopic ?? 'próximo vídeo';

export const CYCLE_STATUS_LABEL: Record<CycleStatus, string> = {
  RESEARCHING: 'Pesquisando',
  SCRIPTING: 'Escrevendo o roteiro',
  STORYBOARDING: 'Desenhando o storyboard',
  PRODUCING: 'Produzindo',
  RENDERING: 'Renderizando',
  QA: 'Em revisão técnica',
  AWAITING_APPROVAL: 'Esperando você',
  APPROVED: 'Aprovado',
  UPLOADING: 'Enviando ao YouTube',
  UPLOADED: 'No YouTube',
  SCHEDULED: 'Publicação marcada',
  COMPLETED: 'Concluído',
  PAUSED: 'Pausado',
  BLOCKED: 'Parado',
  FAILED: 'Falhou',
  REJECTED: 'Rejeitado',
  CANCELLED: 'Cancelado',
};

export const CONTENT_STEP: Record<ContentStepKind, { label: string; role: Role }> = {
  RESEARCH: { label: 'Pesquisa de tendências', role: 'TREND_RESEARCHER' },
  TOPIC: { label: 'Escolha da pauta', role: 'CONTENT_MANAGER' },
  SCRIPT: { label: 'Roteiro', role: 'SCRIPT_WRITER' },
  STORYBOARD: { label: 'Storyboard', role: 'CREATIVE_DIRECTOR' },
  PRODUCTION: { label: 'Narração e cenas', role: 'MOTION_DESIGNER' },
  THUMBNAIL: { label: 'Thumbnail', role: 'THUMBNAIL_DESIGNER' },
  RENDER: { label: 'Renderização', role: 'MOTION_DESIGNER' },
  QA: { label: 'Revisão técnica', role: 'CONTENT_REVIEWER' },
};

const CONTENT_ROLES: readonly Role[] = [
  'CONTENT_MANAGER',
  'TREND_RESEARCHER',
  'SCRIPT_WRITER',
  'CREATIVE_DIRECTOR',
  'MOTION_DESIGNER',
  'THUMBNAIL_DESIGNER',
  'CONTENT_REVIEWER',
  'PUBLISHER',
  'PERFORMANCE_ANALYST',
];

/** The 3rd floor's agents by role; `missing` lists roles nobody fills. */
export function contentTeam(employees: readonly DeepReadonly<Employee>[]): {
  team: ContentTeam;
  missing: Role[];
} {
  const team: ContentTeam = {};
  const missing: Role[] = [];
  for (const role of CONTENT_ROLES) {
    const who = employees.find((e) => e.agent && e.role === role && !e.departing);
    if (who) team[role] = { employeeId: who.id, agentName: who.name };
    else missing.push(role);
  }
  return { team, missing };
}
