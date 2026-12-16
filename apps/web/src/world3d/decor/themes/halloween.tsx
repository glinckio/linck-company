import { DESK_TOP, keyOf } from '../anchors.ts';
import {
  At,
  Baked,
  Bob,
  every,
  Flap,
  Flicker,
  Garland,
  M,
  mat,
  Orbit,
  Particles,
  useAnchors,
} from '../kit.tsx';

const BLACK = mat('#120a18');
const WEB = mat('#e9e4f0', { opacity: 0.55 });
const STONE = mat('#6b6478');
const STONE_DARK = mat('#4a4456');
const GHOST = mat('#f4f0ff', { emissive: '#b9a8ff', intensity: 0.35, opacity: 0.78 });
const CANDLE = mat('#f3e6c8');
const FLAME = mat('#ffb347', { emissive: '#ff8a00', intensity: 2.2 });
const CAULDRON = mat('#1d1726');
const BREW = mat('#84cc16', { emissive: '#a3e635', intensity: 1.6 });
const EYE = mat('#fde047', { emissive: '#facc15', intensity: 2 });

/** Spooky night: webs, tombstones, ghosts, bats, candles, a cauldron and embers. */
export function HalloweenDecor() {
  const a = useAnchors();
  const big = a.rooms.filter((r) => r.roomKind !== 'CORRIDOR' && r.width * r.depth > 50);
  const cafe = a.floor.find((c) => c.roomKind === 'CAFE');
  const spots = a.floor.filter((s) => s !== cafe);
  return (
    <Baked>
      <Garland runs={a.wallRuns} colors={['#f97316', '#a855f7', '#f97316', '#a3e635']} />
      {every(a.walls, 2).map((s) => (
        <At key={`web${keyOf(s)}`} spot={s} y={0.75}>
          <SpiderWeb />
        </At>
      ))}
      {every(spots, 3).map((s, i) => (
        <At key={`tomb${keyOf(s)}`} spot={s}>
          <Graveyard seed={i} />
        </At>
      ))}
      {every(spots, 3, 1).map((s, i) => (
        <At key={`pump${keyOf(s)}`} spot={s}>
          <PumpkinPile seed={i} />
        </At>
      ))}
      {every(a.desks, 3).map((s, i) => (
        <At key={`candle${keyOf(s)}`} spot={s} y={DESK_TOP}>
          <Candle phase={i} />
        </At>
      ))}
      {cafe && (
        <At spot={cafe}>
          <Cauldron />
        </At>
      )}
      {big.map((r, i) => (
        <group key={`air${r.roomId}`} position={[r.x, 2.3, r.z]}>
          <Orbit radius={Math.min(r.width, r.depth) * 0.25} speed={0.35} phase={i}>
            <Bob amp={0.25} speed={1.3} phase={i}>
              <group scale={1.8}>
                <Ghost />
              </group>
            </Bob>
          </Orbit>
          <group position={[0, 0.8, 0]}>
            {[0.35, 0.2, 0.28].map((k, j) => (
              <Orbit
                key={k}
                radius={Math.min(r.width, r.depth) * k}
                speed={j % 2 ? 1.1 : -0.9}
                phase={i * 2 + j}
                wobble={0.4}
              >
                <group scale={2.2}>
                  <Bat />
                </group>
              </Orbit>
            ))}
          </group>
        </group>
      ))}
      <Particles
        count={70}
        width={30}
        depth={20}
        height={2.5}
        colors={['#f97316', '#a855f7', '#a3e635']}
        size={0.06}
        g="octa"
        speed={0.25}
        rise
        glow={1}
      />
    </Baked>
  );
}

function SpiderWeb() {
  return (
    <group>
      {[0, 1, 2, 3].map((k) => (
        <M key={k} m={WEB} s={[0.9, 0.015, 0.015]} r={[0, 0, (k * Math.PI) / 4]} />
      ))}
      {[0.22, 0.42].map((r) => (
        <M key={r} g="ring" m={WEB} s={[r * 2, r * 2, 1]} />
      ))}
      <M g="sphere" m={BLACK} s={[0.09, 0.09, 0.07]} p={[0.12, -0.1, 0.02]} />
    </group>
  );
}

function Tombstone({ tilt }: { tilt: number }) {
  return (
    <group rotation={[tilt, 0, tilt / 2]}>
      <M m={STONE} s={[0.55, 0.6, 0.14]} p={[0, 0.3, 0]} />
      <M g="cylinder" m={STONE} s={[0.55, 0.14, 0.55]} p={[0, 0.6, 0]} r={[Math.PI / 2, 0, 0]} />
      <M m={STONE_DARK} s={[0.06, 0.24, 0.02]} p={[0, 0.42, 0.08]} />
      <M m={STONE_DARK} s={[0.18, 0.05, 0.02]} p={[0, 0.47, 0.08]} />
      <M m={STONE_DARK} s={[0.75, 0.06, 0.35]} p={[0, 0.03, 0.08]} />
    </group>
  );
}

const CANDLES: ReadonlyArray<[x: number, h: number, z: number]> = [
  [0, 0.26, 0],
  [0.09, 0.16, 0.05],
];

function Candle({ phase }: { phase: number }) {
  return (
    <group>
      {CANDLES.map(([x, h, z], k) => (
        <group key={h} position={[x, 0, z]}>
          <M g="cylinder" m={CANDLE} s={[0.07, h, 0.07]} p={[0, h / 2, 0]} />
          <group position={[0, h + 0.06, 0]}>
            <Flicker phase={phase + k}>
              <M g="cone" m={FLAME} s={[0.07, 0.14, 0.07]} />
            </Flicker>
          </group>
        </group>
      ))}
    </group>
  );
}

/** Two or three tilted tombstones on a patch of dark ground. */
function Graveyard({ seed }: { seed: number }) {
  return (
    <group>
      <group position={[-0.45, 0, -0.1]}>
        <Tombstone tilt={-0.08} />
      </group>
      <group position={[0.45, 0, 0.15]} scale={0.8}>
        <Tombstone tilt={0.1} />
      </group>
      {seed % 2 === 0 && (
        <group position={[0, 0, -0.45]} scale={0.65}>
          <Tombstone tilt={0.04} />
        </group>
      )}
    </group>
  );
}

const PUMPKIN = mat('#f97316');
const PUMPKIN_DARK = mat('#c2410c');
const STEM = mat('#3f6212');

/** A small pile of jack-o'-lanterns with glowing faces. */
function PumpkinPile({ seed }: { seed: number }) {
  const items: Array<[number, number, number, number]> = [
    [0, 0, 0, 1],
    [0.55, 0.15, 0, 0.7],
    [-0.45, -0.2, 0, 0.6],
  ];
  return (
    <group rotation={[0, seed * 0.7, 0]}>
      {items.map(([x, z, , k]) => (
        <group key={x} position={[x, 0, z]} scale={k}>
          <M g="sphere" m={PUMPKIN} s={[0.75, 0.55, 0.7]} p={[0, 0.28, 0]} />
          <M g="sphere" m={PUMPKIN_DARK} s={[0.4, 0.5, 0.62]} p={[-0.24, 0.27, 0]} />
          <M g="sphere" m={PUMPKIN_DARK} s={[0.4, 0.5, 0.62]} p={[0.24, 0.27, 0]} />
          <M g="cylinder" m={STEM} s={[0.07, 0.18, 0.07]} p={[0, 0.62, 0]} />
          <M g="cone" m={EYE} s={[0.1, 0.1, 0.04]} p={[-0.13, 0.36, 0.34]} />
          <M g="cone" m={EYE} s={[0.1, 0.1, 0.04]} p={[0.13, 0.36, 0.34]} />
          <M m={EYE} s={[0.26, 0.05, 0.04]} p={[0, 0.2, 0.34]} />
        </group>
      ))}
    </group>
  );
}

function Cauldron() {
  return (
    <group>
      <M g="sphere" m={CAULDRON} s={[0.9, 0.7, 0.9]} p={[0, 0.38, 0]} shadow />
      <M g="torus" m={CAULDRON} s={[0.75, 0.75, 0.75]} p={[0, 0.66, 0]} r={[Math.PI / 2, 0, 0]} />
      <M g="cylinder" m={BREW} s={[0.62, 0.04, 0.62]} p={[0, 0.66, 0]} />
      {[0, 1, 2].map((k) => (
        <group key={k} position={[Math.cos(k * 2.1) * 0.16, 0.72, Math.sin(k * 2.1) * 0.16]}>
          <Bob amp={0.06} speed={3} phase={k * 1.7}>
            <M g="sphere" m={BREW} s={[0.08, 0.08, 0.08]} />
          </Bob>
        </group>
      ))}
    </group>
  );
}

function Ghost() {
  return (
    <group>
      <M g="sphere" m={GHOST} s={[0.55, 0.55, 0.55]} p={[0, 0.25, 0]} />
      <M g="cone" m={GHOST} s={[0.6, 0.7, 0.6]} p={[0, -0.15, 0]} r={[Math.PI, Math.PI / 4, 0]} />
      <M g="sphere" m={BLACK} s={[0.08, 0.12, 0.05]} p={[-0.1, 0.3, 0.24]} />
      <M g="sphere" m={BLACK} s={[0.08, 0.12, 0.05]} p={[0.1, 0.3, 0.24]} />
      <M g="sphere" m={BLACK} s={[0.1, 0.07, 0.05]} p={[0, 0.15, 0.25]} />
    </group>
  );
}

function Bat() {
  return (
    <group rotation={[0, Math.PI / 2, 0]}>
      <M g="sphere" m={BLACK} s={[0.14, 0.12, 0.22]} />
      <M g="sphere" m={EYE} s={[0.03, 0.03, 0.02]} p={[-0.03, 0.03, 0.1]} />
      <M g="sphere" m={EYE} s={[0.03, 0.03, 0.02]} p={[0.03, 0.03, 0.1]} />
      <Flap side={1}>
        <M g="cone" m={BLACK} s={[0.32, 0.02, 0.18]} p={[0.18, 0, 0]} r={[0, 0, Math.PI / 2]} />
      </Flap>
      <Flap side={-1}>
        <M g="cone" m={BLACK} s={[0.32, 0.02, 0.18]} p={[-0.18, 0, 0]} r={[0, 0, -Math.PI / 2]} />
      </Flap>
    </group>
  );
}
