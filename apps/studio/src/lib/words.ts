/** Narration timing, in seconds. */
export interface Word {
  text: string;
  start: number;
  end: number;
}

const norm = (s: string) => s.toLowerCase().replace(/^["'“([]+|["'”)\].,?!:;]+$/g, '');

/**
 * Frame in which a word is spoken: the `nth` hit at or after second `after`. A word that is not
 * in the narration is an error: a visual cue must never silently fall on frame 0.
 */
export function cueFinder(words: readonly Word[], fps: number) {
  return (needle: string, opts: { nth?: number; after?: number } = {}): number => {
    const { nth = 1, after = 0 } = opts;
    const hits = words.filter((w) => w.start >= after && norm(w.text) === norm(needle));
    const hit = hits[nth - 1];
    if (!hit) throw new Error(`"${needle}" (${nth}ª após ${after}s) não está na narração`);
    return Math.round(hit.start * fps);
  };
}

/** Caption lines: at most `max` words; a sentence ends the line, a comma only a line of 3+. */
export function captionLines(words: readonly Word[], max = 4): Word[][] {
  const out: Word[][] = [];
  let line: Word[] = [];
  words.forEach((w, i) => {
    line.push(w);
    const ends = /[.?!:;]$/.test(w.text);
    // One word left in the sentence: keep it on this line instead of alone on the next.
    const widow = !ends && /[.?!:;]$/.test(words[i + 1]?.text ?? '');
    if (ends || (line.length >= max && !widow) || (line.length >= 3 && w.text.endsWith(','))) {
      out.push(line);
      line = [];
    }
  });
  if (line.length) out.push(line);
  return out;
}
