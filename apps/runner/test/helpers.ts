import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadConfig, type RunnerConfig } from '../src/config.ts';
import type { FlowRequest } from '../src/flow/types.ts';

export const API_TOKEN = 'test-token-0123456789-abcdefghijklmnop';

const GIT_ID = {
  GIT_AUTHOR_NAME: 'Diretor',
  GIT_AUTHOR_EMAIL: 'diretor@example.com',
  GIT_COMMITTER_NAME: 'Diretor',
  GIT_COMMITTER_EMAIL: 'diretor@example.com',
};

export function sh(args: string[], cwd?: string): string {
  return execFileSync('git', args, {
    cwd,
    env: { ...process.env, ...GIT_ID },
    encoding: 'utf8',
  }).trim();
}

/**
 * A local "GitHub": `<root>/remote/<owner>/<name>.git` bare repo with one commit on `main`.
 * The runner clones it through `RUNNER_GIT_BASE_URL=file://<root>/remote`.
 */
export function fakeGitHub(repository = 'acme/loja') {
  const root = mkdtempSync(join(tmpdir(), 'runner-test-'));
  const remoteRoot = join(root, 'remote');
  const bare = join(remoteRoot, `${repository}.git`);
  mkdirSync(bare, { recursive: true });
  sh(['init', '--bare', '--initial-branch=main', bare]);
  const seed = join(root, 'seed');
  sh(['clone', bare, seed]);
  writeFileSync(join(seed, 'README.md'), '# Loja\n');
  sh(['add', 'README.md'], seed);
  sh(['commit', '-m', 'init'], seed);
  sh(['push', 'origin', 'HEAD:refs/heads/main'], seed);
  const baseUrl = pathToFileURL(remoteRoot).href;
  return { root, bare, baseUrl, dataDir: join(root, 'data') };
}

export function testConfig(
  gh: ReturnType<typeof fakeGitHub>,
  extra: Record<string, string> = {},
): RunnerConfig {
  return loadConfig({
    RUNNER_API_TOKEN: API_TOKEN,
    RUNNER_DATA_DIR: gh.dataDir,
    RUNNER_GIT_BASE_URL: gh.baseUrl,
    RUNNER_PORT: '0',
    RUNNER_HOST: '127.0.0.1',
    GITHUB_TOKEN_FLOOR_1: 'ghp_floor1secretvalue000000',
    ...extra,
  });
}

export const baseRequest = {
  floorId: 'floor.1' as const,
  repository: 'acme/loja',
  employeeId: 'emp_7',
  agentName: 'Natália Freitas',
  role: 'FULLSTACK_DEVELOPER',
  prompt: 'Escreva notas sobre o projeto.',
  allowedTools: ['Read', 'Edit', 'Bash(git commit *)'],
};

export const flowRequest: FlowRequest = {
  floorId: 'floor.1',
  repository: 'acme/loja',
  projectId: 'proj_1',
  projectName: 'Loja',
  title: 'Página de contato',
  description: 'Criar uma página de contato com formulário.',
  testCommand: 'npm test',
  team: {
    PRODUCT_OWNER: { employeeId: 'emp_1', agentName: 'Bruno Carvalho' },
    SOFTWARE_ARCHITECT: { employeeId: 'emp_2', agentName: 'Fernanda Rocha' },
    TECH_LEAD: { employeeId: 'emp_3', agentName: 'Igor Batista' },
    FULLSTACK_DEVELOPER: { employeeId: 'emp_4', agentName: 'Natália Freitas' },
    QA_ENGINEER: { employeeId: 'emp_5', agentName: 'Caio Martins' },
    CODE_REVIEWER: { employeeId: 'emp_6', agentName: 'Renata Dias' },
    UI_DESIGNER: { employeeId: 'emp_8', agentName: 'Aline Moraes' },
    DESIGN_REVIEWER: { employeeId: 'emp_9', agentName: 'Gustavo Reis' },
  },
};
