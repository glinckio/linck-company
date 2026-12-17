import { ConfigError, loadConfig } from './config.ts';
import { ClaudeCodeEngine } from './engine/claude-code.ts';
import type { AgentEngine } from './engine/engine.ts';
import { FakeEngine } from './engine/fake.ts';
import { FinanceManager } from './finance/manager.ts';
import { FlowManager } from './flow/manager.ts';
import { FlowStore } from './flow/store.ts';
import { GitHubPullRequests } from './github-api.ts';
import { createRunnerServer } from './http.ts';
import { RunManager } from './manager.ts';
import { PlanManager } from './plan/manager.ts';
import { PlanStore } from './plan/store.ts';
import { RunStore } from './store.ts';

async function main(): Promise<void> {
  const config = loadConfig();
  const engine: AgentEngine =
    process.env.RUNNER_ENGINE === 'fake'
      ? new FakeEngine({ delayMs: 2000, commit: true })
      : new ClaudeCodeEngine({ bin: config.claudeBin, oauthToken: config.claudeToken });
  if (engine.name === 'claude-code' && !config.claudeToken) {
    console.warn('[runner] CLAUDE_CODE_OAUTH_TOKEN ausente: o Claude Code usará o login local.');
  }
  const store = new RunStore(config.dataDir);
  await store.load();
  const manager = new RunManager(config, store, engine);
  const repaired = await manager.recover();
  const flowStore = new FlowStore(config.dataDir);
  await flowStore.load();
  const github = new GitHubPullRequests(config.githubApiUrl);
  const flows = new FlowManager(config, flowStore, manager, github);
  const brokenFlows = await flows.recover();
  if (brokenFlows)
    console.log(`[runner] ${brokenFlows} fluxo(s) interrompido(s) marcado(s) como falha`);
  const planStore = new PlanStore(config.dataDir);
  await planStore.load();
  const plans = new PlanManager(config, {
    store: planStore,
    runs: manager,
    runStore: store,
    flows,
    flowStore,
    github,
  });
  const brokenPlans = await plans.recover();
  if (brokenPlans) console.log(`[runner] ${brokenPlans} plano(s) pausado(s) pelo reinício`);
  plans.startTimer(config.planPollSeconds * 1000);
  const finance = new FinanceManager(config.dataDir, manager, store);
  await finance.load();
  await finance.recover();
  void plans.tick();
  const server = createRunnerServer(
    config,
    store,
    manager,
    engine.name,
    { store: flowStore, manager: flows },
    { store: planStore, manager: plans },
    github,
    finance,
  );
  server.listen(config.port, config.host, () => {
    const floors = Object.entries(config.githubTokens)
      .map(([f, t]) => `${f}=${t ? 'ok' : 'sem token'}`)
      .join(' ');
    console.log(
      `[runner] ouvindo em ${config.host}:${config.port} · motor ${engine.name} · ${floors}` +
        (repaired ? ` · ${repaired} execução(ões) interrompida(s) marcada(s) como falha` : ''),
    );
  });
  const shutdown = () => {
    console.log('[runner] encerrando…');
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((e: unknown) => {
  console.error(`[runner] ${e instanceof ConfigError ? e.message : e}`);
  process.exit(1);
});
