import type { ContentBrief, VoiceAlert } from './content-api.ts';
import type { Flow, Plan } from './runner-api.ts';

/**
 * What waits for the director in the agent teams' work: a plan to approve, an architecture to
 * approve, a PR to merge, a paused plan. Shown on the platform (top bar) and over the
 * development room, so he does not have to open each project to find out.
 */
export type AttentionKind =
  | 'plan_approval'
  | 'epic_approval'
  | 'architecture'
  | 'merge'
  | 'video'
  | 'paused'
  | 'failed'
  | 'credits';

export interface AttentionItem {
  kind: AttentionKind;
  projectId: string;
  projectName: string;
  floorId: string;
  /** What to open: the team window (board = the plan's epics board) or the studio (video). */
  target: { kind: 'plan' | 'flow' | 'board' | 'video'; id: string };
  text: string;
}

const ORDER: Record<AttentionKind, number> = {
  plan_approval: 0,
  epic_approval: 1,
  architecture: 2,
  video: 3,
  merge: 4,
  paused: 5,
  failed: 6,
  credits: 7,
};

/** What the channel's video needs from the director (ADR-0025). */
const VIDEO_TEXT: Partial<
  Record<ContentBrief['status'], { kind: AttentionKind; text: (title: string) => string }>
> = {
  AWAITING_APPROVAL: { kind: 'video', text: (t) => `vídeo "${t}" espera sua aprovação` },
  BLOCKED: { kind: 'paused', text: (t) => `vídeo "${t}" parou e precisa de uma decisão` },
  FAILED: { kind: 'failed', text: (t) => `vídeo "${t}" parou com erro` },
};

export function attentionItems(
  flows: readonly Flow[],
  plans: readonly Plan[],
  video: ContentBrief | null = null,
  voice: VoiceAlert | null = null,
): AttentionItem[] {
  const out: AttentionItem[] = [];
  const need = video ? VIDEO_TEXT[video.status] : undefined;
  if (video && need) {
    out.push({
      kind: need.kind,
      projectId: '',
      projectName: video.demo ? 'Canal (ensaio)' : 'Canal',
      floorId: 'floor.3',
      target: { kind: 'video', id: video.id },
      text: need.text(video.title),
    });
  }
  if (voice) {
    const left =
      voice.videosLeft === 0
        ? 'não pagam o próximo vídeo'
        : `dão para ${voice.videosLeft} vídeo${voice.videosLeft === 1 ? '' : 's'}`;
    out.push({
      kind: 'credits',
      projectId: '',
      projectName: 'Canal',
      floorId: 'floor.3',
      target: { kind: 'video', id: 'credits' },
      text: `créditos da ElevenLabs ${left}`,
    });
  }
  const inPlan = new Set<string>();
  for (const p of plans) {
    for (const i of p.items) {
      if (i.flowId) inPlan.add(i.flowId);
      for (const t of i.tasks ?? []) if (t.flowId) inPlan.add(t.flowId);
    }
  }
  for (const p of plans) {
    const base = {
      projectId: p.request.projectId,
      projectName: p.request.projectName,
      floorId: p.request.floorId,
      target: { kind: 'plan' as const, id: p.id },
    };
    if (p.status === 'AWAITING_APPROVAL') {
      out.push({ ...base, kind: 'plan_approval', text: 'plano pronto para você aprovar' });
      continue;
    }
    if (p.status === 'PAUSED') out.push({ ...base, kind: 'paused', text: 'plano pausado' });
    if (p.status !== 'RUNNING' && p.status !== 'PAUSED') continue;
    // Epics (ADR-0023): the epic's architecture, then one alert per open task PR.
    const board = { ...base, target: { kind: 'board' as const, id: p.id } };
    for (const i of p.items) {
      if (i.status === 'AWAITING_APPROVAL') {
        out.push({ ...base, kind: 'epic_approval', text: `épico "${i.title}" para aprovar` });
      }
      for (const t of i.tasks ?? []) {
        if (t.status !== 'WAITING_MERGE') continue;
        out.push({
          ...board,
          kind: 'merge',
          text: `PR${t.pullRequestNumber ? ` #${t.pullRequestNumber}` : ''} de "${t.title}" espera seu merge`,
        });
      }
    }
    if (p.status === 'RUNNING') {
      const waiting = p.items.find((i) => i.status === 'WAITING_MERGE');
      if (waiting) {
        out.push({
          ...base,
          kind: 'merge',
          text: `PR${waiting.pullRequestNumber ? ` #${waiting.pullRequestNumber}` : ''} espera seu merge`,
        });
      }
    }
  }
  for (const f of flows) {
    const base = {
      projectId: f.request.projectId,
      projectName: f.request.projectName ?? 'Projeto',
      floorId: f.request.floorId,
      target: { kind: 'flow' as const, id: f.id },
    };
    if (f.status === 'AWAITING_APPROVAL') {
      out.push({
        ...base,
        kind: 'architecture',
        text: `arquitetura de "${f.request.title}" para aprovar`,
      });
    } else if (f.status === 'FAILED' && !inPlan.has(f.id) && isRecent(f.createdAt)) {
      out.push({ ...base, kind: 'failed', text: `tarefa "${f.request.title}" parou com erro` });
    }
  }
  return out.sort((a, b) => ORDER[a.kind] - ORDER[b.kind]);
}

const DAY = 86_400_000;
/** Old failures stop nagging after a few days. */
const isRecent = (iso: string, now = Date.now()) => now - Date.parse(iso) < 3 * DAY;
