import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '..');
const FORBIDDEN =
  /from\s+['"](react|react-dom|three|zustand|@react-three\/[^'"]+|three\/[^'"]+)['"]/;
const BROWSER_GLOBALS = /\b(window|document|requestAnimationFrame|localStorage)\b/;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : path.endsWith('.ts') ? [path] : [];
  });
}

describe('architecture boundary (ADR-0001)', () => {
  it('core has no runtime dependencies', () => {
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
    expect(pkg.dependencies ?? {}).toEqual({});
  });

  it('core source does not import UI/rendering libraries or use browser globals', () => {
    const offenders = files(join(root, 'src')).filter((f) => {
      const code = readFileSync(f, 'utf8');
      return FORBIDDEN.test(code) || BROWSER_GLOBALS.test(code);
    });
    expect(offenders).toEqual([]);
  });
});
