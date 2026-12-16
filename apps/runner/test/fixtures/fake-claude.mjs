// Stand-in for `claude -p --output-format stream-json`: prints the documented message
// shapes, records what it received, and honors SIGINT like the real CLI.
import { writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const mode = process.env.FAKE_CLAUDE_MODE ?? 'ok';
if (process.env.FAKE_CLAUDE_DUMP) {
  writeFileSync(
    process.env.FAKE_CLAUDE_DUMP,
    JSON.stringify({ args, cwd: process.cwd(), env: process.env }),
  );
}
const out = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);

out({ type: 'system', subtype: 'init', model: 'claude-opus-5-5', session_id: 's-1', tools: [] });
if (mode === 'crash') {
  process.stderr.write('boom: something broke\n');
  process.exit(2);
}
out({
  type: 'assistant',
  parent_tool_use_id: null,
  message: {
    content: [
      { type: 'text', text: 'Vou ler o README.' },
      { type: 'tool_use', id: 't1', name: 'Read', input: { file_path: 'README.md' } },
    ],
  },
});
out({
  type: 'user',
  parent_tool_use_id: null,
  message: { content: [{ type: 'tool_result', tool_use_id: 't1', is_error: false }] },
});
out({
  type: 'assistant',
  parent_tool_use_id: 't9',
  message: { content: [{ type: 'text', text: 'sub' }] },
});
out('not json at all');

if (mode === 'hang') {
  process.on('SIGINT', () => {
    out({
      type: 'result',
      subtype: 'error_during_execution',
      is_error: true,
      result: 'interrupted',
    });
    process.exit(130);
  });
  setInterval(() => {}, 1000);
} else {
  out({
    type: 'result',
    subtype: 'success',
    is_error: false,
    result: 'Pronto: li o README.',
    total_cost_usd: 0.0123,
    num_turns: 2,
    session_id: 's-1',
    usage: { input_tokens: 10, output_tokens: 5 },
    modelUsage: {
      'claude-opus-5-5': {
        inputTokens: 120,
        outputTokens: 60,
        cacheReadInputTokens: 900,
        cacheCreationInputTokens: 30,
        costUSD: 0.0123,
      },
    },
    permission_denials: [{ tool_name: 'WebFetch', tool_use_id: 'x', tool_input: {} }],
  });
}
