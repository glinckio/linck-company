import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from '../src/config.ts';
import { isWorkBranch, validateRunRequest } from '../src/validate.ts';
import { baseRequest } from './helpers.ts';

describe('run request validation', () => {
  it('accepts a well-formed request', () => {
    const r = validateRunRequest({ ...baseRequest, push: true, timeoutMinutes: 30 }, 120);
    expect(r.ok).toBe(true);
  });

  it.each([
    ['floorId', { floorId: 'floor.3' }],
    ['repository', { repository: 'https://github.com/acme/loja' }],
    ['repository', { repository: 'acme/loja.git' }],
    ['agentName', { agentName: 'x\ny' }],
    ['prompt', { prompt: '' }],
    ['branch', { branch: 'main' }],
    ['branch', { branch: 'agents/../main' }],
    ['timeoutMinutes', { timeoutMinutes: 500 }],
    ['model', { model: 'Opus; rm -rf' }],
    ['allowedTools', { allowedTools: 'Read' }],
  ])('rejects a bad %s', (field, patch) => {
    const r = validateRunRequest({ ...baseRequest, ...patch }, 120);
    expect(r).toMatchObject({ ok: false, error: `campo inválido: ${field}` });
  });

  it.each([
    'Bash',
    'Bash(*)',
    'Bash(git push origin main)',
    'Bash(git remote add x y)',
    'Bash(gh pr merge 1)',
    'Bash(curl https://x)',
  ])('never grants %s', (tool) => {
    const r = validateRunRequest({ ...baseRequest, allowedTools: ['Read', tool] }, 120);
    expect(r).toMatchObject({ ok: false, error: 'allowedTools pede uma ferramenta proibida' });
  });

  it('only work branches under agents/', () => {
    expect(isWorkBranch('agents/run_1')).toBe(true);
    expect(isWorkBranch('agents/task-42/dev')).toBe(true);
    expect(isWorkBranch('main')).toBe(false);
    expect(isWorkBranch('agents/')).toBe(false);
    expect(isWorkBranch('agents/a..b')).toBe(false);
  });
});

describe('config', () => {
  it('requires a long API token', () => {
    expect(() => loadConfig({ RUNNER_API_TOKEN: 'short' })).toThrow(ConfigError);
  });

  it('reads one GitHub token per floor and sane defaults', () => {
    const c = loadConfig({
      RUNNER_API_TOKEN: 'x'.repeat(40),
      GITHUB_TOKEN_FLOOR_2: ' ghp_two ',
      RUNNER_ALLOWED_ORIGINS: 'https://empresa.example.com, http://localhost:5173',
    });
    expect(c.githubTokens).toEqual({ 'floor.1': null, 'floor.2': 'ghp_two' });
    expect(c.allowedOrigins).toEqual(['https://empresa.example.com', 'http://localhost:5173']);
    expect(c.maxConcurrent).toBe(1);
    expect(c.gitBaseUrl).toBe('https://github.com');
  });
});
