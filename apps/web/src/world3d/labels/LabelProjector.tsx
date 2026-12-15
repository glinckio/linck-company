import { useFrame, useThree } from '@react-three/fiber';
import { useRef } from 'react';
import { Vector3 } from 'three';
import { labelRegistry } from './label-registry.ts';

export function LabelProjector() {
  const size = useThree((s) => s.size);
  const v = useRef(new Vector3());
  useFrame(({ camera }) => {
    for (const { el, anchor } of labelRegistry.values()) {
      const p = anchor();
      if (!p) {
        el.style.visibility = 'hidden';
        continue;
      }
      v.current.copy(p).project(camera);
      const visible = v.current.z < 1 && Math.abs(v.current.x) < 1.2 && Math.abs(v.current.y) < 1.2;
      el.style.visibility = visible ? 'visible' : 'hidden';
      if (!visible) continue;
      const x = ((v.current.x + 1) / 2) * size.width;
      const y = ((1 - v.current.y) / 2) * size.height;
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`;
    }
  });
  return null;
}
