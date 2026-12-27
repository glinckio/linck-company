import { execFile } from 'node:child_process';
import { mkdir, rm } from 'node:fs/promises';
import { dirname } from 'node:path';
import { isWorkBranch } from './validate.ts';

export class GitError extends Error {}

export interface GitAuth {
  /** GitHub token of the floor (null for public or local repositories). */
  token: string | null;
}

/**
 * The token never lands in argv, in the remote URL or in `.git/config`: it goes in through
 * git's environment config (`GIT_CONFIG_*`) of each runner-side command only. The agent's
 * process never receives it.
 */
function authEnv(auth: GitAuth): Record<string, string> {
  const env: Record<string, string> = { GIT_TERMINAL_PROMPT: '0' };
  if (auth.token) {
    const basic = Buffer.from(`x-access-token:${auth.token}`).toString('base64');
    env.GIT_CONFIG_COUNT = '1';
    env.GIT_CONFIG_KEY_0 = 'http.extraHeader';
    env.GIT_CONFIG_VALUE_0 = `Authorization: Basic ${basic}`;
  }
  return env;
}

/** Removes anything that looks like a credential before a git message reaches a log. */
export function redact(message: string, token: string | null): string {
  let out = message.replace(/Authorization:\s*\S+\s+\S+/gi, 'Authorization: ***');
  if (token) out = out.split(token).join('***');
  return out.replace(/(gh[pousr]_|github_pat_)[A-Za-z0-9_]{10,}/g, '***');
}

export function git(
  args: readonly string[],
  opts: { cwd?: string; auth?: GitAuth; env?: Record<string, string> } = {},
): Promise<string> {
  const token = opts.auth?.token ?? null;
  return new Promise((resolve, reject) => {
    execFile(
      'git',
      args,
      {
        cwd: opts.cwd,
        env: { ...process.env, ...authEnv(opts.auth ?? { token: null }), ...opts.env },
        maxBuffer: 16 * 1024 * 1024,
        timeout: 10 * 60_000,
      },
      (error, stdout, stderr) => {
        if (error) {
          const detail = redact(`${stderr || error.message}`.trim(), token);
          reject(new GitError(`git ${args[0]} falhou: ${detail}`));
        } else resolve(stdout.trim());
      },
    );
  });
}

export interface PreparedWorkspace {
  dir: string;
  branch: string;
  /** Commit the work starts from (to count the agent's commits). */
  baseSha: string;
}

/**
 * Fresh clone for one run, on the work branch: the existing `agents/*` branch when it is
 * already on the remote (a later step of the same task), else a new one from `baseBranch`.
 */
export async function prepareWorkspace(input: {
  remoteUrl: string;
  dir: string;
  branch: string;
  baseBranch: string | undefined;
  auth: GitAuth;
}): Promise<PreparedWorkspace> {
  if (!isWorkBranch(input.branch)) throw new GitError('branch de trabalho inválida');
  await rm(input.dir, { recursive: true, force: true });
  await mkdir(dirname(input.dir), { recursive: true });
  await git(['clone', '--no-tags', '--', input.remoteUrl, input.dir], { auth: input.auth });
  const cwd = input.dir;
  const remoteHasBranch =
    (await git(['ls-remote', '--heads', 'origin', input.branch], { cwd, auth: input.auth })) !== '';
  if (remoteHasBranch) {
    await git(['checkout', '-B', input.branch, `origin/${input.branch}`], { cwd });
  } else {
    const base = input.baseBranch ? `origin/${input.baseBranch}` : 'HEAD';
    await git(['checkout', '-B', input.branch, base], { cwd });
  }
  const baseSha = await git(['rev-parse', 'HEAD'], { cwd });
  return { dir: cwd, branch: input.branch, baseSha };
}

/**
 * Commits whatever the agent left changed in the workspace. The developer's edits must reach
 * the branch even when it never ran `git commit` itself (a denied command can make it give up
 * on Bash altogether). Returns true when a commit was made.
 */
export async function commitLeftovers(
  cwd: string,
  message: string,
  env: Record<string, string>,
): Promise<boolean> {
  if ((await git(['status', '--porcelain'], { cwd })) === '') return false;
  await git(['add', '-A'], { cwd });
  await git(['commit', '--no-verify', '-m', message], { cwd, env });
  return true;
}

export async function countCommitsSince(cwd: string, baseSha: string): Promise<number> {
  const out = await git(['rev-list', '--count', `${baseSha}..HEAD`], { cwd });
  return Number(out) || 0;
}

/**
 * Publishes the work branch, and only it: refuses anything outside `agents/`, never forces
 * and pushes the explicit `HEAD:refs/heads/<branch>` refspec.
 */
export async function pushWorkBranch(cwd: string, branch: string, auth: GitAuth): Promise<void> {
  if (!isWorkBranch(branch)) throw new GitError(`push recusado: ${branch} não é agents/*`);
  const current = await git(['rev-parse', '--abbrev-ref', 'HEAD'], { cwd });
  if (current !== branch) throw new GitError(`push recusado: HEAD está em ${current}`);
  await git(['push', '--no-verify', 'origin', `HEAD:refs/heads/${branch}`], { cwd, auth });
}
