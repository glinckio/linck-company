import type { DeepReadonly, Employee } from '@empresa/core';
import type { AgentActivityLine } from './runner-api.ts';

/** Commands that bring the simulation in line with the runner's report. */
export function activityCommands(
  employees: readonly DeepReadonly<Employee>[],
  lines: readonly AgentActivityLine[] | null,
): Array<{ type: 'SetAgentActivity'; employeeId: string; summary: string | null }> {
  const byEmployee = new Map((lines ?? []).map((l) => [l.employeeId, l.summary]));
  const out: Array<{ type: 'SetAgentActivity'; employeeId: string; summary: string | null }> = [];
  for (const e of employees) {
    if (!e.agent) continue;
    const want = byEmployee.get(e.id) ?? null;
    if ((e.agent.activity?.summary ?? null) !== want) {
      out.push({ type: 'SetAgentActivity', employeeId: e.id, summary: want });
    }
  }
  return out;
}
