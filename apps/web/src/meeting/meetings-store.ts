import { create } from 'zustand';
import { simulationHost } from '../bridge/simulation-host.ts';
import {
  createGoogleEvent,
  deleteGoogleEvent,
  googleConnected,
} from '../calendar/calendar-store.ts';
import { simMinuteOf } from '../calendar/wall-clock.ts';
import {
  createMeeting,
  getMeeting,
  listMeetings,
  type Meeting,
  type MeetingSummary,
  meetingAction,
  type NewMeeting,
  RunnerError,
  type Segment,
  type Speaker,
  sendSegments,
  setMeetingCalendar,
  sttTicket,
  suggestAgenda,
} from '../runner/runner-api.ts';
import { runnerAuth } from '../runner/runner-store.ts';
import { CaptureError, MeetingCapture } from './capture.ts';
import { ScribeStream } from './scribe.ts';

/**
 * Meetings of floor 1 (ADR-0019): the list, the one open in the window and, while listening,
 * the live transcript. Finished lines go to the runner in small batches.
 */
interface Live {
  meetingId: string;
  partial: Record<Speaker, string>;
  level: Record<Speaker, number>;
}

interface MeetingsState {
  meetings: MeetingSummary[];
  /** The meeting open in the window, with its transcript. */
  open: Meeting | null;
  live: Live | null;
  error: string | null;
}

export const useMeetingsStore = create<MeetingsState>(() => ({
  meetings: [],
  open: null,
  live: null,
  error: null,
}));

const say = (e: unknown) =>
  e instanceof RunnerError || e instanceof CaptureError
    ? e.message
    : e instanceof Error
      ? e.message
      : 'Não consegui falar com o runner.';

export async function loadMeetings(): Promise<void> {
  const auth = runnerAuth();
  if (!auth) return;
  try {
    useMeetingsStore.setState({ meetings: await listMeetings(auth.url, auth.token), error: null });
  } catch (e) {
    useMeetingsStore.setState({ error: say(e) });
  }
}

/** Creates the meeting and has the receptionist put it in the agenda. */
export async function newMeeting(body: NewMeeting): Promise<MeetingSummary | string> {
  const auth = runnerAuth();
  if (!auth) return 'Conecte o runner primeiro.';
  let m: MeetingSummary;
  try {
    m = await createMeeting(auth.url, auth.token, body);
  } catch (e) {
    return say(e);
  }
  const scheduled = await scheduleMeeting(m);
  if (scheduled) useMeetingsStore.setState({ error: scheduled });
  await loadMeetings();
  return m;
}

const describe = (m: NewMeeting) =>
  [
    `Objetivo: ${m.objective}`,
    m.agenda.length ? `Pauta:\n${m.agenda.map((a) => `- ${a}`).join('\n')}` : '',
    'Reunião escutada pela empresa virtual: abra a sala de Reuniões e clique em "Começar a escutar".',
  ]
    .filter(Boolean)
    .join('\n\n');

/**
 * The receptionist books it (ADR-0019): on the director's Google Calendar when connected,
 * otherwise in the office agenda. Returns a message when something went wrong.
 */
export async function scheduleMeeting(m: MeetingSummary): Promise<string | null> {
  const auth = runnerAuth();
  if (!auth) return null;
  const start = new Date(m.scheduledAt);
  const end = new Date(start.getTime() + m.durationMinutes * 60_000);
  let calendar: MeetingSummary['calendar'];
  let warning: string | null = null;
  if (googleConnected()) {
    try {
      const ev = await createGoogleEvent({ title: m.title, start, end, description: describe(m) });
      calendar = { source: 'GOOGLE', eventId: ev.id, link: ev.link };
    } catch (e) {
      warning = `A recepcionista não conseguiu pôr no Google: ${say(e)} Ficou na agenda do escritório.`;
    }
  }
  calendar ??= scheduleLocally(m, start) ? { source: 'LOCAL', eventId: null, link: null } : null;
  if (!calendar) return warning ?? 'A recepcionista não conseguiu pôr na agenda.';
  try {
    await setMeetingCalendar(auth.url, auth.token, m.id, calendar);
  } catch (e) {
    return say(e);
  }
  return warning;
}

function scheduleLocally(m: MeetingSummary, start: Date): boolean {
  const { startDate } = simulationHost.engine.getState();
  const r = simulationHost.dispatch({
    type: 'AddAgendaItem',
    title: m.title,
    kind: 'CLIENT',
    startMinute: simMinuteOf(startDate, start),
    durationMinutes: m.durationMinutes,
    location: 'Sala de Reuniões',
    notes: m.objective,
  });
  return r.ok;
}

/** The agenda helper: suggests topics from the objective (a quick claude -p on the runner). */
export async function askAgenda(
  body: Parameters<typeof suggestAgenda>[2],
): Promise<string[] | string> {
  const auth = runnerAuth();
  if (!auth) return 'Conecte o runner primeiro.';
  try {
    return await suggestAgenda(auth.url, auth.token, body);
  } catch (e) {
    return say(e);
  }
}

/** Reads the open meeting's new lines (or the whole meeting when another one opens). */
export async function refreshOpen(id: string): Promise<void> {
  const auth = runnerAuth();
  if (!auth) return;
  const current = useMeetingsStore.getState().open;
  const have = current?.id === id ? current.segments.length : 0;
  try {
    const m = await getMeeting(auth.url, auth.token, id, have);
    const now = useMeetingsStore.getState().open;
    const base: Segment[] = now?.id === id ? now.segments.slice(0, have) : [];
    useMeetingsStore.setState({ open: { ...m, segments: [...base, ...m.segments] }, error: null });
  } catch (e) {
    useMeetingsStore.setState({ error: say(e) });
  }
}

export function closeOpen(): void {
  if (!useMeetingsStore.getState().live) useMeetingsStore.setState({ open: null });
}

// --- Listening ---------------------------------------------------------------------------------

type Line = { speaker: Speaker; label: string | null; text: string; atMs: number };

let capture: MeetingCapture | null = null;
let streams: ScribeStream[] = [];
let queue: Line[] = [];
let flushTimer: ReturnType<typeof setInterval> | null = null;
let startedAt = 0;

/** E2E only (dev server): listen without microphone, tab or ElevenLabs. */
interface MeetingTestHook {
  fakeCapture?: boolean;
  emit?: (speaker: Speaker, text: string) => void;
}
const testHook = (): MeetingTestHook | undefined =>
  import.meta.env.DEV
    ? (window as unknown as { __meetingTest?: MeetingTestHook }).__meetingTest
    : undefined;

function committed(speaker: Speaker, text: string): void {
  queue.push({ speaker, label: null, text, atMs: Math.max(0, Date.now() - startedAt) });
}

async function flush(id: string): Promise<void> {
  const auth = runnerAuth();
  if (!auth || queue.length === 0) return;
  const batch = queue.splice(0, 50);
  try {
    await sendSegments(auth.url, auth.token, id, batch);
  } catch (e) {
    queue.unshift(...batch); // try again on the next tick
    useMeetingsStore.setState({ error: say(e) });
    return;
  }
  await refreshOpen(id);
}

function setPartial(speaker: Speaker, text: string) {
  const live = useMeetingsStore.getState().live;
  if (live)
    useMeetingsStore.setState({ live: { ...live, partial: { ...live.partial, [speaker]: text } } });
}

export async function startListening(id: string): Promise<void> {
  const auth = runnerAuth();
  if (!auth || useMeetingsStore.getState().live) return;
  useMeetingsStore.setState({ error: null });
  const fake = testHook()?.fakeCapture === true;
  try {
    if (!fake) {
      const ticket = () => sttTicket(auth.url, auth.token);
      const onError = (message: string, fatal: boolean) => {
        useMeetingsStore.setState({ error: `Transcrição: ${message}.` });
        if (fatal) void stopListening(false);
      };
      const make = (speaker: Speaker) =>
        new ScribeStream(ticket, speaker === 'CLIENT', {
          onPartial: (t) => setPartial(speaker, t),
          onCommitted: (t) => committed(speaker, t),
          onError,
        });
      const me = make('ME');
      const client = make('CLIENT');
      streams = [me, client];
      // Get the tokens first: a missing key fails before asking for the microphone.
      await Promise.all(streams.map((s) => s.open()));
      capture = new MeetingCapture();
      await capture.start({
        onBlock: (speaker, pcm, level) => {
          (speaker === 'ME' ? me : client).push(pcm);
          const live = useMeetingsStore.getState().live;
          if (live && Math.abs(live.level[speaker] - level) > 0.02) {
            useMeetingsStore.setState({
              live: { ...live, level: { ...live.level, [speaker]: level } },
            });
          }
        },
        onEnded: (speaker) => {
          useMeetingsStore.setState({
            error:
              speaker === 'CLIENT'
                ? 'O compartilhamento da aba parou: o cliente não está mais sendo ouvido.'
                : 'O microfone parou.',
          });
        },
      });
    }
    await meetingAction(auth.url, auth.token, id, 'start');
  } catch (e) {
    teardown();
    useMeetingsStore.setState({ error: say(e) });
    return;
  }
  startedAt = Date.now();
  queue = [];
  flushTimer = setInterval(() => void flush(id), 1500);
  useMeetingsStore.setState({
    live: { meetingId: id, partial: { ME: '', CLIENT: '' }, level: { ME: 0, CLIENT: 0 } },
  });
  const hook = testHook();
  if (hook) hook.emit = committed;
  await refreshOpen(id);
  await loadMeetings();
}

function teardown(): void {
  capture?.stop();
  capture = null;
  for (const s of streams) s.close();
  streams = [];
  if (flushTimer) clearInterval(flushTimer);
  flushTimer = null;
}

/** Stops listening; `end` also closes the meeting on the runner. */
export async function stopListening(end: boolean): Promise<void> {
  const live = useMeetingsStore.getState().live;
  teardown();
  if (!live) return;
  await flush(live.meetingId);
  useMeetingsStore.setState({ live: null });
  const auth = runnerAuth();
  if (end && auth) {
    try {
      await meetingAction(auth.url, auth.token, live.meetingId, 'end');
    } catch (e) {
      useMeetingsStore.setState({ error: say(e) });
    }
  }
  await refreshOpen(live.meetingId);
  await loadMeetings();
}

/** Closes a meeting left live (a reload, another tab) without listening to it. */
export async function endMeeting(id: string): Promise<void> {
  const auth = runnerAuth();
  if (!auth) return;
  try {
    await meetingAction(auth.url, auth.token, id, 'end');
  } catch (e) {
    useMeetingsStore.setState({ error: say(e) });
  }
  await loadMeetings();
  await refreshOpen(id);
}

/** Asks the helper for the preparation note (Sonnet, in the background on the runner). */
export async function askBriefing(id: string): Promise<void> {
  const auth = runnerAuth();
  if (!auth) return;
  try {
    await meetingAction(auth.url, auth.token, id, 'briefing');
  } catch (e) {
    useMeetingsStore.setState({ error: say(e) });
  }
  await refreshOpen(id);
}

/** Asks for the minutes again (they start by themselves when the meeting ends). */
export async function askMinutes(id: string): Promise<void> {
  const auth = runnerAuth();
  if (!auth) return;
  try {
    await meetingAction(auth.url, auth.token, id, 'minutes');
  } catch (e) {
    useMeetingsStore.setState({ error: say(e) });
  }
  await refreshOpen(id);
}

export async function cancelMeeting(id: string): Promise<void> {
  const auth = runnerAuth();
  if (!auth) return;
  try {
    const m = await meetingAction(auth.url, auth.token, id, 'cancel');
    // The receptionist also takes it off the Google Calendar.
    if (m.calendar?.source === 'GOOGLE' && m.calendar.eventId && googleConnected()) {
      await deleteGoogleEvent(m.calendar.eventId).catch((e: unknown) =>
        useMeetingsStore.setState({ error: `Cancelada, mas continua no Google: ${say(e)}` }),
      );
    }
  } catch (e) {
    useMeetingsStore.setState({ error: say(e) });
  }
  await loadMeetings();
  await refreshOpen(id);
}
