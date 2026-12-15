import { createContext, useContext } from 'react';
import { GEO, type GeoKey, material } from '../materials.ts';

/** Highlight state of the enclosing selectable object (tints every part). */
export const HighlightContext = createContext<'none' | 'hover' | 'selected'>('none');

const HIGHLIGHT = {
  selected: { emissive: '#22d3ee', intensity: 0.75 },
  hover: { emissive: '#ffffff', intensity: 0.25 },
} as const;

interface PartProps {
  geo?: GeoKey;
  color: string;
  size: [number, number, number];
  position?: [number, number, number];
  rotation?: [number, number, number];
  emissive?: string;
  emissiveIntensity?: number;
  castShadow?: boolean;
}

/**
 * One primitive of a low-poly model: shared geometry + cached material.
 * Highlight is a material tint (not drei <Outlines>, which misbehaves with scaled unit geometry).
 */
export function Part({
  geo = 'box',
  color,
  size,
  position = [0, 0, 0],
  rotation,
  emissive,
  emissiveIntensity,
  castShadow = true,
}: PartProps) {
  const highlight = useContext(HighlightContext);
  const tint = highlight === 'none' ? null : HIGHLIGHT[highlight];
  const mat = tint
    ? material(color, tint.emissive, tint.intensity)
    : material(color, emissive, emissiveIntensity);
  return (
    <mesh
      geometry={GEO[geo]}
      material={mat}
      scale={size}
      position={position}
      {...(rotation ? { rotation } : {})}
      castShadow={castShadow}
      receiveShadow
    />
  );
}

/** Flat ring on the floor marking the selected/hovered entity. */
export function SelectionRing({ radius = 0.6 }: { radius?: number }) {
  const highlight = useContext(HighlightContext);
  if (highlight === 'none') return null;
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]}>
      <ringGeometry args={[radius, radius + (highlight === 'selected' ? 0.12 : 0.06), 40]} />
      <meshBasicMaterial
        color={highlight === 'selected' ? '#22d3ee' : '#ffffff'}
        transparent
        opacity={0.9}
      />
    </mesh>
  );
}
