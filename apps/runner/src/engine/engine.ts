import type { AgentEvent, ModelSpend, TokenUsage } from '../types.ts';

/** One agent turn on a prepared workspace. */
export interface EngineJob {
  cwd: string;
  prompt: string;
  systemPrompt?: string;
  allowedTools: readonly string[];
  model?: string;
  /** How long the model may think; spoken turns use 'low' to answer sooner. */
  effort?: 'low' | 'medium' | 'high';
  /** Extra environment for the agent process (git author, HOME…). Never GitHub tokens. */
  env: Readonly<Record<string, string>>;
}

export interface EngineOutcome {
  ok: boolean;
  summary: string;
  costUsd: number | null;
  numTurns: number | null;
  sessionId: string | null;
  deniedTools: string[];
  usage: TokenUsage | null;
  models: Record<string, ModelSpend>;
  /** Why it failed, when it did. */
  error: string | null;
}

/**
 * What runs an agent. Today: headless Claude Code on the director's subscription. Kept as an
 * interface so the Agent SDK with an API key (or anything else) can replace it (ADR-0014).
 */
export interface AgentEngine {
  readonly name: string;
  run(
    job: EngineJob,
    onEvent: (event: AgentEvent) => void,
    signal: AbortSignal,
  ): Promise<EngineOutcome>;
}
