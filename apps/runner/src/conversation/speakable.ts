/**
 * Text written for the screen → text written for the ear (pt-BR), right before the voice. The
 * transcript keeps "US$ 5,00" and "glinckio/loja-ana"; the voice says "5 dólares" and
 * "loja ana". The prompts already ask for spoken text; this catches what slips through.
 */
const amount = (raw: string, unit: [string, string], cents: [string, string]): string => {
  // "1.234,56" (pt-BR) or "1,234.56" / "12.50" (en).
  const t = raw.trim();
  let whole = t;
  let frac = '';
  const br = /^(\d{1,3}(?:\.\d{3})*|\d+),(\d{1,2})$/.exec(t);
  const en = /^(\d{1,3}(?:,\d{3})*|\d+)\.(\d{1,2})$/.exec(t);
  if (br) [, whole = t, frac = ''] = br;
  else if (en) [, whole = t, frac = ''] = en;
  const n = Number(whole.replace(/[.,]/g, ''));
  const c = frac ? Number(frac.padEnd(2, '0')) : 0;
  if (!Number.isFinite(n)) return t;
  const main = n === 0 && c > 0 ? '' : `${n} ${n === 1 ? unit[0] : unit[1]}`;
  const tail = c > 0 ? `${c} ${c === 1 ? cents[0] : cents[1]}` : '';
  return [main, tail].filter(Boolean).join(' e ');
};

const NUM = String.raw`(\d[\d.,]*\d|\d)`;

export function speakable(text: string): string {
  return (
    text
      // Money.
      .replace(new RegExp(String.raw`US\$\s?${NUM}`, 'g'), (_, v: string) =>
        amount(v, ['dólar', 'dólares'], ['centavo', 'centavos']),
      )
      .replace(new RegExp(String.raw`R\$\s?${NUM}`, 'g'), (_, v: string) =>
        amount(v, ['real', 'reais'], ['centavo', 'centavos']),
      )
      .replace(new RegExp(String.raw`(?<![\w])\$\s?${NUM}`, 'g'), (_, v: string) =>
        amount(v, ['dólar', 'dólares'], ['centavo', 'centavos']),
      )
      .replace(/US\$/g, 'dólares')
      .replace(/R\$/g, 'reais')
      // Repositories: "owner/name-of-repo" → "name of repo".
      .replace(/\b[A-Za-z0-9-]{1,39}\/([A-Za-z0-9._-]{1,100})\b/g, (_, name: string) =>
        name.replace(/[-_.]+/g, ' '),
      )
      // Pull requests and numbers.
      .replace(/\bPRs\b/g, 'pull requests')
      .replace(/\bPR\b/g, 'pull request')
      .replace(/#\s?(\d+)/g, 'número $1')
      .replace(/(\d)\s?%/g, '$1 por cento')
      .replace(/\s&\s/g, ' e ')
      .replace(/\be\.g\.|\bex\.:?/gi, 'por exemplo')
      // Leftover symbols that voices read aloud.
      .replace(/[*_~^|<>{}[\]\\]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  );
}
