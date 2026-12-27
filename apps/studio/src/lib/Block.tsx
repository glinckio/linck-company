import { FONT } from './theme.ts';

export interface BlockLook {
  front: string;
  side: string;
  top: string;
}

/**
 * A solid column standing on `base` (SVG). Height is the value: the viewer compares sizes
 * without reading numbers. With `depth` 0 it is a flat card.
 */
export const Block: React.FC<{
  x: number;
  base: number;
  w: number;
  h: number;
  depth?: number;
  look: BlockLook;
  opacity?: number;
  children?: React.ReactNode;
}> = ({ x, base, w, h, depth = 34, look, opacity = 1, children }) => {
  const l = x - w / 2;
  const r = x + w / 2;
  const t = base - h;
  const d = depth;
  return (
    <g opacity={opacity}>
      {d > 0.5 ? (
        <ellipse cx={x + d / 2} cy={base + 6} rx={w * 0.62} ry={14} fill="rgba(0,0,0,0.45)" />
      ) : null}
      {d > 0.5 ? (
        <>
          <polygon
            points={`${r},${t} ${r + d},${t - d * 0.6} ${r + d},${base - d * 0.6} ${r},${base}`}
            fill={look.side}
          />
          <polygon
            points={`${l},${t} ${l + d},${t - d * 0.6} ${r + d},${t - d * 0.6} ${r},${t}`}
            fill={look.top}
          />
        </>
      ) : null}
      <rect x={l} y={t} width={w} height={h} rx={d > 0.5 ? 0 : 18} fill={look.front} />
      {children}
    </g>
  );
};

export const T: React.FC<{
  x: number;
  y: number;
  size: number;
  fill: string;
  font?: string;
  weight?: number;
  anchor?: 'start' | 'middle' | 'end';
  opacity?: number;
  children: React.ReactNode;
}> = ({
  x,
  y,
  size,
  fill,
  font = FONT.mono,
  weight = 700,
  anchor = 'middle',
  opacity = 1,
  children,
}) => (
  <text
    x={x}
    y={y}
    fontSize={size}
    fill={fill}
    fontFamily={font}
    fontWeight={weight}
    textAnchor={anchor}
    opacity={opacity}
    xmlSpace="preserve"
    style={{ fontVariantLigatures: 'none' }}
  >
    {children}
  </text>
);
