import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { INK } from './theme.ts';

/** Channel backdrop: the grid moves with the camera (parallax) and the light drifts slowly. */
export const Backdrop: React.FC<{ x?: number; y?: number; zoom?: number }> = ({
  x = 0,
  y = 0,
  zoom = 1,
}) => {
  const f = useCurrentFrame();
  const lx = 50 + 18 * Math.sin(f / 95);
  const ly = 22 + 8 * Math.cos(f / 120);
  const cell = 108 * (1 + (zoom - 1) * 0.5);
  return (
    <AbsoluteFill style={{ backgroundColor: INK.bg }}>
      <AbsoluteFill
        style={{
          backgroundImage:
            'linear-gradient(rgba(160,255,80,0.05) 2px, transparent 2px), linear-gradient(90deg, rgba(160,255,80,0.05) 2px, transparent 2px)',
          backgroundSize: `${cell}px ${cell}px`,
          backgroundPosition: `${x * 0.4}px ${y * 0.4}px`,
        }}
      />
      <AbsoluteFill
        style={{
          background: `radial-gradient(ellipse 75% 45% at ${lx}% ${ly}%, rgba(156,245,28,0.15), transparent 70%)`,
        }}
      />
      <AbsoluteFill
        style={{
          background:
            'radial-gradient(ellipse 100% 70% at 50% 50%, transparent 45%, rgba(0,0,0,0.6))',
        }}
      />
    </AbsoluteFill>
  );
};
