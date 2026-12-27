import { create } from 'zustand';
import { simulationHost } from '../bridge/simulation-host.ts';
import { activityCommands } from './activity-commands.ts';
import { setContentBrief, setVoiceAlert } from './content-store.ts';
import { type AgentActivityLine, readActivity } from './runner-api.ts';
import { runnerAuth } from './runner-store.ts';

/**
 * Avatars at work (ADR-0014 stage 4): every few seconds the app asks the runner which agents
 * are working and tells the simulation (SetAgentActivity), which seats them at their desk.
 * The last tool used only feeds the speech bubble, so it stays out of the simulation state.
 */
export const ACTIVITY_POLL_MS = 5000;
/** Runner unreachable this many times in a row: nobody is shown working anymore. */
const MAX_FAILURES = 3;

export const useAgentDetail = create<{ detail: Record<string, string | null> }>(() => ({
  detail: {},
}));

function apply(lines: readonly AgentActivityLine[] | null): void {
  const employees = Object.values(simulationHost.engine.getState().employees);
  for (const c of activityCommands(employees, lines)) simulationHost.dispatch(c);
  useAgentDetail.setState({
    detail: Object.fromEntries((lines ?? []).map((l) => [l.employeeId, l.detail])),
  });
}

let failures = 0;

export async function syncAgentActivity(): Promise<void> {
  const auth = runnerAuth();
  if (!auth) {
    apply(null);
    setContentBrief(null);
    setVoiceAlert(null);
    return;
  }
  try {
    const { agents, content, voiceAlert } = await readActivity(auth.url, auth.token);
    apply(agents);
    setContentBrief(content ?? null);
    setVoiceAlert(voiceAlert ?? null);
    failures = 0;
  } catch {
    failures += 1;
    if (failures >= MAX_FAILURES) apply(null);
  }
}

let timer: ReturnType<typeof setInterval> | null = null;

export function startAgentActivitySync(): void {
  if (timer) return;
  void syncAgentActivity();
  timer = setInterval(() => void syncAgentActivity(), ACTIVITY_POLL_MS);
}
