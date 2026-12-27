import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const CHILD = fileURLToPath(new URL('./sandbox-child.mjs', import.meta.url));
const TIME_LIMIT_MS = 6000;
const MAX_CODE = 3000;

/** What an example has no business doing. The sandbox also blocks it; this explains why. */
const FORBIDDEN =
  /\b(import|require|process|globalThis|eval|fetch|WebAssembly|Function|constructor|__proto__|Deno|Bun|SharedArrayBuffer|Atomics)\b/;

export interface ExampleResult {
  output: string;
  error: string | null;
}

/**
 * Runs an example written by an agent and returns what it printed (ADR-0025). Three locks: a
 * context without host objects, a Node process without files, children or environment, and in
 * production a container without secrets or network.
 */
export function runExample(code: string): Promise<ExampleResult> {
  if (code.length > MAX_CODE) return Promise.resolve({ output: '', error: 'código longo demais' });
  const word = FORBIDDEN.exec(code)?.[1];
  if (word) {
    return Promise.resolve({ output: '', error: `"${word}" não é permitido em um exemplo` });
  }
  return new Promise((resolve) => {
    const child = spawn(
      process.execPath,
      ['--permission', `--allow-fs-read=${CHILD}`, '--max-old-space-size=96', CHILD],
      // SystemRoot: Windows cannot start Node without it.
      {
        env: process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {},
        stdio: ['pipe', 'pipe', 'ignore'],
      },
    );
    let out = '';
    const timer = setTimeout(() => child.kill('SIGKILL'), TIME_LIMIT_MS);
    child.stdout.on('data', (c: Buffer) => {
      if (out.length < 20_000) out += c.toString('utf8');
    });
    child.stdin.on('error', () => undefined);
    child.on('error', () => resolve({ output: '', error: 'não consegui executar' }));
    child.on('close', () => {
      clearTimeout(timer);
      try {
        const r = JSON.parse(out) as ExampleResult;
        resolve({ output: String(r.output), error: r.error === null ? null : String(r.error) });
      } catch {
        resolve({ output: '', error: 'passou do tempo ou da memória permitidos' });
      }
    });
    child.stdin.end(code);
  });
}
