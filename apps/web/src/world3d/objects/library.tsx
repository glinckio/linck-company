import type { ObjectKind } from '@empresa/core';
import type { ReactElement } from 'react';
import { SCENE_STYLE } from '../../theme/palette.ts';
import { PALETTE as P } from '../materials.ts';
import { Part } from './Part.tsx';

/*
 * Procedural low-poly furniture. Local space: origin on the floor, front faces +Z, meters.
 * Own code → no asset licensing involved (Phase 1a). GLB models may replace these in 1b.
 */

function Desk() {
  return (
    <>
      <Part color={P.wood} size={[1.5, 0.05, 0.78]} position={[0, 0.72, 0]} />
      <Part color={P.paper} size={[0.05, 0.7, 0.7]} position={[-0.7, 0.35, 0]} />
      <Part color={P.paper} size={[0.05, 0.7, 0.7]} position={[0.7, 0.35, 0]} />
      <Part color={P.paper} size={[1.36, 0.34, 0.03]} position={[0, 0.5, -0.34]} />
      {/* mug + notebook */}
      <Part
        geo="cylinder"
        color={P.violet}
        size={[0.08, 0.1, 0.08]}
        position={[0.55, 0.795, 0.15]}
      />
      <Part
        color={P.cyan}
        size={[0.22, 0.015, 0.3]}
        position={[-0.5, 0.752, 0.12]}
        rotation={[0, 0.3, 0]}
      />
    </>
  );
}

function Monitor() {
  return (
    <group position={[0, 0.745, 0]}>
      <Part color={P.ink} size={[0.22, 0.02, 0.16]} position={[0, 0.01, -0.05]} />
      <Part color={P.ink} size={[0.04, 0.2, 0.04]} position={[0, 0.11, -0.06]} />
      <Part color={P.ink} size={[0.64, 0.38, 0.03]} position={[0, 0.32, -0.04]} />
      <Part
        color={P.screen}
        emissive={P.screenGlow}
        emissiveIntensity={0.45}
        size={[0.58, 0.32, 0.006]}
        position={[0, 0.32, -0.022]}
        castShadow={false}
      />
      <Part
        color={P.charcoal}
        size={[0.42, 0.02, 0.14]}
        position={[0, 0.01, 0.3]}
        castShadow={false}
      />
    </group>
  );
}

function Chair() {
  return (
    <>
      <Part geo="cylinder" color={P.ink} size={[0.5, 0.04, 0.5]} position={[0, 0.03, 0]} />
      <Part geo="cylinder" color={P.metal} size={[0.05, 0.36, 0.05]} position={[0, 0.25, 0]} />
      <Part color={P.charcoal} size={[0.48, 0.08, 0.46]} position={[0, 0.46, 0]} />
      <Part
        color={P.charcoal}
        size={[0.46, 0.52, 0.07]}
        position={[0, 0.76, -0.22]}
        rotation={[-0.08, 0, 0]}
      />
    </>
  );
}

function MeetingTable() {
  return (
    <>
      <Part color={P.wood} size={[4, 0.07, 1.6]} position={[0, 0.74, 0]} />
      <Part color={P.woodDark} size={[0.3, 0.7, 1]} position={[-1.3, 0.35, 0]} />
      <Part color={P.woodDark} size={[0.3, 0.7, 1]} position={[1.3, 0.35, 0]} />
      <Part color={P.paper} size={[0.3, 0.01, 0.22]} position={[-0.8, 0.78, 0.2]} />
      <Part color={P.paper} size={[0.3, 0.01, 0.22]} position={[0.6, 0.78, -0.3]} />
    </>
  );
}

function SmallTable() {
  return (
    <>
      <Part geo="cylinder" color={P.wood} size={[1, 0.05, 1]} position={[0, 0.74, 0]} />
      <Part geo="cylinder" color={P.ink} size={[0.08, 0.7, 0.08]} position={[0, 0.36, 0]} />
      <Part geo="cylinder" color={P.ink} size={[0.55, 0.03, 0.55]} position={[0, 0.015, 0]} />
    </>
  );
}

function Sofa() {
  return (
    <>
      <Part color={P.fabric} size={[2, 0.38, 0.9]} position={[0, 0.21, 0]} />
      <Part color={P.fabric} size={[0.94, 0.13, 0.72]} position={[-0.48, 0.46, 0.06]} />
      <Part color={P.fabric} size={[0.94, 0.13, 0.72]} position={[0.48, 0.46, 0.06]} />
      <Part color={P.fabric} size={[2, 0.52, 0.22]} position={[0, 0.6, -0.34]} />
      <Part color={P.fabric} size={[0.16, 0.56, 0.9]} position={[-0.92, 0.3, 0]} />
      <Part color={P.fabric} size={[0.16, 0.56, 0.9]} position={[0.92, 0.3, 0]} />
      <Part
        color={P.cyan}
        size={[0.36, 0.3, 0.12]}
        position={[-0.6, 0.62, -0.16]}
        rotation={[-0.3, 0.2, 0]}
      />
    </>
  );
}

function Tv() {
  return (
    <>
      <Part color={P.woodDark} size={[1.7, 0.45, 0.4]} position={[0, 0.225, 0.05]} />
      <Part color={P.ink} size={[1.8, 1.0, 0.06]} position={[0, 1.45, -0.1]} />
      <Part
        color={P.screen}
        emissive={P.screenGlow}
        emissiveIntensity={0.35}
        size={[1.7, 0.9, 0.006]}
        position={[0, 1.45, -0.068]}
        castShadow={false}
      />
    </>
  );
}

function Whiteboard() {
  return (
    <>
      <Part color={P.metal} size={[0.05, 1.9, 0.05]} position={[-1.15, 0.95, 0]} />
      <Part color={P.metal} size={[0.05, 1.9, 0.05]} position={[1.15, 0.95, 0]} />
      <Part color={P.paper} size={[2.3, 1.2, 0.04]} position={[0, 1.35, 0]} />
      <Part
        color={P.violet}
        size={[0.8, 0.03, 0.005]}
        position={[-0.5, 1.6, 0.023]}
        castShadow={false}
      />
      <Part
        color={P.charcoal}
        size={[1.2, 0.03, 0.005]}
        position={[0.2, 1.4, 0.023]}
        castShadow={false}
      />
      <Part
        color={P.charcoal}
        size={[0.6, 0.03, 0.005]}
        position={[-0.3, 1.2, 0.023]}
        castShadow={false}
      />
      <Part color={P.metal} size={[2.1, 0.03, 0.08]} position={[0, 0.74, 0.04]} />
    </>
  );
}

/** Whatever the theme puts where the layout has a plant (SCENE_STYLE.decor). */
function Plant() {
  switch (SCENE_STYLE.decor) {
    case 'pumpkin':
      return <Pumpkin />;
    case 'holo':
      return <Hologram />;
    default:
      return <PottedPlant />;
  }
}

function PottedPlant() {
  return (
    <>
      <Part geo="pot" color={P.pot} size={[0.44, 0.42, 0.44]} position={[0, 0.21, 0]} />
      <Part geo="foliage" color={P.plant} size={[0.8, 0.95, 0.8]} position={[0, 0.85, 0]} />
      <Part
        geo="foliage"
        color={P.plantLight}
        size={[0.5, 0.6, 0.5]}
        position={[0.15, 1.25, 0.08]}
      />
    </>
  );
}

/** Jack-o'-lantern: three lobes, a stem and a glowing face (front = +Z). */
function Pumpkin() {
  return (
    <>
      <Part geo="sphere" color={P.plant} size={[0.75, 0.55, 0.7]} position={[0, 0.28, 0]} />
      <Part geo="sphere" color={P.plantLight} size={[0.4, 0.5, 0.6]} position={[-0.25, 0.27, 0]} />
      <Part geo="sphere" color={P.plantLight} size={[0.4, 0.5, 0.6]} position={[0.25, 0.27, 0]} />
      <Part geo="cylinder" color="#3f6212" size={[0.07, 0.18, 0.07]} position={[0, 0.62, 0]} />
      {[-0.13, 0.13].map((x) => (
        <Part
          key={x}
          geo="cone"
          color="#fde047"
          emissive="#facc15"
          emissiveIntensity={1.6}
          size={[0.1, 0.1, 0.04]}
          position={[x, 0.36, 0.34]}
          castShadow={false}
        />
      ))}
      <Part
        color="#fde047"
        emissive="#facc15"
        emissiveIntensity={1.6}
        size={[0.26, 0.05, 0.04]}
        position={[0, 0.2, 0.34]}
        castShadow={false}
      />
    </>
  );
}

/** Floating holographic crystal over a chrome base. */
function Hologram() {
  return (
    <>
      <Part geo="cylinder" color={P.metal} size={[0.4, 0.12, 0.4]} position={[0, 0.06, 0]} />
      <Part
        geo="cylinder"
        color={P.plant}
        emissive={P.plant}
        emissiveIntensity={1.2}
        size={[0.3, 0.02, 0.3]}
        position={[0, 0.13, 0]}
        castShadow={false}
      />
      <Part
        geo="octa"
        color={P.plantLight}
        emissive={P.plant}
        emissiveIntensity={1.1}
        size={[0.35, 0.6, 0.35]}
        position={[0, 0.9, 0]}
        castShadow={false}
      />
    </>
  );
}

function CoffeeMachine() {
  return (
    <>
      <Part color={P.woodDark} size={[1.4, 0.9, 0.6]} position={[0, 0.45, 0]} />
      <Part color={P.paper} size={[1.44, 0.04, 0.64]} position={[0, 0.92, 0]} />
      <Part color={P.ink} size={[0.42, 0.55, 0.38]} position={[-0.3, 1.215, -0.05]} />
      <Part
        color={P.violet}
        size={[0.3, 0.08, 0.02]}
        position={[-0.3, 1.38, 0.145]}
        castShadow={false}
      />
      <Part geo="cylinder" color={P.paper} size={[0.09, 0.1, 0.09]} position={[0.2, 0.99, 0.1]} />
      <Part geo="cylinder" color={P.paper} size={[0.09, 0.1, 0.09]} position={[0.38, 0.99, 0.05]} />
    </>
  );
}

function ReceptionCounter() {
  return (
    <>
      <Part color={P.violet} size={[2.4, 1.05, 0.12]} position={[0, 0.525, -0.34]} />
      <Part color={P.wood} size={[2.5, 0.05, 0.3]} position={[0, 1.07, -0.3]} />
      <Part color={P.paper} size={[2.3, 0.05, 0.7]} position={[0, 0.72, 0.02]} />
      <Part color={P.paper} size={[0.05, 0.7, 0.6]} position={[-1.1, 0.35, 0.05]} />
      <Part color={P.paper} size={[0.05, 0.7, 0.6]} position={[1.1, 0.35, 0.05]} />
    </>
  );
}

const BOOK_COLORS = [P.violet, P.cyan, P.charcoal, P.fabric, P.paper, P.woodDark];

const SHELVES = [0.05, 0.55, 1.05, 1.55, 1.98];
const BOOKS = SHELVES.slice(0, 4).flatMap((y, row) =>
  [0, 1, 2, 3, 4].map((i) => ({
    id: `book-${row}-${i}`,
    color: BOOK_COLORS[(row * 5 + i * 2) % BOOK_COLORS.length] ?? P.paper,
    size: [0.18 + (i % 2) * 0.06, 0.32 + ((row + i) % 3) * 0.04, 0.26] as [number, number, number],
    position: [-0.65 + i * 0.32, y + 0.2, 0] as [number, number, number],
  })),
);

function Bookshelf() {
  const shelves = SHELVES;
  return (
    <>
      <Part color={P.woodDark} size={[0.05, 2, 0.4]} position={[-0.875, 1, 0]} />
      <Part color={P.woodDark} size={[0.05, 2, 0.4]} position={[0.875, 1, 0]} />
      <Part color={P.woodDark} size={[1.8, 2, 0.03]} position={[0, 1, -0.185]} />
      {shelves.map((y) => (
        <Part key={y} color={P.woodDark} size={[1.75, 0.04, 0.38]} position={[0, y, 0]} />
      ))}
      {BOOKS.map((b) => (
        <Part key={b.id} color={b.color} size={b.size} position={b.position} castShadow={false} />
      ))}
    </>
  );
}

function Door() {
  return (
    <>
      <Part
        color={P.woodDark}
        size={[1.2, 0.012, 0.6]}
        position={[0, 0.006, 0]}
        castShadow={false}
      />
      <Part color={P.wallCap} size={[0.1, 1.35, 0.2]} position={[-0.68, 0.675, 0]} />
      <Part color={P.wallCap} size={[0.1, 1.35, 0.2]} position={[0.68, 0.675, 0]} />
    </>
  );
}

/** Elevator against a wall (front faces local +Z): frame, steel doors and a neon floor light. */
function Elevator() {
  return (
    <>
      <Part color={P.wallCap} size={[1.7, 2.3, 0.3]} position={[0, 1.15, -0.2]} />
      <Part color={P.metal} size={[0.68, 2, 0.04]} position={[-0.35, 1, -0.03]} />
      <Part color={P.metal} size={[0.68, 2, 0.04]} position={[0.35, 1, -0.03]} />
      <Part
        color={P.accent}
        emissive={P.accent}
        emissiveIntensity={1.4}
        size={[1.4, 0.05, 0.03]}
        position={[0, 2.12, -0.02]}
        castShadow={false}
      />
      <Part
        color={P.accent}
        emissive={P.accent}
        emissiveIntensity={0.35}
        size={[1.4, 0.012, 0.7]}
        position={[0, 0.006, 0.35]}
        castShadow={false}
      />
    </>
  );
}

/** Film camera on a tripod (lens towards +Z). */
function FilmCamera() {
  return (
    <>
      {[0, 1, 2].map((i) => {
        const a = (i * Math.PI * 2) / 3;
        return (
          <Part
            key={i}
            geo="cylinder"
            color={P.ink}
            size={[0.05, 1.2, 0.05]}
            position={[Math.sin(a) * 0.2, 0.58, Math.cos(a) * 0.2]}
            rotation={[-Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3]}
          />
        );
      })}
      <Part color={P.charcoal} size={[0.3, 0.32, 0.55]} position={[0, 1.36, -0.02]} />
      <Part color={P.ink} size={[0.12, 0.12, 0.34]} position={[0, 1.6, -0.04]} />
      <Part
        geo="cylinder"
        color={P.ink}
        size={[0.22, 0.24, 0.22]}
        position={[0, 1.36, 0.36]}
        rotation={[Math.PI / 2, 0, 0]}
      />
      <Part
        geo="cylinder"
        color={P.screen}
        emissive={P.screenGlow}
        emissiveIntensity={0.6}
        size={[0.16, 0.02, 0.16]}
        position={[0, 1.36, 0.485]}
        rotation={[Math.PI / 2, 0, 0]}
        castShadow={false}
      />
      {/* recording light */}
      <Part
        geo="sphere"
        color="#f43f5e"
        emissive="#f43f5e"
        emissiveIntensity={1.6}
        size={[0.06, 0.06, 0.06]}
        position={[0.1, 1.55, 0.24]}
        castShadow={false}
      />
    </>
  );
}

/** Softbox on a stand (light towards +Z). */
function StudioLight() {
  return (
    <>
      <Part geo="cylinder" color={P.ink} size={[0.55, 0.04, 0.55]} position={[0, 0.02, 0]} />
      <Part geo="cylinder" color={P.metal} size={[0.05, 1.8, 0.05]} position={[0, 0.92, 0]} />
      <group position={[0, 1.9, 0]} rotation={[0.25, 0, 0]}>
        <Part color={P.ink} size={[0.8, 0.8, 0.2]} />
        <Part
          color="#fff7e0"
          emissive="#ffe9b0"
          emissiveIntensity={1.1}
          size={[0.72, 0.72, 0.02]}
          position={[0, 0, 0.11]}
          castShadow={false}
        />
      </group>
    </>
  );
}

/** Recording set: a dark wall with the channel's code block and a stool (front = +Z). */
function StudioBackdrop() {
  // The channel's lime over near-black (apps/studio theme); not a scene palette color.
  const lime = '#9cf51c';
  return (
    <>
      <Part color="#0d1117" size={[3.6, 2.3, 0.1]} position={[0, 1.15, 0]} />
      <Part color="#161b22" size={[3.6, 0.03, 1.8]} position={[0, 0.015, 0.9]} />
      {[
        [-0.7, 1.75, 1.1],
        [-0.45, 1.45, 1.4],
        [-0.55, 1.15, 0.8],
      ].map(([x = 0, y = 0, w = 1], i) => (
        <Part
          key={y}
          color={i === 1 ? lime : '#8b949e'}
          emissive={i === 1 ? lime : '#8b949e'}
          emissiveIntensity={i === 1 ? 0.9 : 0.3}
          size={[w, 0.1, 0.02]}
          position={[x, y, 0.06]}
          castShadow={false}
        />
      ))}
      <Part
        color={lime}
        emissive={lime}
        emissiveIntensity={1.2}
        size={[3.6, 0.04, 0.04]}
        position={[0, 2.32, 0.04]}
        castShadow={false}
      />
      <Part geo="cylinder" color={P.wood} size={[0.42, 0.05, 0.42]} position={[0.7, 0.7, 1]} />
      <Part geo="cylinder" color={P.ink} size={[0.07, 0.68, 0.07]} position={[0.7, 0.35, 1]} />
      <Part geo="cylinder" color={P.ink} size={[0.4, 0.03, 0.4]} position={[0.7, 0.045, 1]} />
    </>
  );
}

export const FURNITURE: Record<ObjectKind, () => ReactElement> = {
  DESK: Desk,
  CHAIR: Chair,
  MONITOR: Monitor,
  MEETING_TABLE: MeetingTable,
  SMALL_TABLE: SmallTable,
  SOFA: Sofa,
  TV: Tv,
  WHITEBOARD: Whiteboard,
  PLANT: Plant,
  COFFEE_MACHINE: CoffeeMachine,
  RECEPTION_COUNTER: ReceptionCounter,
  DOOR: Door,
  BOOKSHELF: Bookshelf,
  ELEVATOR: Elevator,
  FILM_CAMERA: FilmCamera,
  STUDIO_LIGHT: StudioLight,
  STUDIO_BACKDROP: StudioBackdrop,
};
