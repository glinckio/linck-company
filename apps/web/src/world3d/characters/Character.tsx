import { Part } from '../objects/Part.tsx';
import type { Appearance } from './appearance.ts';

/**
 * Procedural low-poly person. Origin on the floor (standing) or on the seat (sitting).
 * Faces +Z. Phase 2 swaps this for a rigged GLB with shared animations.
 */
export function Character({
  look,
  shirt,
  pose,
}: {
  look: Appearance;
  shirt: string;
  pose: 'stand' | 'sit';
}) {
  const sit = pose === 'sit';
  const hipY = sit ? 0.5 : 0.82;
  const torsoY = hipY + 0.3;
  const headY = torsoY + 0.47;
  return (
    <group scale={look.scale}>
      {sit ? (
        <>
          {[-0.1, 0.1].map((x) => (
            <group key={x}>
              <Part
                color={look.pants}
                size={[0.15, 0.14, 0.44]}
                position={[x, hipY + 0.04, 0.16]}
              />
              <Part color={look.pants} size={[0.14, 0.46, 0.15]} position={[x, 0.25, 0.36]} />
              <Part color="#2b2522" size={[0.15, 0.07, 0.24]} position={[x, 0.035, 0.42]} />
            </group>
          ))}
          {/* arms reaching forward (typing) */}
          {[-0.27, 0.27].map((x) => (
            <group key={x}>
              <Part color={shirt} size={[0.12, 0.3, 0.13]} position={[x, torsoY + 0.06, -0.02]} />
              <Part color={shirt} size={[0.11, 0.11, 0.34]} position={[x, torsoY - 0.08, 0.16]} />
              <Part
                color={look.skin}
                size={[0.1, 0.08, 0.1]}
                position={[x * 0.85, torsoY - 0.08, 0.36]}
              />
            </group>
          ))}
        </>
      ) : (
        <>
          {[-0.1, 0.1].map((x) => (
            <group key={x}>
              <Part color={look.pants} size={[0.15, 0.8, 0.17]} position={[x, 0.42, 0]} />
              <Part color="#2b2522" size={[0.15, 0.07, 0.26]} position={[x, 0.035, 0.04]} />
            </group>
          ))}
          {[-0.28, 0.28].map((x) => (
            <group key={x}>
              <Part color={shirt} size={[0.12, 0.52, 0.13]} position={[x, torsoY - 0.02, 0]} />
              <Part color={look.skin} size={[0.1, 0.1, 0.1]} position={[x, torsoY - 0.32, 0]} />
            </group>
          ))}
        </>
      )}
      <Part color={shirt} size={[0.44, 0.58, 0.27]} position={[0, torsoY, -0.03]} />
      <Part color={look.skin} size={[0.12, 0.08, 0.12]} position={[0, torsoY + 0.32, -0.03]} />
      <Part geo="sphere" color={look.skin} size={[0.33, 0.36, 0.33]} position={[0, headY, -0.02]} />
      <Hair look={look} headY={headY} />
    </group>
  );
}

function Hair({ look, headY }: { look: Appearance; headY: number }) {
  switch (look.hairStyle) {
    case 'short':
      return (
        <Part
          geo="sphere"
          color={look.hair}
          size={[0.35, 0.22, 0.35]}
          position={[0, headY + 0.09, -0.04]}
        />
      );
    case 'buzz':
      return (
        <Part
          geo="sphere"
          color={look.hair}
          size={[0.34, 0.16, 0.34]}
          position={[0, headY + 0.12, -0.02]}
        />
      );
    case 'long':
      return (
        <>
          <Part
            geo="sphere"
            color={look.hair}
            size={[0.36, 0.24, 0.36]}
            position={[0, headY + 0.08, -0.04]}
          />
          <Part color={look.hair} size={[0.34, 0.36, 0.12]} position={[0, headY - 0.1, -0.15]} />
        </>
      );
    case 'bun':
      return (
        <>
          <Part
            geo="sphere"
            color={look.hair}
            size={[0.35, 0.22, 0.35]}
            position={[0, headY + 0.09, -0.04]}
          />
          <Part
            geo="sphere"
            color={look.hair}
            size={[0.16, 0.16, 0.16]}
            position={[0, headY + 0.17, -0.18]}
          />
        </>
      );
  }
}
