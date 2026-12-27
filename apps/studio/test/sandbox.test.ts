import { describe, expect, it } from 'vitest';
import { runExample } from '../server/sandbox.ts';
import { SAMPLE } from '../src/board/sample.ts';

const run = async (code: string) => {
  const r = await runExample(code);
  return r.error ? `ERRO ${r.error}` : r.output;
};

describe('example sandbox', () => {
  it('prints like Node and keeps the order of timers and promises', async () => {
    const ex = SAMPLE.examples[0];
    expect(await run(ex?.code ?? '')).toBe(ex?.output);
    expect(
      await run(
        "setTimeout(() => console.log('t'), 0); Promise.resolve().then(() => console.log('p')); console.log('s')",
      ),
    ).toBe('s\np\nt');
    expect(await run("console.log([10, 1, 3].sort(), { a: 1, 'b-c': 'x' }, 0.1 + 0.2, null)")).toBe(
      "[ 1, 10, 3 ] { a: 1, 'b-c': 'x' } 0.30000000000000004 null",
    );
  });

  it('awaits between timers', async () => {
    const code =
      "const w = (ms) => new Promise((r) => setTimeout(r, ms)); (async () => { await w(5); console.log('a'); await w(5); console.log('b') })()";
    expect(await run(code)).toBe('a\nb');
  });

  it('reports the error of the example', async () => {
    expect(await run('null.x')).toContain('TypeError');
  });

  it('refuses the host, by name and by the back door', async () => {
    for (const code of [
      "require('fs')",
      'process.exit()',
      "import('fs')",
      "fetch('http://x')",
      "[].constructor.constructor('return 1')()",
    ]) {
      expect(await run(code)).toContain('não é permitido');
    }
    // Names built at run time get past the word list, not past the context.
    const back =
      "const k = 'constr' + 'uctor'; console.log((() => {})[k]('return proc' + 'ess')())";
    expect(await run(back)).toMatch(/ERRO EvalError/);
    const host = "const k = 'constr' + 'uctor'; console.log(typeof this[k], typeof console.log[k])";
    expect(await run(host)).not.toContain('ERRO passou');
  });

  it('stops an endless example', async () => {
    expect(await run('while (true) {}')).toContain('ERRO');
    expect(await run('const f = () => Promise.resolve().then(f); f()')).toContain('ERRO');
  }, 15_000);
});
