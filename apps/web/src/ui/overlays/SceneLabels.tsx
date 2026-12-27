import { boundsCenter } from '@empresa/core';
import { type ReactNode, useCallback, useRef } from 'react';
import { Vector3 } from 'three';
import { useSimStore } from '../../bridge/sim-store.ts';
import { useUiStore } from '../../bridge/ui-store.ts';
import { useAgentDetail } from '../../runner/agent-activity.ts';
import { FLOOR_Y } from '../../world3d/constants.ts';
import { FLOOR_LAYOUTS, floorOfRoomId } from '../../world3d/floors.ts';
import { labelRegistry } from '../../world3d/labels/label-registry.ts';
import { entityPositions } from '../../world3d/registry.ts';
import { STATUS_COLOR, STATUS_LABEL } from '../theme/labels.ts';
import { openAttention, useAttention } from './AttentionBar.tsx';

const NAME_HEIGHT = 2.45;
/** Agents at work: speech bubble above the name (ADR-0014 stage 4). */
const BUBBLE_HEIGHT = 3.15;

/** DOM labels anchored to 3D points; positioned every frame by <LabelProjector>. */
export function SceneLabels() {
  const showRooms = useUiStore((s) => s.showRoomLabels);
  const showNames = useUiStore((s) => s.showNames);
  const selection = useUiStore((s) => s.selection);
  const hoveredId = useUiStore((s) => s.hoveredId);
  const employees = useSimStore((s) => s.employees);
  const floor = useUiStore((s) => s.floor);
  const details = useAgentDetail((s) => s.detail);
  const attention = useAttention().filter((a) => a.floorId === floor);

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {showRooms &&
        FLOOR_LAYOUTS[floor].rooms
          .filter((r) => r.kind !== 'CORRIDOR')
          .map((r) => {
            const c = boundsCenter(r.bounds);
            const p = new Vector3(c.x, FLOOR_Y + 0.05, r.bounds.max.z - 0.6);
            return (
              <Label key={r.id} id={`room:${r.id}`} anchor={() => p}>
                <span className="whitespace-nowrap rounded-full bg-paper/80 px-2 py-0.5 text-[10px] font-semibold tracking-widest text-ink-soft uppercase">
                  {r.name}
                </span>
              </Label>
            );
          })}
      {/* The development room (or the screening room) says when someone waits for the director. */}
      {attention.length > 0 &&
        FLOOR_LAYOUTS[floor].rooms
          .filter((r) => r.kind === 'DEVELOPMENT' || r.kind === 'SCREENING')
          .map((r) => {
            const c = boundsCenter(r.bounds);
            const p = new Vector3(c.x, FLOOR_Y + 2.6, c.z);
            const [first] = attention;
            return (
              <Label key={`attn-${r.id}`} id={`attention:${r.id}`} anchor={() => p}>
                <button
                  type="button"
                  data-testid="room-attention"
                  title={attention.map((a) => `${a.projectName}: ${a.text}`).join('\n')}
                  className="pointer-events-auto flex items-center gap-1.5 whitespace-nowrap rounded-full border-2 border-accent bg-night/90 px-3 py-1 text-xs font-semibold text-accent shadow-lg shadow-accent/40 animate-bounce"
                  onClick={() => first && openAttention(first)}
                >
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-accent text-night">
                    {attention.length}
                  </span>
                  Precisa de atenção
                </button>
              </Label>
            );
          })}
      {employees
        .filter((e) => floorOfRoomId(e.location.roomId) === floor)
        .filter(
          (e) =>
            showNames ||
            hoveredId === e.id ||
            (selection?.kind === 'employee' && selection.id === e.id),
        )
        .map((e) => (
          <Label key={e.id} id={`emp:${e.id}`} anchor={() => anchorAbove(e.id)}>
            <div
              data-testid="name-label"
              className="flex items-center gap-1.5 whitespace-nowrap rounded-full bg-accent/85 px-2 py-0.5 text-[11px] text-night shadow"
            >
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ background: STATUS_COLOR[e.status] }}
              />
              {e.name.split(' ')[0]}
              <span className="text-night/60">· {STATUS_LABEL[e.status]}</span>
            </div>
          </Label>
        ))}
      {employees
        .filter((e) => e.agent?.activity && floorOfRoomId(e.location.roomId) === floor)
        .map((e) => (
          <Label key={`bubble-${e.id}`} id={`bubble:${e.id}`} anchor={() => bubbleAbove(e.id)}>
            <div
              data-testid="agent-bubble"
              className="max-w-56 rounded-xl border border-accent/60 bg-paper/95 px-2 py-1 text-[10px] text-ink shadow-lg"
            >
              <span className="block truncate font-semibold">{e.agent?.activity?.summary}</span>
              {details[e.id] && (
                <span className="block truncate text-ink-soft">{details[e.id]}</span>
              )}
            </div>
          </Label>
        ))}
    </div>
  );
}

const bubbleTmp = new Map<string, Vector3>();
function bubbleAbove(id: string): Vector3 | null {
  const p = entityPositions.get(id);
  if (!p) return null;
  let v = bubbleTmp.get(id);
  if (!v) {
    v = new Vector3();
    bubbleTmp.set(id, v);
  }
  return v.set(p.x, BUBBLE_HEIGHT, p.z);
}

const tmp = new Map<string, Vector3>();
function anchorAbove(id: string): Vector3 | null {
  const p = entityPositions.get(id);
  if (!p) return null;
  let v = tmp.get(id);
  if (!v) {
    v = new Vector3();
    tmp.set(id, v);
  }
  return v.set(p.x, NAME_HEIGHT, p.z);
}

function Label({
  id,
  anchor,
  children,
}: {
  id: string;
  anchor: () => Vector3 | null;
  children: ReactNode;
}) {
  const anchorRef = useRef(anchor);
  anchorRef.current = anchor;
  // Ref callback with cleanup (React 19): register on mount, unregister on unmount.
  const ref = useCallback(
    (el: HTMLDivElement | null) => {
      if (!el) return;
      labelRegistry.set(id, { el, anchor: () => anchorRef.current() });
      return () => {
        labelRegistry.delete(id);
      };
    },
    [id],
  );
  return (
    <div
      ref={ref}
      className="absolute top-0 left-0"
      style={{ visibility: 'hidden', willChange: 'transform' }}
    >
      {children}
    </div>
  );
}
