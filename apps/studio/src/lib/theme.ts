import { loadFont as loadMono } from '@remotion/google-fonts/JetBrainsMono';
import { loadFont as loadSerif } from '@remotion/google-fonts/Lora';
import { loadFont as loadPoppins } from '@remotion/google-fonts/Poppins';
import { cancelRender, continueRender, delayRender, staticFile } from 'remotion';
import { fontFiles } from './fonts.ts';

const subsets: ('latin' | 'latin-ext')[] = ['latin', 'latin-ext'];

/** The studio container has no internet: its fonts come inside the image (`fetch-fonts.ts`). */
function loadLocal() {
  const wait = delayRender('fontes locais');
  Promise.all(
    fontFiles().map(async (f) => {
      const face = new FontFace(f.family, `url(${staticFile(`fonts/${f.file}`)})`, {
        weight: f.weight,
        unicodeRange: f.unicodeRange,
      });
      document.fonts.add(await face.load());
    }),
  ).then(() => continueRender(wait), cancelRender);
  return { title: 'Poppins', mono: 'JetBrains Mono', serif: 'Lora' };
}

const loadRemote = () => ({
  title: loadPoppins('normal', { weights: ['600', '800'], subsets }).fontFamily,
  mono: loadMono('normal', { weights: ['400', '700'], subsets }).fontFamily,
  /** Printed matter (dictionary, book, newspaper). */
  serif: loadSerif('normal', { weights: ['400', '700'], subsets }).fontFamily,
});

/** Remotion hands `REMOTION_*` variables to the page. */
export const FONT = process.env.REMOTION_LOCAL_FONTS === '1' ? loadLocal() : loadRemote();

export { INK } from './theme-colors.ts';

/** Vertical short. */
export const SHORT = { width: 1080, height: 1920, fps: 30 };
