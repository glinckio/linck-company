import type { RunManager } from '../manager.ts';
import type { RunStore } from '../store.ts';
import type { MeetingManager } from './manager.ts';
import { writeMinutes } from './minutes.ts';
import { MAX_BRIEFING, type Meeting } from './types.ts';
import type { AgendaInput } from './validate.ts';

/**
 * The meetings' helper (ADR-0019): small, quick `claude -p` jobs on their own lane so they
 * never wait behind a team task: suggesting the agenda and writing the preparation note.
 */
export const ASSISTANT = { employeeId: 'system.meetings', agentName: 'Assistente de reuniões' };

const SYSTEM = `Você ajuda o diretor de uma pequena empresa de software a se preparar para reuniões
com clientes. Responda em português do Brasil, direto, sem enrolação. Use só o que está no
arquivo reuniao.json; não invente fatos sobre o cliente ou o projeto. Não edite arquivos.`;

const PROMPT = `Leia reuniao.json. Monte a pauta da reunião: de 3 a 8 tópicos curtos (até 80
caracteres cada), na ordem em que vale a pena falar, que levem ao objetivo. Para cliente novo,
cubra entender a necessidade, o que ele já tem, prazos, orçamento e próximos passos, conforme o
objetivo. Para projeto existente, foque no que o objetivo pede para o projeto.

Termine com um bloco \`\`\`json contendo só uma lista de strings, por exemplo:
\`\`\`json
["Entender como os pedidos chegam hoje", "Prazo desejado"]
\`\`\``;

export class AgendaError extends Error {}

/** The last ```json list of strings in the answer, else bullet lines. */
export function parseAgenda(answer: string): string[] {
  const blocks = [...answer.matchAll(/```json\s*([\s\S]*?)```/g)];
  const last = blocks.at(-1)?.[1];
  let items: unknown = null;
  if (last) {
    try {
      items = JSON.parse(last);
    } catch {
      items = null;
    }
  }
  const list = Array.isArray(items)
    ? items.filter((i): i is string => typeof i === 'string')
    : answer
        .split('\n')
        .map((l) => /^\s*(?:[-*•]|\d+[.)])\s+(.+)$/.exec(l)?.[1] ?? '')
        .filter(Boolean);
  return list
    .map((t) => t.replace(/\s+/g, ' ').trim().slice(0, 200))
    .filter(Boolean)
    .slice(0, 12);
}

export class MeetingAssistant {
  private readonly runs: RunManager;
  private readonly store: RunStore;

  constructor(runs: RunManager, store: RunStore) {
    this.runs = runs;
    this.store = store;
  }

  async suggestAgenda(input: AgendaInput): Promise<string[]> {
    const data = {
      tipo: input.kind === 'PROJECT' ? 'projeto existente' : 'cliente novo (possível projeto)',
      projeto: input.projectName,
      repositorio: input.repository,
      cliente: input.clientName,
      objetivo: input.objective,
      contexto: input.context || null,
    };
    const run = await this.runs.submit({
      floorId: 'floor.1',
      repository: null,
      files: { 'reuniao.json': JSON.stringify(data, null, 2) },
      label: 'Pauta da reunião',
      employeeId: ASSISTANT.employeeId,
      agentName: ASSISTANT.agentName,
      role: 'MEETING_ASSISTANT',
      systemPrompt: SYSTEM,
      prompt: PROMPT,
      allowedTools: ['Read'],
      model: 'haiku',
      push: false,
      timeoutMinutes: 3,
    });
    const done = await this.runs.waitFinal(run.id);
    if (done?.status !== 'SUCCEEDED') {
      throw new AgendaError(
        done?.error ? `não deu para montar a pauta: ${done.error}` : 'não deu para montar a pauta',
      );
    }
    const agenda = parseAgenda(
      done.result?.summary ?? this.store.get(run.id)?.result?.summary ?? '',
    );
    if (agenda.length === 0) throw new AgendaError('o assistente não devolveu uma pauta');
    return agenda;
  }

  /** The preparation note, in the background; the meeting shows its progress. */
  briefing(meetings: MeetingManager, m: Meeting): Promise<void> {
    return writeBriefing(this.runs, this.store, meetings, m);
  }

  /** The minutes and the next step (plan or proposal), in the background. */
  minutes(meetings: MeetingManager, m: Meeting): Promise<void> {
    return writeMinutes(this.runs, this.store, meetings, m);
  }
}

const BRIEFING_SYSTEM = `Você prepara o diretor de uma pequena empresa de software para uma reunião
com um cliente. Responda em português do Brasil, em markdown curto (títulos ## e listas). Use só o
que está nos dados da reunião e, se houver, no repositório; diga quando algo não está claro em vez
de inventar. Não edite arquivos.`;

function briefingPrompt(m: Meeting): string {
  const about =
    m.kind === 'PROJECT'
      ? `Projeto existente: ${m.projectName}${m.repository ? ` (o repositório está nesta pasta: leia o README e o que precisar para entender o estado do projeto)` : ''}`
      : `Cliente novo: ${m.clientName} (possível projeto; não há repositório)`;
  return [
    `Reunião: ${m.title}`,
    about,
    `Objetivo: ${m.objective}`,
    m.context ? `Contexto:\n${m.context.slice(0, 8000)}` : '',
    m.agenda.length ? `Pauta:\n${m.agenda.map((a) => `- ${a}`).join('\n')}` : '',
    `Escreva o briefing (até ~400 palavras) com estas seções:
## Em uma frase
## O que já sabemos
## Perguntas que levam ao objetivo
## Cuidados (riscos, promessas a evitar)
## Para fechar a reunião bem`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** Writes the preparation note in the background (Sonnet; reads the repository when there is one). */
export async function writeBriefing(
  runs: RunManager,
  store: RunStore,
  meetings: MeetingManager,
  m: Meeting,
): Promise<void> {
  try {
    const withRepo = m.kind === 'PROJECT' && m.repository !== null;
    const run = await runs.submit({
      floorId: 'floor.1',
      repository: withRepo ? m.repository : null,
      ...(withRepo ? {} : { files: {} }),
      label: 'Briefing da reunião',
      employeeId: ASSISTANT.employeeId,
      agentName: ASSISTANT.agentName,
      role: 'MEETING_ASSISTANT',
      systemPrompt: BRIEFING_SYSTEM,
      prompt: briefingPrompt(m),
      allowedTools: withRepo ? ['Read', 'Glob', 'Grep'] : [],
      model: 'sonnet',
      push: false,
      timeoutMinutes: 10,
    });
    const done = await runs.waitFinal(run.id);
    const text = (done?.result?.summary ?? store.get(run.id)?.result?.summary ?? '').trim();
    if (done?.status !== 'SUCCEEDED' || !text) {
      await meetings.setBriefing(m.id, {
        status: 'FAILED',
        text: null,
        error: done?.error ?? 'o assistente não escreveu o briefing',
      });
      return;
    }
    await meetings.setBriefing(m.id, {
      status: 'READY',
      text: text.slice(0, MAX_BRIEFING),
      error: null,
    });
  } catch (e) {
    await meetings.setBriefing(m.id, {
      status: 'FAILED',
      text: null,
      error: e instanceof Error ? e.message : 'falha no briefing',
    });
  }
}
