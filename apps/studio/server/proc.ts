import { spawn } from 'node:child_process';

/** Runs a program to the end; its output is only kept for errors and for the checks. */
export function run(
  bin: string,
  args: string[],
  opts: { cwd?: string; signal?: AbortSignal | undefined; env?: NodeJS.ProcessEnv } = {},
): Promise<string> {
  return new Promise((resolve, reject) => {
    // Own process group (POSIX): stopping a render also stops its browser.
    const group = process.platform !== 'win32';
    const child = spawn(bin, args, {
      cwd: opts.cwd,
      env: opts.env ?? process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: group,
    });
    let out = '';
    const keep = (c: Buffer) => {
      out = (out + c.toString('utf8')).slice(-4_000_000);
    };
    child.stdout.on('data', keep);
    child.stderr.on('data', keep);
    const stop = () => {
      if (!child.pid) return;
      if (group) {
        try {
          process.kill(-child.pid, 'SIGKILL');
        } catch {
          // Already gone.
        }
      } else spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    };
    if (opts.signal?.aborted) stop();
    opts.signal?.addEventListener('abort', stop, { once: true });
    child.on('error', reject);
    child.on('close', (code) => {
      opts.signal?.removeEventListener('abort', stop);
      if (opts.signal?.aborted) reject(new Error('interrompido'));
      else if (code === 0) resolve(out);
      else reject(new Error(`${bin} saiu com código ${code}: ${out.trim().slice(-500)}`));
    });
  });
}
