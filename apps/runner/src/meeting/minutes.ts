import type { RunManager } from '../manager.ts';
import type { RunStore } from '../store.ts';
import { ASSISTANT } from './assistant.ts';
import type { MeetingManager } from './manager.ts';
import { MAX_MINUTES, MAX_PLAN_GOAL, type Meeting, type MeetingMinutes } from './types.ts';

/**
 * The end of the meeting (ADR-0019 part C): Sonnet reads the whole transcript and writes the
 * minutes. An existing project gets a plan objective for the PO (ADR-0016); a new client gets
 * one too when the scope was agreed, otherwise how to close it and a proposal draft.
 * The transcript goes in a file (it can be long), so the run reads it with `Read`.
 */
const SYSTEM = `Você é o assistente de reuniões de uma pequena empresa de software. O diretor acabou
uma reunião com um cliente e você escreve a ata e o próximo passo. Responda em português do Brasil,
em markdown (títulos ## e listas). Use só o que está em reuniao.json e transcricao.txt; quando algo
não foi dito, escreva "não falado" em vez de inventar. Nunca invente preço. Não edite arquivos.`;

const COMMON = `Leia reuniao.json (dados e objetivo) e transcricao.txt (a conversa, linha a linha:
"S12 [Diretor] texto" ou "S13 [Cliente] texto"). Escreva a ata com estas seções:
## Resumo
## O que foi acordado
## Pendências e dúvidas
## Próximos passos (quem faz o quê)`;

const PROJECT = `${COMMON}
## Rascunho do plano
Objetivo do plano em um parágrafo e as etapas que você imagina (o PO vai detalhar depois).

Termine com um bloco \`\`\`json, por exemplo:
\`\`\`json
{"resultado": "PLANO", "objetivoDoPlano": "texto que o PO vai quebrar em etapas: o que construir, para quem, critérios de pronto e o que ficou fora"}
\`\`\``;

const LEAD = `${COMMON}
Depois decida: o escopo do projeto foi acordado na reunião (o cliente disse o que quer e topou
seguir)?
- Se sim: escreva ## Rascunho do plano (objetivo e etapas imaginadas) e termine com
  \`\`\`json
  {"resultado": "PLANO", "objetivoDoPlano": "texto que o PO vai quebrar em etapas"}
  \`\`\`
- Se não: escreva ## Como fechar este cliente (o que fazer e dizer nos próximos dias, com base no
  que ele falou) e ## Rascunho de proposta (problema, solução, entregas, prazo estimado e
  "preço: o diretor define") e termine com
  \`\`\`json
  {"resultado": "PROPOSTA"}
  \`\`\``;

const who = (m: Meeting, s: Meeting['segments'][number]) =>
  s.speaker === 'ME' ? 'Diretor' : (s.label ?? m.clientName ?? 'Cliente');

export function minutesFiles(m: Meeting): Record<string, string> {
  const data = {
    titulo: m.title,
    tipo: m.kind === 'PROJECT' ? 'projeto existente' : 'cliente novo (possível projeto)',
    projeto: m.projectName,
    repositorio: m.repository,
    cliente: m.clientName,
    objetivo: m.objective,
    contexto: m.context || null,
    pauta: m.agenda,
    quando: m.scheduledAt,
    dicasDoAssistente: m.insights.map((i) => ({
      tipo: i.kind === 'question' ? 'pergunta' : 'alerta',
      titulo: i.title,
      resolucao: i.resolution,
    })),
    faltavaParaOObjetivo: m.assist.pending,
  };
  return {
    'reuniao.json': JSON.stringify(data, null, 2),
    'transcricao.txt': m.segments.map((s) => `${s.id} [${who(m, s)}] ${s.text}`).join('\n'),
  };
}

/** Splits the answer into the minutes text and the decision in its last json block. */
export function parseMinutes(
  answer: string,
  kind: Meeting['kind'],
): Pick<MeetingMinutes, 'text' | 'outcome' | 'planGoal'> {
  const blocks = [...answer.matchAll(/```json\s*([\s\S]*?)```/g)];
  const last = blocks.at(-1);
  let data: Record<string, unknown> = {};
  if (last?.[1]) {
    try {
      const parsed: unknown = JSON.parse(last[1]);
      if (typeof parsed === 'object' && parsed !== null) data = parsed as Record<string, unknown>;
    } catch {
      data = {};
    }
  }
  const text = (last ? answer.replace(last[0], '') : answer).trim().slice(0, MAX_MINUTES);
  const goal =
    typeof data.objetivoDoPlano === 'string'
      ? data.objetivoDoPlano.trim().slice(0, MAX_PLAN_GOAL)
      : '';
  const said = String(data.resultado ?? '').toUpperCase();
  if (said === 'PLANO' && goal) return { text, outcome: 'PLAN', planGoal: goal };
  if (kind === 'LEAD' && said === 'PROPOSTA') return { text, outcome: 'PROPOSAL', planGoal: null };
  return { text, outcome: null, planGoal: null };
}

/** Writes the minutes in the background; the meeting shows the progress. */
export async function writeMinutes(
  runs: RunManager,
  store: RunStore,
  meetings: MeetingManager,
  m: Meeting,
): Promise<void> {
  const failed = (error: string) =>
    meetings.setMinutes(m.id, {
      status: 'FAILED',
      text: null,
      outcome: null,
      planGoal: null,
      error,
    });
  try {
    const run = await runs.submit({
      floorId: 'floor.1',
      repository: null,
      files: minutesFiles(m),
      label: 'Ata da reunião',
      employeeId: ASSISTANT.employeeId,
      agentName: ASSISTANT.agentName,
      role: 'MEETING_ASSISTANT',
      systemPrompt: SYSTEM,
      prompt: m.kind === 'PROJECT' ? PROJECT : LEAD,
      allowedTools: ['Read'],
      model: 'sonnet',
      push: false,
      timeoutMinutes: 15,
    });
    const done = await runs.waitFinal(run.id);
    const answer = (done?.result?.summary ?? store.get(run.id)?.result?.summary ?? '').trim();
    if (done?.status !== 'SUCCEEDED' || !answer) {
      await failed(done?.error ?? 'o assistente não escreveu a ata');
      return;
    }
    const parsed = parseMinutes(answer, m.kind);
    if (!parsed.text) {
      await failed('a ata veio vazia');
      return;
    }
    await meetings.setMinutes(m.id, { status: 'READY', ...parsed, error: null });
  } catch (e) {
    await failed(e instanceof Error ? e.message : 'falha na ata');
  }
}
