import { err, ok, type Result } from '../../shared/result.ts';
import type { EngineContext } from '../../simulation/engine/engine-context.ts';
import type { Command, CommandError } from '../commands/commands.ts';
import { applyRoutineIntent, currentIntent } from './routine.service.ts';

const MAX_SUMMARY = 120;

/**
 * Runner report (ADR-0014 stage 4): marks a real agent busy (with a one-line summary for the
 * speech bubble) or idle. Busy agents head to their desk right away and stay there.
 */
export function setAgentActivity(
  ctx: EngineContext,
  cmd: Extract<Command, { type: 'SetAgentActivity' }>,
): Result<void, CommandError> {
  const e = ctx.state.employees[cmd.employeeId];
  if (!e) return err({ code: 'UNKNOWN_EMPLOYEE', employeeId: cmd.employeeId });
  if (!e.agent) return err({ code: 'INVALID_FIELD', field: 'employeeId' });
  const summary = cmd.summary?.replace(/\s+/g, ' ').trim().slice(0, MAX_SUMMARY) || null;
  const wasBusy = e.agent.activity !== null;
  if (summary === null) e.agent.activity = null;
  else if (e.agent.activity) e.agent.activity.summary = summary;
  else e.agent.activity = { summary, sinceMinute: ctx.state.clock.minute };
  if (wasBusy !== (summary !== null)) {
    ctx.emit('AgentActivityChanged', e.id, { name: e.name, busy: summary !== null, summary });
    const intent = currentIntent(ctx, e);
    if (intent !== e.routineIntent) {
      e.routineIntent = intent;
      if (!e.meetingId && !e.departing) applyRoutineIntent(ctx, e, intent);
    }
  }
  return ok(undefined);
}
