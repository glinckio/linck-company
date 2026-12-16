import { ConfigError, loadConfig } from './config.ts';
import { ClaudeCodeEngine } from './engine/claude-code.ts';
import type { AgentEngine } from './engine/engine.ts';
import { FakeEngine } from './engine/fake.ts';
import { createRunnerServer } from './http.ts';
import { RunManager } from './manager.ts';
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
  const server = createRunnerServer(config, store, manager, engine.name);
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
