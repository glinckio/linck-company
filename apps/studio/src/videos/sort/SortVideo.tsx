import { AbsoluteFill, Html5Audio, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { Backdrop } from '../../lib/Backdrop.tsx';
import { Block, type BlockLook, T } from '../../lib/Block.tsx';
import { Captions } from '../../lib/Captions.tsx';
import { during, ease, enter, follow, type Move, mix, mixColor } from '../../lib/motion.ts';
import { FONT, INK, SHORT } from '../../lib/theme.ts';
import { cueFinder } from '../../lib/words.ts';
import { FACTS } from './facts.ts';
import { DURATION } from './storyboard.ts';
import words from './words.json' with { type: 'json' };

const cue = cueFinder(words, SHORT.fps);

/** Every visual event hangs on a spoken word. */
const AT = {
  say10: cue('10'),
  say1: cue('1'),
  say3: cue('3'),
  returns: cue('devolve'),
  out1: cue('1', { after: 4.5 }),
  out10: cue('10', { after: 5 }),
  out3: cue('3', { after: 5 }),
  why: cue('porque'),
  text: cue('texto'),
  sorts: cue('ordena'),
  dictionary: cue('dicionário'),
  compare: cue('E', { after: 12 }),
  because: cue('porque', { nth: 2 }),
  first1: cue('1', { after: 15 }),
  first3: cue('3', { after: 16 }),
  fix: cue('pra'),
  fn: cue('passe'),
  comparison: cue('comparação'),
  a: cue('a', { after: 20 }),
  minus: cue('menos'),
  b: cue('b'),
  nowYes: cue('aí'),
  ok1: cue('1', { after: 22 }),
  ok3: cue('3', { after: 23 }),
  ok10: cue('10', { after: 24 }),
  careful: cue('E', { after: 24.8 }),
  mutates: cue('altera'),
  unless: cue('se'),
  copy: cue('toSorted'),
  follow: cue('segue'),
};

const VALUES = FACTS.input;
type Value = (typeof VALUES)[number];
const SLOT = [250, 520, 790] as const;
const GROUND = 1290;
const UNIT = 58;
const CARD = 230;

const slotOf = (order: readonly number[], v: Value) => SLOT[order.indexOf(v)] ?? 0;

const LIME: BlockLook = { front: INK.lime, side: INK.limeSide, top: INK.limeTop };
const RED: BlockLook = { front: INK.red, side: INK.redSide, top: INK.redTop };
const IDLE: BlockLook = { front: '#4a5c50', side: '#2c3a32', top: '#6d8375' };
const PAPER: BlockLook = { front: INK.paper, side: INK.paperSide, top: '#fffaf0' };
const MARKER: BlockLook = { front: '#cdee83', side: '#a9cc5c', top: '#e4ffa8' };

const blend = (a: BlockLook, b: BlockLook, t: number): BlockLook => ({
  front: mixColor(a.front, b.front, t),
  side: mixColor(a.side, b.side, t),
  top: mixColor(a.top, b.top, t),
});

const swap = (at: number, order: readonly number[], v: Value, dur = 20): Move => ({
  at,
  to: slotOf(order, v),
  dur,
  ease: ease.inOut,
});

/** Dictionary rows: the alphabetical order the engine really uses. */
const ROW_Y: Record<Value, number> = { 1: 610, 10: 850, 3: 1090 };
const CODE_X: Record<Value, number> = { 10: 342, 1: 573, 3: 771 };
const SAID: Record<Value, number> = { 10: AT.say10, 1: AT.say1, 3: AT.say3 };
const FIXED: Record<Value, number> = { 1: AT.ok1, 3: AT.ok3, 10: AT.ok10 };
const LETTER: Record<Value, string> = { 10: 'N', 1: 'a', 3: 'N' };
const REBUILD = AT.nowYes + 10;
const BRAND = AT.follow + 2;

/** One number, followed through the whole video. */
function Column({ v }: { v: Value }) {
  const f = useCurrentFrame();
  const i = VALUES.indexOf(v);
  if (f >= AT.compare + 8 && f < AT.comparison - 2) return null;

  const x = follow(f, slotOf(VALUES, v), [
    swap(AT.returns, FACTS.defaultSort, v),
    { at: AT.sorts + i * 3, to: 235, dur: 18, ease: ease.inOut },
    { at: AT.comparison - 4, to: v === 10 ? 225 : 520, dur: 0 },
    swap(REBUILD, FACTS.numericSort, v, 16),
    swap(AT.careful + 4, VALUES, v, 18),
    swap(AT.mutates, FACTS.numericSort, v, 18),
    swap(AT.unless, VALUES, v, 18),
    { at: BRAND, to: 540 + (i - 1) * 290, dur: 18, ease: ease.inOut },
  ]);
  // Standing from the very first frame: it is also what the feed shows as a still.
  const h = follow(f, v * UNIT, [
    { at: AT.text + i * 3, to: CARD, dur: 14, ease: ease.over },
    { at: AT.sorts + i * 3, to: 170, dur: 14 },
    { at: AT.comparison - 4, to: 0, dur: 0 },
    ...(v === 3 ? [] : [{ at: AT.comparison, to: v * 45, dur: 14, ease: ease.over }]),
    { at: REBUILD + (v === 3 ? 7 : 0), to: v * UNIT, dur: 14, ease: ease.over },
    { at: BRAND, to: 270, dur: 18, ease: ease.over },
  ]);
  const base = follow(f, GROUND, [
    { at: AT.sorts + i * 3, to: ROW_Y[v] + 85, dur: 18, ease: ease.inOut },
    { at: AT.comparison - 4, to: GROUND, dur: 0 },
    { at: BRAND, to: 980, dur: 18, ease: ease.inOut },
  ]);
  const w = follow(f, 190, [
    { at: AT.text + i * 3, to: 250, dur: 12 },
    { at: AT.comparison - 4, to: 190, dur: 0 },
    { at: BRAND, to: 250, dur: 18 },
  ]);
  const depth = follow(f, 34, [
    { at: AT.text + i * 3, to: 0, dur: 10 },
    { at: AT.comparison - 4, to: 34, dur: 0 },
  ]);

  let look = blend(IDLE, LIME, enter(f, SAID[v], 6));
  look = blend(look, RED, enter(f, AT.returns + 8, 12));
  look = blend(look, PAPER, enter(f, AT.text + i * 3, 8));
  look = blend(look, MARKER, enter(f, AT.sorts + 6, 10));
  if (f >= AT.comparison - 4) look = blend(IDLE, LIME, enter(f, FIXED[v], 6));
  look = blend(look, RED, enter(f, AT.mutates, 6) * (1 - enter(f, AT.unless, 8)));
  look = blend(look, IDLE, enter(f, AT.copy, 8) * (1 - enter(f, BRAND, 10)));

  // The number leaves the code, lands on its column, and later moves inside the card.
  const fly = enter(f, SAID[v] - 9, 9, ease.in);
  const inside = follow(f, 0, [
    { at: AT.text + i * 3, to: 1, dur: 10 },
    { at: AT.comparison - 4, to: 0, dur: 0 },
    { at: BRAND, to: 1, dur: 14 },
  ]);
  const top = base - h;
  const above = top - 40;
  const middle = base - h / 2 + 36;
  const landed = f >= SAID[v] || f >= AT.comparison;
  const lx = f < SAID[v] ? mix(CODE_X[v], x, fly) : x;
  const ly = f < SAID[v] ? mix(230, above, fly) : mix(above, middle, inside);
  const quoted = f >= AT.text + i * 3 + 4 && f < AT.comparison - 4;
  const brand = f >= BRAND + 8;
  const ink = mixColor(INK.text, brand ? '#0d1a05' : INK.print, inside);
  const visible = h > 1;

  return (
    <g>
      {visible ? <Block x={x} base={base} w={w} h={h} depth={depth} look={look} /> : null}
      {visible && (landed || fly > 0) ? (
        <T
          x={lx + (inside < 0.5 && landed ? depth / 2 : 0)}
          y={brand ? base - 75 : ly - (inside < 0.5 && landed ? depth * 0.4 : 0)}
          size={brand ? 190 : quoted ? 92 : 112}
          fill={ink}
          font={brand ? FONT.title : FONT.mono}
          weight={brand ? 800 : 700}
        >
          {brand ? LETTER[v] : quoted ? `"${v}"` : String(v)}
        </T>
      ) : null}
    </g>
  );
}

/** A line over the tops: a staircase when sorted, a broken one when not. */
function Skyline({
  order,
  times,
  until,
  color,
}: {
  order: readonly number[];
  times: readonly number[];
  until: number;
  color: string;
}) {
  const f = useCurrentFrame();
  if (f < (times[0] ?? 0) || f > until + 10) return null;
  const pts = order.map((v, i) => ({ x: (SLOT[i] ?? 0) + 17, y: GROUND - v * UNIT - 225 }));
  const [p0, p1, p2] = pts;
  if (!p0 || !p1 || !p2) return null;
  const a = enter(f, times[1] ?? 0, 8, ease.inOut);
  const b = enter(f, times[2] ?? 0, 8, ease.inOut);
  const mid = { x: mix(p0.x, p1.x, a), y: mix(p0.y, p1.y, a) };
  const end = { x: mix(p1.x, p2.x, b), y: mix(p1.y, p2.y, b) };
  const path = `M${p0.x},${p0.y} L${mid.x},${mid.y}${b > 0 ? ` L${end.x},${end.y}` : ''}`;
  return (
    <g opacity={1 - enter(f, until, 8)}>
      <path
        d={path}
        fill="none"
        stroke={color}
        strokeWidth={12}
        strokeLinejoin="round"
        strokeLinecap="round"
        strokeDasharray="2 24"
      />
    </g>
  );
}

function OpeningCode() {
  const f = useCurrentFrame();
  const out = enter(f, AT.why + 6, 14, ease.in);
  const call = enter(f, cue('javascript'), 10, ease.over);
  const result = enter(f, AT.returns + 4, 10);
  return (
    <g transform={`translate(0 ${-out * 700})`}>
      <T x={210} y={230} size={110} anchor="start" fill={INK.text}>
        <tspan fill={INK.dim}>[</tspan>
        <tspan fill={f >= AT.say10 - 9 ? '#4c554e' : INK.number}>10</tspan>
        <tspan fill={INK.dim}>, </tspan>
        <tspan fill={f >= AT.say1 - 9 ? '#4c554e' : INK.number}>1</tspan>
        <tspan fill={INK.dim}>, </tspan>
        <tspan fill={f >= AT.say3 - 9 ? '#4c554e' : INK.number}>3</tspan>
        <tspan fill={INK.dim}>]</tspan>
      </T>
      <g opacity={call} transform={`translate(${(1 - call) * -60} 0)`}>
        <T x={210} y={350} size={110} anchor="start" fill={INK.func}>
          .sort<tspan fill={INK.dim}>()</tspan>
        </T>
      </g>
      <g opacity={result}>
        <T x={210} y={455} size={72} anchor="start" fill={INK.red}>
          {`→ [${FACTS.defaultSort.join(', ')}]`}
        </T>
      </g>
    </g>
  );
}

/** The dictionary page: the only bright scene of the video. */
function Dictionary() {
  const f = useCurrentFrame();
  const y = follow(f, 1920, [{ at: AT.sorts, to: 0, dur: 18, ease: ease.inOut }]);
  const head = enter(f, AT.sorts + 12, 12) * (1 - enter(f, AT.compare, 8));
  const note = (v: Value, n: number, start: string, rest: string) => {
    const p = enter(f, AT.dictionary - 6 + n * 5, 10);
    return (
      <g
        key={v}
        opacity={p * (1 - enter(f, AT.compare, 8))}
        transform={`translate(${(1 - p) * 40} 0)`}
      >
        <T
          x={400}
          y={ROW_Y[v] - 4}
          size={54}
          anchor="start"
          font={FONT.serif}
          weight={400}
          fill={INK.print}
        >
          começa com <tspan fontWeight={700}>{start}</tspan>
        </T>
        <T
          x={400}
          y={ROW_Y[v] + 56}
          size={38}
          anchor="start"
          font={FONT.serif}
          weight={400}
          fill={INK.printDim}
        >
          {rest}
        </T>
        <line
          x1={110}
          x2={970}
          y1={ROW_Y[v] + 122}
          y2={ROW_Y[v] + 122}
          stroke={INK.paperLine}
          strokeWidth={3}
        />
      </g>
    );
  };
  return (
    <g transform={`translate(0 ${y})`}>
      <rect x={-1200} y={-200} width={2400} height={2600} fill={INK.paper} />
      {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
        <line
          key={`edge-${i}`}
          x1={34 + i * 7}
          x2={34 + i * 7}
          y1={-200}
          y2={2400}
          stroke={INK.paperLine}
          strokeWidth={2}
          opacity={0.75 - i * 0.07}
        />
      ))}
      <g opacity={head}>
        <T x={110} y={330} size={100} anchor="start" font={FONT.serif} fill={INK.print}>
          dicionário
        </T>
        <T
          x={970}
          y={330}
          size={56}
          anchor="end"
          font={FONT.serif}
          weight={400}
          fill={INK.printDim}
        >
          0 – 9
        </T>
        <line x1={110} x2={970} y1={385} y2={385} stroke={INK.print} strokeWidth={6} />
      </g>
      {note(1, 0, '1', 'e acaba aí')}
      {note(10, 1, '1', 'depois vem um 0')}
      {note(3, 2, '3', 'fica por último')}
    </g>
  );
}

/** "10" against "3", character by character. */
function FirstLetter() {
  const f = useCurrentFrame();
  if (f < AT.compare + 8) return null;
  const open = enter(f, AT.compare + 8, 16, ease.over);
  const lens = enter(f, AT.because, 16, ease.over);
  const lit1 = enter(f, AT.first1, 6);
  const lit3 = enter(f, AT.first3, 6);
  const size = mix(170, 280, open);
  const tile = (id: string, ch: string, x: number, y: number, fill: string, ink: string) => (
    <g key={id}>
      <rect
        x={x - size / 2 + 10}
        y={y - size / 2 + 12}
        width={size}
        height={size}
        rx={26}
        fill="rgba(60,50,20,0.22)"
      />
      <rect x={x - size / 2} y={y - size / 2} width={size} height={size} rx={26} fill={fill} />
      <T x={x} y={y + size * 0.25} size={size * 0.72} fill={ink}>
        {ch}
      </T>
    </g>
  );
  const x1 = mix(235, 360, open);
  const yA = mix(850, 620, open);
  const yB = mix(1090, 1020, open);
  const base = '#cdee83';
  return (
    <g>
      {tile(
        'zero',
        '0',
        mix(300, 690, open),
        yA,
        mixColor(base, '#ddd3b8', lens),
        mixColor(INK.print, '#b5aa88', lens),
      )}
      {tile('one', '1', x1, yA, mixColor(base, INK.lime, lit1), INK.print)}
      {tile('three', '3', x1, yB, mixColor(base, INK.lime, lit3), INK.print)}
      <g opacity={lens}>
        <rect
          x={x1 - 178}
          y={mix(-900, 445, lens)}
          width={356}
          height={750}
          rx={60}
          fill="none"
          stroke={INK.print}
          strokeWidth={14}
        />
        <T x={752} y={835} size={42} font={FONT.serif} weight={400} fill={INK.printDim}>
          nem chega a olhar
        </T>
      </g>
      <g opacity={lit3} transform={`translate(${(1 - lit3) * 30} 0)`}>
        <T x={760} y={1055} size={104} fill={INK.printAccent}>
          {'1 < 3'}
        </T>
      </g>
    </g>
  );
}

const TYPED = '(a, b) => a - b';
const CHAR = 0.6 * 100;

function Comparator() {
  const f = useCurrentFrame();
  if (f < AT.fix - 8 || f > REBUILD + 16) return null;
  const leave = enter(f, REBUILD, 14, ease.in);
  const typed = Math.floor(
    follow(f, 0, [{ at: AT.fn, to: TYPED.length, dur: 34, ease: ease.linear }]),
  );
  const hole = 1 - enter(f, AT.fn, 6);
  const op = enter(f, AT.a, 5);
  const color = (i: number) => {
    if (i >= 10) return mixColor(INK.text, INK.lime, op);
    if (i === 7 || i === 8) return INK.keyword;
    return i === 0 || i === 2 || i === 5 ? INK.dim : INK.text;
  };
  const rest = FACTS.firstDifference;
  const left = follow(f, 0, [
    { at: AT.b, to: rest * 45, dur: 12, ease: ease.over },
    { at: REBUILD, to: 0, dur: 8, ease: ease.in },
  ]);
  const gone = 1 - enter(f, REBUILD, 4);
  const labels = enter(f, AT.comparison + 6, 8) * gone;
  return (
    <g>
      <g transform={`translate(0 ${-leave * 760})`}>
        <T x={90} y={330} size={100} anchor="start" fill={INK.text}>
          nums<tspan fill={INK.func}>.sort</tspan>
          <tspan fill={INK.dim}>(</tspan>
        </T>
        <rect
          x={82}
          y={385}
          width={920}
          height={130}
          rx={22}
          fill={INK.lime}
          fillOpacity={0.07 + 0.05 * Math.sin(f / 5) * hole}
          stroke={INK.lime}
          strokeWidth={4}
          strokeDasharray="18 14"
          opacity={mix(0.35, 1, hole)}
        />
        <rect
          x={90 + CHAR * 10 - 8}
          y={398}
          width={CHAR * 5 + 16}
          height={104}
          rx={16}
          fill={INK.lime}
          opacity={op * 0.18}
        />
        <T x={90} y={485} size={100} anchor="start" fill={INK.text}>
          {[...TYPED].slice(0, typed).map((ch, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: characters of a fixed string
            <tspan key={i} fill={color(i)}>
              {ch}
            </tspan>
          ))}
        </T>
        {typed < TYPED.length && f % 16 < 10 ? (
          <rect x={92 + typed * CHAR} y={405} width={14} height={92} fill={INK.lime} />
        ) : null}
        <T x={90} y={640} size={100} anchor="start" fill={INK.dim}>
          )
        </T>
      </g>
      {left > 1 ? (
        <g>
          <Block x={820} base={GROUND} w={190} h={left} look={LIME} />
          <T x={837} y={GROUND - left - 54} size={112} fill={INK.lime}>
            {rest}
          </T>
        </g>
      ) : null}
      <g opacity={enter(f, AT.minus, 6) * gone}>
        <T x={385} y={1180} size={120} fill={INK.text}>
          -
        </T>
      </g>
      <g opacity={enter(f, AT.b, 6) * gone}>
        <T x={682} y={1180} size={100} fill={INK.text}>
          =
        </T>
      </g>
      <g opacity={labels}>
        <T x={225} y={GROUND + 72} size={56} fill={INK.dim}>
          a
        </T>
        <T x={520} y={GROUND + 72} size={56} fill={INK.dim}>
          b
        </T>
        <T x={820} y={GROUND + 72} size={48} fill={INK.lime} opacity={enter(f, AT.b + 5, 6)}>
          {'> 0: troca'}
        </T>
      </g>
    </g>
  );
}

/** Same array or a new one: ghosts mark where the original used to be. */
function Mutation() {
  const f = useCurrentFrame();
  if (f < AT.careful || f > BRAND + 14) return null;
  const leave = enter(f, BRAND, 10);
  const ghosts = enter(f, AT.mutates + 6, 8) * (1 - enter(f, AT.unless, 8));
  return (
    <g opacity={1 - leave}>
      <line
        x1={90}
        x2={1010}
        y1={GROUND + 4}
        y2={GROUND + 4}
        stroke="#5b6b60"
        strokeWidth={8}
        strokeLinecap="round"
      />
      <T x={540} y={GROUND + 92} size={82} fill={mixColor(INK.text, INK.red, ghosts)}>
        nums
      </T>
      {VALUES.map((v) => (
        <rect
          key={v}
          x={slotOf(VALUES, v) - 95}
          y={GROUND - v * UNIT}
          width={190}
          height={v * UNIT}
          fill="none"
          stroke={INK.text}
          strokeWidth={6}
          strokeDasharray="16 14"
          opacity={ghosts * 0.75}
        />
      ))}
    </g>
  );
}

function SortedCopy() {
  const f = useCurrentFrame();
  const start = AT.copy - 6;
  if (f < start || f > BRAND + 14) return null;
  const up = follow(f, 0, [{ at: start, to: -930, dur: 16, ease: ease.inOut }]);
  const text = enter(f, start + 10, 8);
  return (
    <g transform={`translate(0 ${up})`} opacity={1 - enter(f, BRAND, 10)}>
      <line
        x1={90}
        x2={1010}
        y1={GROUND + 4}
        y2={GROUND + 4}
        stroke={INK.limeSide}
        strokeWidth={8}
        strokeLinecap="round"
      />
      {VALUES.map((v) => {
        const x = follow(f, slotOf(VALUES, v), [swap(start + 8, FACTS.numericSort, v, 14)]);
        return (
          <g key={v}>
            <Block x={x} base={GROUND} w={190} h={v * UNIT} look={LIME} />
            <T x={x + 17} y={GROUND - v * UNIT - 54} size={112} fill={INK.text}>
              {v}
            </T>
          </g>
        );
      })}
      <T x={540} y={GROUND + 92} size={82} fill={INK.lime} opacity={text}>
        cópia
      </T>
    </g>
  );
}

function MutationCode() {
  const f = useCurrentFrame();
  const first = enter(f, AT.careful + 4, 10) * (1 - enter(f, AT.unless + 4, 8));
  const second = enter(f, cue('use'), 8) * (1 - enter(f, BRAND, 8));
  const bad = enter(f, AT.mutates, 6);
  return (
    <g>
      <g opacity={first} transform={`translate(0 ${(1 - first) * -40})`}>
        <T x={540} y={350} size={108} fill={INK.text}>
          nums<tspan fill={mixColor(INK.func, INK.red, bad)}>.sort</tspan>
          <tspan fill={INK.dim}>(fn)</tspan>
        </T>
      </g>
      <g opacity={second} transform={`translate(0 ${(1 - second) * 40})`}>
        <T x={540} y={290} size={94} fill={INK.text}>
          nums<tspan fill={INK.lime}>.toSorted</tspan>
          <tspan fill={INK.dim}>(fn)</tspan>
        </T>
      </g>
    </g>
  );
}

function Brand() {
  const f = useCurrentFrame();
  const p = enter(f, BRAND + 12, 12);
  return (
    <g opacity={p} transform={`translate(0 ${(1 - p) * 40})`}>
      <T x={540} y={1130} size={130} font={FONT.title} weight={800} fill={INK.text}>
        Sentido
      </T>
      <T x={540} y={1225} size={54} fill={INK.lime}>
        @nansentido
      </T>
    </g>
  );
}

type Fx = readonly [name: string, frame: number, volume: number];
const SOUND: readonly Fx[] = [
  ['tick', AT.say10, 0.4],
  ['tick', AT.say1, 0.4],
  ['tick', AT.say3, 0.4],
  ['whoosh', AT.returns - 2, 0.3],
  ['wrong', AT.out3 + 6, 0.16],
  ['thud', AT.text + 4, 0.45],
  ['paper', AT.sorts, 0.3],
  ['whoosh', AT.because - 2, 0.25],
  ['tick', AT.first1, 0.4],
  ['tick', AT.first3, 0.4],
  ['paper', AT.fix - 12, 0.28],
  ['tick', AT.fn, 0.2],
  ['tick', AT.fn + 8, 0.2],
  ['tick', AT.fn + 16, 0.2],
  ['tick', AT.fn + 24, 0.2],
  ['thud', AT.b + 4, 0.35],
  ['whoosh', REBUILD, 0.28],
  ['note1', AT.ok1, 0.2],
  ['note2', AT.ok3, 0.2],
  ['note3', AT.ok10, 0.2],
  ['whoosh', AT.careful + 2, 0.22],
  ['wrong', AT.mutates, 0.14],
  ['whoosh', AT.unless, 0.22],
  ['whoosh', AT.copy - 6, 0.26],
  ['thud', BRAND + 10, 0.4],
];

export const SORT_FRAMES = Math.round(DURATION * SHORT.fps);

export const SortVideo: React.FC = () => {
  const f = useCurrentFrame();
  const turn = follow(f, 0, [{ at: AT.fix - 12, to: -1300, dur: 14, ease: ease.inOut }]);
  const paper = during(f, AT.sorts + 6, AT.fix - 3, 4);

  // Camera: pushes in when something is decided, pulls back to compare.
  const zoom = follow(f, 1.04, [
    { at: 0, to: 1, dur: AT.returns, ease: ease.linear },
    { at: AT.why, to: 1.13, dur: 90, ease: ease.inOut },
    { at: AT.sorts, to: 1, dur: 16, ease: ease.inOut },
    { at: AT.because, to: 1.12, dur: 50, ease: ease.inOut },
    { at: AT.fix - 8, to: 1, dur: 16, ease: ease.inOut },
    { at: AT.ok1, to: 1.06, dur: 60, ease: ease.inOut },
    { at: AT.careful, to: 1, dur: 16, ease: ease.inOut },
  ]);
  const cx = follow(f, 540, [
    { at: AT.because, to: 525, dur: 50, ease: ease.inOut },
    { at: AT.fix - 8, to: 540, dur: 16, ease: ease.inOut },
  ]);
  const cy = follow(f, 960, [
    { at: AT.why, to: 1080, dur: 90, ease: ease.inOut },
    { at: AT.sorts, to: 960, dur: 16, ease: ease.inOut },
    { at: AT.because, to: 880, dur: 50, ease: ease.inOut },
    { at: AT.fix - 8, to: 960, dur: 16, ease: ease.inOut },
  ]);
  const hit = Math.max(0, 1 - (f - AT.text - 4) / 14) * (f >= AT.text + 4 ? 1 : 0);
  const shake = Math.sin(f * 2.3) * 12 * hit;

  // The shelf shrinks to make room for the copy.
  const shelf = follow(f, 1, [
    { at: AT.careful, to: 0.86, dur: 18, ease: ease.inOut },
    { at: AT.unless + 6, to: 0.55, dur: 22, ease: ease.inOut },
    { at: BRAND, to: 1, dur: 18, ease: ease.inOut },
  ]);
  const inPage = f >= AT.sorts && f < AT.comparison - 4;

  return (
    <AbsoluteFill>
      <Backdrop x={(540 - cx) * zoom} y={(960 - cy) * zoom} zoom={zoom * mix(1, shelf, 0.5)} />
      <svg
        width={SHORT.width}
        height={SHORT.height}
        viewBox="0 0 1080 1920"
        role="img"
        aria-label="Animação"
        style={{ position: 'absolute', inset: 0 }}
      >
        <g transform={`translate(${540 + shake} 960) scale(${zoom}) translate(${-cx} ${-cy})`}>
          <OpeningCode />
          <Comparator />
          <MutationCode />
          <g transform={`translate(${turn} 0)`}>
            {f >= AT.sorts && f < AT.fix + 10 ? <Dictionary /> : null}
            {f < AT.fix + 10 ? <FirstLetter /> : null}
            {inPage ? VALUES.map((v) => <Column key={v} v={v} />) : null}
          </g>
          <g transform={`translate(540 ${GROUND}) scale(${shelf}) translate(-540 ${-GROUND})`}>
            {inPage ? null : VALUES.map((v) => <Column key={v} v={v} />)}
            <Mutation />
            <SortedCopy />
          </g>
          <Skyline
            order={FACTS.defaultSort}
            times={[AT.out1, AT.out10, AT.out3]}
            until={AT.why + 20}
            color={INK.text}
          />
          <Skyline
            order={FACTS.numericSort}
            times={[AT.ok1, AT.ok3, AT.ok10]}
            until={AT.careful - 2}
            color={INK.text}
          />
          <Brand />
        </g>
      </svg>
      <Captions words={words} paper={paper} />
      <Html5Audio src={staticFile('voice/jsb07.mp3')} />
      {SOUND.map(([name, at, volume]) => (
        <Sequence key={`${name}-${at}`} from={at} durationInFrames={30} layout="none">
          <Html5Audio src={staticFile(`sfx/${name}.wav`)} volume={volume} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
