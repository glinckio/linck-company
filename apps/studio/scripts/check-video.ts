/**
 * Objective checks of a rendered video. Usage:
 *   node scripts/check-video.ts <file.mp4> <seconds>
 */
import { checkVideo } from '../server/check-video.ts';

const [file, expected] = process.argv.slice(2);
if (!file || !expected) {
  console.error('uso: node scripts/check-video.ts <arquivo> <segundos>');
  process.exit(2);
}
const checks = await checkVideo(file, Number(expected));
for (const c of checks) console.log(`${c.ok ? '✔' : '✖'} ${c.name}: ${c.detail}`);
process.exit(checks.every((c) => c.ok) ? 0 : 1);
