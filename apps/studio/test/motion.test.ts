import { describe, expect, it } from 'vitest';
import { ease, enter, follow, mixColor } from '../src/lib/motion.ts';
import { problems, type Shot } from '../src/lib/storyboard.ts';
import { captionLines, cueFinder } from '../src/lib/words.ts';

const w = (text: string, start: number) => ({ text, start, end: start + 0.2 });

describe('motion', () => {
  it('holds, moves and holds again', () => {
    const moves = [{ at: 10, to: 100, dur: 10, ease: ease.linear }];
    expect(follow(0, 5, moves)).toBe(5);
    expect(follow(15, 0, moves)).toBe(50);
    expect(follow(99, 5, moves)).toBe(100);
  });

  it('continues from where it is when a move interrupts another', () => {
    const moves = [
      { at: 0, to: 100, dur: 10, ease: ease.linear },
      { at: 5, to: 0, dur: 10, ease: ease.linear },
    ];
    expect(follow(5, 0, moves)).toBe(50);
    expect(follow(10, 0, moves)).toBe(25);
  });

  it('every ease starts at 0 and ends at 1', () => {
    for (const e of Object.values(ease)) {
      expect(e(0)).toBeCloseTo(0);
      expect(e(1)).toBeCloseTo(1);
    }
    expect(enter(3, 10)).toBe(0);
    expect(mixColor('#000000', '#ffffff', 0.5)).toBe('#808080');
  });
});

describe('words', () => {
  it('finds a word by occurrence and time, and refuses one that is not spoken', () => {
    const cue = cueFinder([w('Um,', 0), w('dois', 1), w('um.', 2)], 30);
    expect(cue('um')).toBe(0);
    expect(cue('um', { nth: 2 })).toBe(60);
    expect(cue('um', { after: 1 })).toBe(60);
    expect(() => cue('três')).toThrow(/não está na narração/);
  });

  it('breaks captions at sentences and leaves no word alone', () => {
    const text = (s: string) =>
      captionLines(s.split(' ').map((t, i) => w(t, i))).map((l) => l.map((x) => x.text).join(' '));
    expect(text('10, 1 e 3. Ele devolve:')).toEqual(['10, 1 e 3.', 'Ele devolve:']);
    expect(text('Segue pra mais JavaScript bizarro.')).toEqual([
      'Segue pra mais JavaScript bizarro.',
    ]);
  });
});

describe('storyboard gate', () => {
  const shot = (id: string, kind: Shot['kind'], from: number, to: number): Shot => ({
    id,
    kind,
    from,
    to,
    teaches: 'x',
    moves: 'y',
  });

  it('refuses gaps, repeated kinds, long shots and a missing signature shot', () => {
    const found = problems([shot('a', 'code', 0, 9), shot('b', 'code', 10, 12)], 15).join(' | ');
    for (const p of ['buraco', 'mesmo tipo', 'mais de 8 s', 'termina sem cena', 'exclusiva']) {
      expect(found).toContain(p);
    }
  });
});
