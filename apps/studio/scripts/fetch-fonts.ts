/** Saves the videos' fonts (all SIL OFL) in public/fonts, for a studio without internet. */
import { mkdir, writeFile } from 'node:fs/promises';
import { fontFiles } from '../src/lib/fonts.ts';

const dir = new URL('../public/fonts/', import.meta.url);
await mkdir(dir, { recursive: true });
for (const f of fontFiles()) {
  const res = await fetch(f.url);
  if (!res.ok) throw new Error(`${f.url}: ${res.status}`);
  await writeFile(new URL(f.file, dir), Buffer.from(await res.arrayBuffer()));
  console.log(f.file);
}
