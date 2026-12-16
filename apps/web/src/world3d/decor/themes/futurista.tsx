import { DESK_TOP, keyOf, TABLE_TOP } from '../anchors.ts';
import { At, Baked, Bob, every, Garland, M, mat, Orbit, Particles, useAnchors } from '../kit.tsx';

const HOLO = mat('#3b82f6', { emissive: '#2563eb', intensity: 1.4, opacity: 0.7 });
const HOLO_LINE = mat('#bae6fd', { emissive: '#60a5fa', intensity: 2 });
const CHROME = mat('#e2e8f0');
const BODY_ACCENT = mat('#2563eb', { emissive: '#1d4ed8', intensity: 0.6 });
const DARK = mat('#1e293b');
const VISOR = mat('#38bdf8', { emissive: '#0ea5e9', intensity: 2.2 });
const STRIP = mat('#60a5fa', { emissive: '#3b82f6', intensity: 2.4 });

/** Sci-fi lab: holo screens over desks, drones, robots, a hologram globe and light strips. */
export function FuturistaDecor() {
  const a = useAnchors();
  const big = a.rooms.filter((r) => r.roomKind !== 'CORRIDOR' && r.width * r.depth > 40);
  const meeting = a.tables.filter((t) => t.roomKind === 'MEETING');
  return (
    <Baked>
      <Garland
        runs={a.wallRuns}
        colors={['#38bdf8', '#e0f2fe']}
        spacing={0.45}
        size={0.06}
        exteriorOnly
      />
      {a.desks.map((s, i) => (
        <At key={`holo${keyOf(s)}`} spot={s} y={DESK_TOP}>
          <HoloScreen phase={i} />
        </At>
      ))}
      {meeting.map((s) => (
        <At key={`globe${s.roomId}`} spot={s} y={TABLE_TOP}>
          <HoloGlobe />
        </At>
      ))}
      {every(a.floor, 3).map((s, i) => (
        <At key={`bot${keyOf(s)}`} spot={s}>
          <Bob amp={0.05} speed={1.5} phase={i}>
            <Robot />
          </Bob>
        </At>
      ))}
      {a.corridor.map((s) => (
        <At key={`strip${keyOf(s)}`} spot={s} y={0.012}>
          <M m={STRIP} s={[3.2, 0.015, 0.14]} />
        </At>
      ))}
      {big.map((r, i) => (
        <group key={`drone${r.roomId}`} position={[r.x, 2.1, r.z]}>
          <Orbit radius={Math.min(r.width, r.depth) * 0.3} speed={0.6} phase={i} wobble={0.15}>
            <group scale={2.2}>
              <Drone />
            </group>
          </Orbit>
        </group>
      ))}
      <Particles
        count={60}
        width={30}
        depth={20}
        height={2.6}
        colors={['#38bdf8', '#a5f3fc', '#6366f1']}
        size={0.05}
        g="box"
        speed={0.3}
        rise
        glow={1}
      />
    </Baked>
  );
}

function HoloScreen({ phase }: { phase: number }) {
  return (
    <group position={[0.5, 0.95, -0.1]} rotation={[-0.25, 0, 0]}>
      <M g="plane" m={HOLO} s={[0.7, 0.42, 1]} />
      <M m={HOLO_LINE} s={[0.36, 0.012, 0.01]} p={[0, 0.07 + (phase % 3) * 0.01, 0.01]} />
      <M m={HOLO_LINE} s={[0.26, 0.012, 0.01]} p={[-0.05, 0, 0.01]} />
      <M m={HOLO_LINE} s={[0.3, 0.012, 0.01]} p={[-0.03, -0.07, 0.01]} />
    </group>
  );
}

function HoloGlobe() {
  return (
    <group>
      <M g="cylinder" m={DARK} s={[0.5, 0.05, 0.5]} p={[0, 0.03, 0]} />
      <M g="cylinder" m={STRIP} s={[0.42, 0.01, 0.42]} p={[0, 0.06, 0]} />
      <group position={[0, 0.75, 0]}>
        <Bob amp={0.05} speed={1} spin={0.6}>
          <M g="sphere" m={HOLO} s={[0.75, 0.75, 0.75]} />
          <M g="ring" m={HOLO_LINE} s={[1.1, 1.1, 1]} r={[Math.PI / 2, 0, 0]} />
          <M g="ring" m={HOLO_LINE} s={[0.85, 0.85, 1]} r={[0.4, 0, 0]} />
        </Bob>
      </group>
    </group>
  );
}

function Robot() {
  return (
    <group>
      <M g="cylinder" m={CHROME} s={[0.42, 0.7, 0.42]} p={[0, 0.45, 0]} shadow />
      <M g="sphere" m={CHROME} s={[0.42, 0.42, 0.42]} p={[0, 0.8, 0]} shadow />
      <M m={VISOR} s={[0.3, 0.07, 0.05]} p={[0, 0.84, 0.19]} />
      <M g="cylinder" m={DARK} s={[0.5, 0.08, 0.5]} p={[0, 0.06, 0]} />
      <M g="cylinder" m={BODY_ACCENT} s={[0.44, 0.08, 0.44]} p={[0, 0.5, 0]} />
      <M g="ring" m={STRIP} s={[1.1, 1.1, 1]} p={[0, 0.012, 0]} r={[-Math.PI / 2, 0, 0]} />
      <M g="cylinder" m={DARK} s={[0.02, 0.2, 0.02]} p={[0, 1.08, 0]} />
      <M g="sphere" m={VISOR} s={[0.06, 0.06, 0.06]} p={[0, 1.2, 0]} />
    </group>
  );
}

function Drone() {
  return (
    <group>
      <M g="cylinder" m={DARK} s={[0.35, 0.07, 0.35]} />
      <M g="sphere" m={VISOR} s={[0.1, 0.06, 0.1]} p={[0, -0.04, 0]} />
      {[0, 1, 2, 3].map((k) => {
        const ang = (k * Math.PI) / 2 + Math.PI / 4;
        return (
          <group key={k} position={[Math.cos(ang) * 0.26, 0.04, Math.sin(ang) * 0.26]}>
            <M m={CHROME} s={[0.04, 0.02, 0.04]} />
            <Bob amp={0} spin={30} phase={k}>
              <M m={HOLO_LINE} s={[0.22, 0.01, 0.03]} p={[0, 0.03, 0]} />
            </Bob>
          </group>
        );
      })}
    </group>
  );
}
