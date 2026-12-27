import { INK } from '../lib/theme-colors.ts';

const TOKEN =
  /(\/\/.*$)|('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`)|\b(const|let|var|function|return|if|else|for|while|of|in|new|class|extends|async|await|try|catch|finally|throw|typeof|instanceof|import|export|from|default|switch|case|break|continue|null|undefined|true|false|this|yield|delete|void)\b|\b(\d[\d_.]*n?)\b|([A-Za-z_$][\w$]*)(?=\()/g;

/** Colors one line of JavaScript. Concatenated parts are always the original line. */
export function highlight(line: string): Array<{ text: string; color: string }> {
  const out: Array<{ text: string; color: string }> = [];
  let last = 0;
  for (const m of line.matchAll(TOKEN)) {
    if (m.index > last) out.push({ text: line.slice(last, m.index), color: INK.text });
    const color = m[1]
      ? INK.dim
      : m[2]
        ? INK.lime
        : m[3]
          ? INK.keyword
          : m[4]
            ? INK.number
            : INK.func;
    out.push({ text: m[0], color });
    last = m.index + m[0].length;
  }
  if (last < line.length) out.push({ text: line.slice(last), color: INK.text });
  return out;
}
