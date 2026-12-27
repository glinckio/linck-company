import { ConfigError, loadConfig } from './config.ts';
import { VoiceAccount } from './content/credits.ts';
import { ContentManager } from './content/manager.ts';
import { ElevenLabsNarrator, SilentNarrator } from './content/narration.ts';
import { type ContentProducer, DemoProducer, NoProducer } from './content/producer.ts';
import { StudioClient } from './content/studio-client.ts';
import { StudioProducer } from './content/studio-producer.ts';
import { FinanceDesk } from './conversation/finance-desk.ts';
import { ConversationGateway } from './conversation/gateway.ts';
import { ElevenLabsSpeech } from './conversation/speech.ts';
import { ProjectsDesk, RecruiterDesk } from './conversation/team-desks.ts';
import { ClaudeCodeEngine } from './engine/claude-code.ts';
import type { AgentEngine } from './engine/engine.ts';
import { FakeEngine } from './engine/fake.ts';
import { FinanceManager } from './finance/manager.ts';
import { FlowManager } from './flow/manager.ts';
import { FlowStore } from './flow/store.ts';
import { GitHubPullRequests } from './github-api.ts';
import { createRunnerServer } from './http.ts';
import { KnowledgeBase } from './knowledge/base.ts';
import { VoyageEmbedder } from './knowledge/embeddings.ts';
import { ProjectScholar } from './knowledge/scholar.ts';
import { RunManager } from './manager.ts';
import { MeetingAssistant } from './meeting/assistant.ts';
import { LiveInsights } from './meeting/live.ts';
import { MeetingManager } from './meeting/manager.ts';
import { ElevenLabsTokens } from './meeting/stt.ts';
import { PlanManager } from './plan/manager.ts';
import { PlanStore } from './plan/store.ts';
import { RunStore } from './store.ts';
import { YouTube } from './youtube/index.ts';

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
  const meetings = new MeetingManager(config.dataDir);
  await meetings.load();
  const stt = new ElevenLabsTokens(config.elevenLabsKey, config.elevenLabsApiUrl);
  // Meeting helpers get their own lane: they never wait behind a long team task.
  const quick = new RunManager({ ...config, maxConcurrent: 2 }, store, engine);
  const assistant = new MeetingAssistant(quick, store);
  // While a meeting is listened to, Haiku reads the new lines every ~20 s (ADR-0019 part B).
  const live = new LiveInsights(meetings, quick, store);
  live.start();
  // Each project's growing knowledge (ADR-0022): finished team tasks, studies, answers.
  const knowledge = new KnowledgeBase(
    config.dataDir,
    new VoyageEmbedder(config.voyageKey, config.voyageApiUrl, config.voyageModel),
  );
  await knowledge.load();
  const scholar = new ProjectScholar(knowledge, manager, quick);
  flows.onFinished((flow) => {
    if (flow.request.floorId === 'floor.1') void scholar.learnFlow(flow).catch(() => undefined);
  });

  // Voice calls with employees (ADR-0020): one short run per turn, on the quick lane.
  const conversations = new ConversationGateway(quick, {
    desks: {
      accountant: new FinanceDesk(finance),
      project_manager: new ProjectsDesk(flowStore, planStore, {
        knowledge,
        scholar,
        github: { lister: github, token: config.githubCreateToken },
      }),
      recruiter: new RecruiterDesk(),
    },
  });
  const voice = new ElevenLabsSpeech(
    config.elevenLabsKey,
    config.elevenLabsApiUrl,
    config.elevenLabsVoices,
    config.elevenLabsTtsModel,
  );
  const youtube = new YouTube(config.dataDir, config.youtube);
  await youtube.account.load();
  // The channel's content house (ADR-0025). The lookups below run after `content` exists.
  let producer: ContentProducer = new NoProducer();
  if (config.contentDemoDir) producer = new DemoProducer(config.contentDemoDir);
  else if (config.contentStudioUrl) {
    producer = new StudioProducer({
      runs: new RunManager({ ...config, maxConcurrent: 1 }, store, engine),
      studio: new StudioClient(config.contentStudioUrl),
      narrator: config.contentDraft
        ? new SilentNarrator()
        : new ElevenLabsNarrator({
            apiKey: config.elevenLabsKey,
            apiUrl: config.elevenLabsApiUrl,
            voiceId: config.elevenLabsVoices.channel ?? null,
            model: config.contentTtsModel,
          }),
      draft: config.contentDraft,
      youtube,
      team: () => content.settings().team,
      // A silent draft never reached the channel: its subject is still free.
      history: () => content.list().flatMap((c) => (c.topic && !c.demo ? [c.topic.title] : [])),
    });
  }
  const content: ContentManager = new ContentManager(
    config.dataDir,
    producer,
    undefined,
    new VoiceAccount(config.elevenLabsKey, config.elevenLabsApiUrl),
    youtube,
  );
  await content.load();
  await content.recover();
  content.startTimer();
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
    { manager: meetings, stt, assistant },
    conversations,
    voice,
    content,
    youtube,
  );
  server.listen(config.port, config.host, () => {
    const floors = Object.entries(config.githubTokens)
      .map(([f, t]) => `${f}=${t ? 'ok' : 'sem token'}`)
      .join(' ');
    console.log(
      `[runner] ouvindo em ${config.host}:${config.port} · motor ${engine.name} · ${floors} · transcrição=${stt.configured ? 'ok' : 'sem chave'} · voz=${voice.configured ? `ElevenLabs (${voice.modelId})` : 'navegador'} · conhecimento=${knowledge.semantic ? 'Voyage' : 'só texto'}` +
        (repaired ? ` · ${repaired} execução(ões) interrompida(s) marcada(s) como falha` : ''),
    );
  });
  const shutdown = () => {
    console.log('[runner] encerrando…');
    live.stop();
    content.stopTimer();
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
