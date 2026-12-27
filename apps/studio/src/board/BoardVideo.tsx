import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { Backdrop } from '../lib/Backdrop.tsx';
import { Block, T } from '../lib/Block.tsx';
import { Captions } from '../lib/Captions.tsx';
import { ease, enter, mix, mixColor } from '../lib/motion.ts';
import { FONT, INK } from '../lib/theme.ts';
import type { Word } from '../lib/words.ts';
import { highlight } from './highlight.ts';
import { ICON_PATH } from './icons.ts';
import {
  boxOf,
  cameraAt,
  contentOf,
  FPS,
  frameOf,
  PAINT,
  type Pose,
  poseOf,
  SIZE,
  TYPE_SPEED,
} from './timing.ts';
import type { Actor, Board, VideoInput } from './types.ts';

const shade = (c: string, k: number) => mixColor(c, k < 0 ? '#000000' : '#ffffff', Math.abs(k));
/** Dark ink on bright fills, light ink on dark ones. */
const inkOn = (c: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(c.slice(i, i + 2), 16)) as [
    number,
    number,
    number,
  ];
  return r * 0.3 + g * 0.59 + b * 0.11 > 125 ? '#0d1a05' : INK.text;
};

function Lines(p: {
  text: string;
  size: number;
  fill: string;
  font: string;
  weight?: number;
  y?: number;
}) {
  const lines = p.text.split('\n');
  const step = p.size * 1.2;
  return (
    <>
      {lines.map((line, i) => (
        <T
          // biome-ignore lint/suspicious/noArrayIndexKey: lines of one text
          key={i}
          x={0}
          y={(p.y ?? 0) + (i - (lines.length - 1) / 2) * step + p.size * 0.35}
          size={p.size}
          fill={p.fill}
          font={p.font}
          weight={p.weight ?? 800}
        >
          {line}
        </T>
      ))}
    </>
  );
}

function CodeLines(p: {
  text: string;
  size: number;
  width: number;
  shown: number;
  line: number;
  plain: boolean;
  cursor: boolean;
}) {
  const lines = p.text.split('\n');
  const step = p.size * 1.35;
  const top = (-lines.length * step) / 2;
  let used = 0;
  return (
    <>
      {p.line >= 0.5 ? (
        <rect
          x={-p.width / 2}
          y={top + (p.line - 1) * step + step * 0.04}
          width={p.width}
          height={step * 0.92}
          rx={14}
          fill={INK.lime}
          opacity={0.16}
        />
      ) : null}
      {lines.map((line, i) => {
        const visible = Math.max(0, p.shown - used);
        used += line.length + 1;
        const lit = p.line < 0.5 || Math.round(p.line) === i + 1;
        let left = visible;
        const parts = p.plain ? [{ text: line, color: INK.text }] : highlight(line);
        return (
          <T
            // biome-ignore lint/suspicious/noArrayIndexKey: lines of one text
            key={i}
            x={-p.width / 2 + 20}
            y={top + i * step + step * 0.5 + p.size * 0.35}
            size={p.size}
            fill={INK.text}
            anchor="start"
            opacity={lit ? 1 : 0.32}
          >
            {parts.map((part, n) => {
              const text = part.text.slice(0, Math.max(0, left));
              left -= part.text.length;
              return (
                // biome-ignore lint/suspicious/noArrayIndexKey: tokens of one line
                <tspan key={n} fill={part.color}>
                  {text}
                </tspan>
              );
            })}
            {p.cursor && visible > 0 && visible <= line.length ? (
              <tspan fill={INK.lime}>▌</tspan>
            ) : null}
          </T>
        );
      })}
    </>
  );
}

function Shape({
  a,
  pose,
  input,
  frame,
}: {
  a: Actor;
  pose: Pose;
  input: VideoInput;
  frame: number;
}) {
  const size = a.size ?? SIZE[a.type];
  const text = contentOf(a, pose, input.examples);
  const typed = a.enter === 'type';
  const from = a.from ? frameOf(a.from, input.words) : 0;
  const shown = typed ? Math.floor(((frame - from) / FPS) * TYPE_SPEED) : Number.POSITIVE_INFINITY;
  const font = FONT[a.font ?? (a.type === 'text' ? 'title' : 'mono')];
  // A text that switches gives a small beat, so the change is noticed.
  const beat = pose.textAt >= 0 ? 1 + 0.12 * Math.max(0, 1 - (frame - pose.textAt) / 8) : 1;

  switch (a.type) {
    case 'text':
      return (
        <g transform={`scale(${beat})`}>
          <Lines
            text={typed ? text.slice(0, shown) : text}
            size={size}
            fill={pose.color}
            font={font}
          />
        </g>
      );
    case 'code': {
      const box = boxOf(a, { ...pose, x: 0, y: 0, scale: 1 }, input.examples);
      return (
        <CodeLines
          text={text}
          size={size}
          width={box.r - box.l}
          shown={shown}
          line={pose.line}
          plain={false}
          cursor={typed && shown <= text.length}
        />
      );
    }
    case 'terminal': {
      const box = boxOf(a, { ...pose, x: 0, y: 0, scale: 1 }, input.examples);
      const [w, h] = [box.r - box.l, box.b - box.t];
      return (
        <>
          <rect
            x={-w / 2}
            y={-h / 2}
            width={w}
            height={h}
            rx={28}
            fill="#0d1411"
            stroke="#2b3a31"
            strokeWidth={4}
          />
          <rect x={-w / 2} y={-h / 2} width={w} height={72} rx={28} fill="#1a2520" />
          {[INK.red, INK.number, INK.lime].map((c, i) => (
            <circle key={c} cx={-w / 2 + 44 + i * 40} cy={-h / 2 + 36} r={12} fill={c} />
          ))}
          <g transform="translate(0 40)">
            <CodeLines
              text={text}
              size={size}
              width={w - 40}
              shown={
                a.enter === 'none'
                  ? Number.POSITIVE_INFINITY
                  : Math.floor(((frame - from - 8) / FPS) * TYPE_SPEED)
              }
              line={pose.line}
              plain
              cursor={false}
            />
          </g>
        </>
      );
    }
    case 'block': {
      const lines = text.split('\n');
      return (
        <>
          {pose.h > 0.5 ? (
            <Block
              x={0}
              base={0}
              w={pose.w || 190}
              h={pose.h}
              look={{
                front: pose.color,
                side: shade(pose.color, -0.4),
                top: shade(pose.color, 0.4),
              }}
            />
          ) : null}
          {lines[0] ? (
            <g transform={`translate(17 ${-pose.h - size * 0.75}) scale(${beat})`}>
              <Lines text={text} size={size} fill={INK.text} font={font} />
            </g>
          ) : null}
        </>
      );
    }
    case 'card':
    case 'browser': {
      const box = boxOf(a, { ...pose, x: 0, y: 0, scale: 1 }, input.examples);
      const [w, h] = [box.r - box.l, box.b - box.t];
      if (a.type === 'browser') {
        return (
          <>
            <rect
              x={-w / 2}
              y={-h / 2}
              width={w}
              height={h}
              rx={26}
              fill="#eef2ec"
              stroke="#2b3a31"
              strokeWidth={4}
            />
            <path
              d={`M${-w / 2},${-h / 2 + 96} v-70 q0,-26 26,-26 h${w - 52} q26,0 26,26 v70 z`}
              fill="#22302a"
            />
            <rect
              x={-w / 2 + 24}
              y={-h / 2 + 18}
              width={w - 48}
              height={60}
              rx={30}
              fill="#0d1411"
            />
            <T x={-w / 2 + 52} y={-h / 2 + 62} size={size} anchor="start" fill={INK.text}>
              {text}
            </T>
          </>
        );
      }
      return (
        <>
          <rect
            x={-w / 2 + 8}
            y={-h / 2 + 12}
            width={w}
            height={h}
            rx={24}
            fill="rgba(0,0,0,0.4)"
          />
          <rect
            x={-w / 2}
            y={-h / 2}
            width={w}
            height={h}
            rx={24}
            fill={pose.color}
            stroke={shade(pose.color, 0.35)}
            strokeWidth={4}
          />
          <g transform={`scale(${beat})`}>
            <Lines text={text} size={size} fill={inkOn(pose.color)} font={font} />
          </g>
        </>
      );
    }
    case 'circle': {
      const r = (pose.w || 160) / 2;
      return (
        <>
          <circle r={r * 1.35} fill={pose.color} opacity={0.16} />
          <circle r={r} fill={pose.color} stroke={shade(pose.color, 0.35)} strokeWidth={4} />
          <Lines text={text} size={size} fill={inkOn(pose.color)} font={font} />
        </>
      );
    }
    case 'ring': {
      const w = pose.w || 260;
      const h = pose.h || 180;
      return (
        <rect
          x={-w / 2}
          y={-h / 2}
          width={w}
          height={h}
          rx={Math.min(36, h / 2)}
          fill={pose.color}
          fillOpacity={0.07}
          stroke={pose.color}
          strokeWidth={9}
        />
      );
    }
    case 'arrow': {
      const p = a.enter === 'none' ? 1 : ease.out(pose.entered);
      const [dx, dy] = [(pose.x2 - pose.x) * p, (pose.y2 - pose.y) * p];
      const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
      const long = Math.hypot(dx, dy);
      return (
        <g transform={`rotate(${angle})`}>
          <line
            x2={Math.max(0, long - 30)}
            stroke={pose.color}
            strokeWidth={13}
            strokeLinecap="round"
          />
          {long > 30 ? (
            <polygon points={`${long},0 ${long - 46},-28 ${long - 46},28`} fill={pose.color} />
          ) : null}
        </g>
      );
    }
    case 'icon': {
      const k = (pose.w || 160) / 100;
      return (
        <g transform={`scale(${k}) translate(-50 -50)`}>
          <path
            d={ICON_PATH[a.icon ?? 'check']}
            fill="none"
            stroke={pose.color}
            strokeWidth={9}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      );
    }
  }
}

function ActorView({ a, input }: { a: Actor; input: VideoInput }) {
  const frame = useCurrentFrame();
  const pose = poseOf(a, frame, input.words);
  if (!pose.visible) return null;
  const how = a.enter ?? 'pop';
  const p = pose.entered;
  const soft = ease.out(p);
  let [dx, dy, scale] = [0, 0, 1];
  // An arrow draws itself; typed text appears letter by letter: neither needs a jump.
  if (a.type !== 'arrow') {
    if (how === 'pop') scale = mix(0.6, 1, ease.over(p));
    if (how === 'rise') dy = (1 - soft) * 160;
    if (how === 'fall') dy = (ease.drop(p) - 1) * 420;
    if (how === 'left') dx = (soft - 1) * 420;
    if (how === 'right') dx = (1 - soft) * 420;
  }
  const shows = how === 'none' || how === 'type' ? 1 : Math.min(1, p * 2.5);
  return (
    <g
      opacity={pose.opacity * shows * (1 - pose.left)}
      transform={`translate(${pose.x + dx} ${pose.y + dy}) rotate(${pose.rotate}) scale(${pose.scale * scale * (1 - pose.left * 0.15)})`}
    >
      <Shape a={a} pose={pose} input={input} frame={frame} />
    </g>
  );
}

/** 0 on the dark backdrop, 1 on the light page. */
function paperAt(board: Board, frame: number, words: readonly Word[]): number {
  let v = 0;
  for (const s of board.shots) {
    const at = s.at === 0 ? 0 : frameOf(s, words);
    if (frame >= at) v = mix(v, s.paper ? 1 : 0, at === 0 ? 1 : enter(frame, at, 8, ease.inOut));
  }
  return mix(v, 0, enter(frame, frameOf({ at: board.brandAt }, words), 8));
}

/** The channel's closing: the same in every video, so it is not the agent's work. */
function Brand({ at }: { at: number }) {
  const f = useCurrentFrame();
  if (f < at) return null;
  const sign = enter(f, at + 14, 12);
  return (
    <g>
      {['N', 'a', 'N'].map((letter, i) => {
        const p = enter(f, at + 3 + i * 4, 14, ease.drop);
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: three fixed letters
          <g key={i} transform={`translate(${250 + i * 290} ${mix(-400, 980, p)})`}>
            <Block
              x={0}
              base={0}
              w={250}
              h={270}
              look={{ front: INK.lime, side: INK.limeSide, top: INK.limeTop }}
            />
            <T x={0} y={-75} size={190} font={FONT.title} weight={800} fill="#0d1a05">
              {letter}
            </T>
          </g>
        );
      })}
      <g opacity={sign} transform={`translate(0 ${(1 - sign) * 40})`}>
        <T x={540} y={1130} size={130} font={FONT.title} weight={800} fill={INK.text}>
          Sentido
        </T>
        <T x={540} y={1225} size={54} fill={INK.lime}>
          @nansentido
        </T>
      </g>
    </g>
  );
}

function Picture({ input }: { input: VideoInput }) {
  const f = useCurrentFrame();
  const { board, words } = input;
  const brand = frameOf({ at: board.brandAt }, words);
  const cam = cameraAt(board, f, words);
  const out = enter(f, brand, 8);
  // A slow breath keeps a held picture alive without distracting.
  const zoom = mix(cam.zoom * (1 + 0.006 * Math.sin(f / 38)), 1, out);
  const x = mix(cam.x, 540, out);
  const y = mix(cam.y, 960, out);
  const paper = paperAt(board, f, words);
  return (
    <>
      <Backdrop x={(540 - x) * zoom} y={(960 - y) * zoom} zoom={zoom} />
      <AbsoluteFill style={{ backgroundColor: PAINT.paper, opacity: paper }} />
      <svg
        width={1080}
        height={1920}
        viewBox="0 0 1080 1920"
        role="img"
        aria-label="Animação"
        style={{ position: 'absolute', inset: 0 }}
      >
        <g transform={`translate(540 960) scale(${zoom}) translate(${-x} ${-y})`}>
          {out < 1 ? (
            <g opacity={1 - out} transform={`translate(0 ${out * 120})`}>
              {board.actors.map((a) => (
                <ActorView key={a.id} a={a} input={input} />
              ))}
            </g>
          ) : null}
          <Brand at={brand} />
        </g>
      </svg>
    </>
  );
}

export const BoardVideo: React.FC<VideoInput> = (input) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill>
      <Picture input={input} />
      <Captions words={input.words} paper={paperAt(input.board, f, input.words)} />
    </AbsoluteFill>
  );
};

/** The cover: rendered at the board's strongest frame (`thumbFrame`), with a few big words. */
export const BoardThumb: React.FC<VideoInput> = (input) => {
  const { thumbnail } = input.board;
  const text = thumbnail.text.trim();
  const size = Math.min(170, 960 / (Math.max(6, text.length) * 0.62));
  return (
    <AbsoluteFill>
      <Picture input={input} />
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 1410,
          height: 270,
          backgroundColor: INK.lime,
          color: '#0d1a05',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontFamily: FONT.title,
          fontWeight: 800,
          fontSize: size,
          whiteSpace: 'nowrap',
          transform: 'rotate(-2deg) scale(1.04)',
        }}
      >
        {text}
      </div>
    </AbsoluteFill>
  );
};
