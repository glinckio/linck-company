import { Euler, type Object3D, Quaternion } from 'three';

/**
 * Procedural "typing" layered on top of the seated idle clip (the free animation set has
 * no typing clip). Applied after the mixer each frame as local-rotation offsets: brings
 * the forearms onto the desk and adds small out-of-phase hand taps. Pure render code.
 *
 * Offsets were fitted numerically against our desk (top at 0.745 m, near edge ~0.08 m in
 * front of the feet): hands land ~0.8 m high and ~0.2 m forward. Values are for the left
 * side; the right side mirrors Y/Z.
 */
export const TYPING_POSE = {
  upperarm: new Euler(1.3, 0.5, -0.07),
  lowerarm: new Euler(-1.2, 0, 0),
  hand: new Euler(0.15, 0, 0),
  tapAmplitude: 0.1,
};

const identity = new Quaternion();
const q = new Quaternion();
const full = new Quaternion();
const e = new Euler();

function offset(bone: Object3D | undefined, base: Euler, sign: number, weight: number, extraX = 0) {
  if (!bone) return;
  e.set(base.x + extraX, base.y * sign, base.z * sign);
  full.setFromEuler(e);
  // Separate target: slerpQuaternions(a, b) copies `a` into `this` first (no aliasing).
  q.slerpQuaternions(identity, full, Math.min(1, weight));
  bone.quaternion.multiply(q);
}

/** `weight` 0..1 blends the pose in/out so state changes do not pop. */
export function applyTyping(
  bones: ReadonlyMap<string, Object3D>,
  time: number,
  focused: boolean,
  weight = 1,
) {
  if (weight <= 0) return;
  const speed = focused ? 14 : 10;
  const amp = TYPING_POSE.tapAmplitude;
  for (const side of ['l', 'r'] as const) {
    const sign = side === 'l' ? 1 : -1;
    const tap = Math.max(0, Math.sin(time * speed + (side === 'l' ? 0 : 1.9))) * amp;
    offset(bones.get(`upperarm_${side}`), TYPING_POSE.upperarm, sign, weight);
    offset(bones.get(`lowerarm_${side}`), TYPING_POSE.lowerarm, sign, weight);
    offset(bones.get(`hand_${side}`), TYPING_POSE.hand, sign, weight, tap);
  }
}
