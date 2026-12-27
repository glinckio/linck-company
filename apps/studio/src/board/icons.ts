import type { IconName } from './types.ts';

/** Line icons drawn for the channel, in a 100 x 100 box. */
export const ICON_PATH: Readonly<Record<IconName, string>> = {
  check: 'M14,54 L40,80 L86,24',
  cross: 'M20,20 L80,80 M80,20 L20,80',
  user: 'M50,48 a19,19 0 1 0 -0.1,0 z M14,90 c0,-42 72,-42 72,0',
  server: 'M12,14 h76 v30 h-76 z M12,56 h76 v30 h-76 z M28,29 h1 M28,71 h1 M48,29 h26 M48,71 h26',
  database:
    'M14,24 c0,-18 72,-18 72,0 c0,18 -72,18 -72,0 z M14,24 v52 c0,18 72,18 72,0 v-52 M14,50 c0,18 72,18 72,0',
  file: 'M20,8 h40 l22,22 v62 h-62 z M60,8 v22 h22 M36,52 h30 M36,70 h30',
  clock: 'M50,10 a40,40 0 1 0 0.1,0 z M50,28 v24 l17,12',
  lock: 'M18,46 h64 v44 h-64 z M32,46 v-14 c0,-26 36,-26 36,0 v14 M50,62 v12',
  bolt: 'M58,6 L22,56 h26 L42,94 L80,42 h-27 z',
  phone: 'M28,6 h44 q8,0 8,8 v72 q0,8 -8,8 h-44 q-8,0 -8,-8 v-72 q0,-8 8,-8 z M44,80 h12',
};
