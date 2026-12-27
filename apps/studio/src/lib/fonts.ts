import { getInfo as mono } from '@remotion/google-fonts/JetBrainsMono';
import { getInfo as serif } from '@remotion/google-fonts/Lora';
import { getInfo as poppins } from '@remotion/google-fonts/Poppins';

export const SUBSETS = ['latin', 'latin-ext'] as const;
export const WEIGHTS = {
  title: ['600', '800'],
  mono: ['400', '700'],
  serif: ['400', '700'],
} as const;

export interface FontFile {
  family: string;
  weight: string;
  url: string;
  unicodeRange: string;
  /** Name under `public/fonts` when the studio has no internet. */
  file: string;
}

interface Info {
  fontFamily: string;
  unicodeRanges: Record<string, string>;
  fonts: Record<string, Record<string, Record<string, string>>>;
}

/** Every font file the videos use, with where Google serves it. */
export function fontFiles(): FontFile[] {
  const sources: Array<[Info, readonly string[]]> = [
    [poppins(), WEIGHTS.title],
    [mono(), WEIGHTS.mono],
    [serif(), WEIGHTS.serif],
  ];
  return sources.flatMap(([info, weights]) =>
    weights.flatMap((weight) =>
      SUBSETS.map((subset) => {
        const url = info.fonts.normal?.[weight]?.[subset];
        const unicodeRange = info.unicodeRanges[subset];
        if (!url || !unicodeRange) throw new Error(`fonte ausente: ${info.fontFamily} ${weight}`);
        const file = `${info.fontFamily.replace(/\s/g, '')}-${weight}-${subset}.woff2`;
        return { family: info.fontFamily, weight, url, unicodeRange, file };
      }),
    ),
  );
}
