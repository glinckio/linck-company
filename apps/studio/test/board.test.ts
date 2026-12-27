import { describe, expect, it } from 'vitest';
import { checkBoard } from '../src/board/check.ts';
import { SAMPLE } from '../src/board/sample.ts';
import { poseOf, secondsOf } from '../src/board/timing.ts';
import type { Actor, Board } from '../src/board/types.ts';

const check = (b: unknown) => checkBoard(b, SAMPLE.words, SAMPLE.examples).join(' | ');
const change = (fn: (b: Board) => void) => {
  const b = structuredClone(SAMPLE.board);
  fn(b);
  return check(b);
};

describe('board gate', () => {
  it('accepts the sample', () => expect(check(SAMPLE.board)).toBe(''));

  it('refuses anything that is not a board, without throwing', () => {
    for (const bad of [null, 'x', 3, [], {}, { shots: [1], actors: [null], camera: 'x' }]) {
      expect(check(bad)).not.toBe('');
    }
  });

  it('refuses a moment outside the narration and unknown names', () => {
    const found = change((b) => {
      (b.actors[0] as Actor).from = { at: 9999 };
      (b.actors[1] as Actor).color = 'pink' as never;
      (b.actors[1] as Actor).type = 'video' as never;
    });
    expect(found).toContain('número de palavra');
    expect(found).toContain('cor desconhecida');
    expect(found).toContain('"type" desconhecido');
  });

  it('a terminal can only show output that really happened', () => {
    const found = change((b) => {
      b.actors.push({ id: 'fake', type: 'terminal', x: 540, y: 700, text: 'inventado' });
    });
    expect(found).toContain('saída real');
  });

  it('sees text cut by the edge, over the captions and piled up', () => {
    const add = (a: Partial<Actor>) =>
      change((b) =>
        b.actors.push({ id: 'novo', type: 'text', x: 540, y: 300, text: 'texto', ...a }),
      );
    expect(add({ text: 'um texto comprido demais para caber' })).toContain('cortada na borda');
    expect(add({ y: 1360 })).toContain('invade a legenda');
    const first = SAMPLE.board.actors.find((a) => !a.from) as Actor;
    expect(add({ x: first.x, y: first.y })).toContain('uma em cima da outra');
  });

  it('sees circles over captions and over loose text', () => {
    const add = (...list: Actor[]) => change((b) => b.actors.push(...list));
    const ball: Actor = { id: 'bola', type: 'circle', x: 540, y: 300, w: 200, text: '0' };
    expect(add({ ...ball, y: 1330 })).toContain('peça bola: invade a legenda');
    const label: Actor = { id: 'rotulo', type: 'text', x: 680, y: 300, size: 60, text: '===' };
    expect(add(ball, label)).toContain('encosta no círculo bola');
    expect(add(ball, { ...label, on: 'bola' })).not.toContain('peça rotulo:');
    expect(add(ball, { ...label, x: 760 })).not.toContain('peça rotulo:');
  });

  it('sees an arrow over the text of another piece, unless it is hidden behind it', () => {
    const ball: Actor = { id: 'bola', type: 'circle', x: 540, y: 300, w: 200, text: '-0' };
    const arrow = (y2: number): Actor => ({
      id: 'seta',
      type: 'arrow',
      x: 540,
      y: 900,
      x2: 540,
      y2,
    });
    const add = (...list: Actor[]) => change((b) => b.actors.push(...list));
    expect(add(ball, arrow(300))).toContain('peça seta: a seta passa por cima do texto de bola');
    expect(add(arrow(300), ball)).not.toContain('por cima do texto de bola');
    expect(add(ball, arrow(410))).not.toContain('por cima do texto de bola');
  });

  it('sees an outline across the letters, but lets it mark a whole word', () => {
    const ring = (x: number, w: number) =>
      change((b) =>
        b.actors.push(
          // 13 letters of 36 px: from x 306 to x 774.
          {
            id: 'linha',
            type: 'text',
            font: 'mono',
            x: 540,
            y: 300,
            size: 60,
            text: 'const x = 100',
          },
          { id: 'aro', type: 'ring', x, y: 300, w, h: 110 },
        ),
      );
    expect(ring(540, 520)).not.toContain('corta as letras de linha');
    expect(ring(396, 200)).not.toContain('corta as letras de linha');
    expect(ring(440, 200)).toContain('o contorno corta as letras de linha');
  });

  it('sees two texts sharing a place while one replaces the other', () => {
    const swap = (delay: number) =>
      change((b) =>
        b.actors.push(
          { id: 'velho', type: 'text', x: 540, y: 300, text: 'antes', until: { at: 6 } },
          { id: 'novo', type: 'text', x: 540, y: 300, text: 'depois', from: { at: 6, delay } },
        ),
      );
    expect(swap(-0.3)).toContain('peças velho e novo: aparecem uma sobre a outra na troca');
    expect(swap(0.1)).not.toContain('peças velho e novo');
  });

  it('refuses fields the renderer would ignore', () => {
    const found = change((b) => {
      (b.actors[0] as Actor).moves = [{ at: 1, size: 90 } as never];
      Object.assign(b.actors[1] as Actor, { colour: 'red' });
    });
    expect(found).toContain('use "scale"');
    expect(found).toContain('campo que não existe: colour');
  });

  it('sees an empty card cut by the edge', () => {
    const found = change((b) =>
      b.actors.push({ id: 'caixa', type: 'card', x: 900, y: 300, w: 600, h: 100 }),
    );
    expect(found).toContain('peça caixa: cortada na borda');
  });

  it('sees a piece forgotten on screen, unless something still points at it', () => {
    const piece: Actor = { id: 'resto', type: 'text', x: 100, y: 200, size: 40, text: '1' };
    const pointers = SAMPLE.board.shots.map(
      (s, i): Actor => ({
        id: `p${i}`,
        type: 'ring',
        x: 100,
        y: 200,
        on: 'resto',
        from: { at: s.at },
      }),
    );
    expect(change((b) => b.actors.push(piece))).toContain('peça resto: esquecida');
    expect(change((b) => b.actors.push(piece, ...pointers))).not.toContain('esquecida');
  });

  it('sees a picture that stops', () => {
    const found = change((b) => {
      for (const a of b.actors) a.moves = [];
    });
    expect(found).toContain('nada acontece');
  });
});

describe('pose', () => {
  const a: Actor = {
    id: 'a',
    type: 'card',
    x: 100,
    y: 0,
    moves: [
      { at: 2, x: 300, dur: 1, ease: 'linear' },
      { at: 1, x: 200, dur: 0, text: 'novo' },
    ],
  };
  it('applies moves in time order, whatever the order they were written in', () => {
    const f = (n: number) => Math.round(secondsOf({ at: n }, SAMPLE.words) * 30);
    expect(poseOf(a, 0, SAMPLE.words).x).toBe(100);
    expect(poseOf(a, f(1), SAMPLE.words)).toMatchObject({ x: 200, text: 'novo' });
    expect(poseOf(a, f(2) + 30, SAMPLE.words).x).toBe(300);
  });
});
