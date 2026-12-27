import { useState } from 'react';
import { useUiStore } from '../../bridge/ui-store.ts';
import { type AttentionItem, attentionItems } from '../../runner/attention.ts';
import { useContentStore } from '../../runner/content-store.ts';
import { useFlowsStore } from '../../runner/flows-store.ts';
import { useRunnerStore } from '../../runner/runner-store.ts';
import { useFlowsPolling } from '../panels/ProjectsPanel.tsx';

const FLOOR_SHORT: Record<string, string> = {
  'floor.1': '1º andar',
  'floor.2': '2º andar',
  'floor.3': '3º andar',
};

/** Opens the team window (or the studio) right on what waits for the director. */
export function openAttention(item: AttentionItem): void {
  const ui = useUiStore.getState();
  if (ui.floor !== item.floorId) ui.setFloor(item.floorId as typeof ui.floor);
  const { kind, id } = item.target;
  if (kind === 'video') ui.openModal({ kind: 'studio' });
  else ui.openModal({ kind: 'team-tasks', projectId: item.projectId, focus: { kind, id } });
}

/** Read once per render by the bar and the room badge. */
export function useAttention(): AttentionItem[] {
  const flows = useFlowsStore((s) => s.flows);
  const plans = useFlowsStore((s) => s.plans);
  const video = useContentStore((s) => s.brief);
  const voice = useContentStore((s) => s.voiceAlert);
  return attentionItems(flows, plans, video, voice);
}

/**
 * Top of the screen: what the agent teams wait for (plan to approve, architecture, merge,
 * paused plan). Always polls the runner while connected, so it shows from anywhere.
 */
export function AttentionBar() {
  useFlowsPolling();
  const connected = useRunnerStore((s) => s.url !== null);
  const items = useAttention();
  const [open, setOpen] = useState(false);
  if (!connected || items.length === 0) return null;
  const [first] = items as [AttentionItem, ...AttentionItem[]];
  return (
    <div className="pointer-events-auto flex flex-col items-center">
      <div
        data-testid="attention-bar"
        data-count={items.length}
        className="glass flex items-center gap-2 rounded-full border border-accent/70 px-3 py-1.5 text-xs shadow-lg"
      >
        <span className="h-2 w-2 animate-pulse rounded-full bg-accent" />
        <span className="font-semibold">Precisa de você:</span>
        <span className="max-w-[28rem] truncate">
          {first.projectName} — {first.text}
          <span className="text-ink-soft"> · {FLOOR_SHORT[first.floorId] ?? first.floorId}</span>
        </span>
        <button
          type="button"
          data-testid="attention-open"
          className="rounded-full bg-accent px-2.5 py-0.5 font-semibold text-night hover:brightness-110"
          onClick={() => openAttention(first)}
        >
          Abrir
        </button>
        {items.length > 1 && (
          <button
            type="button"
            data-testid="attention-more"
            className="rounded-full px-2 py-0.5 text-ink-soft hover:bg-paper-2 hover:text-ink"
            onClick={() => setOpen((o) => !o)}
          >
            +{items.length - 1} {open ? '▴' : '▾'}
          </button>
        )}
      </div>
      {open && (
        <ul className="glass mt-1.5 max-h-64 w-[32rem] max-w-full overflow-y-auto rounded-xl p-1.5 text-xs shadow-lg">
          {items.slice(1).map((it) => (
            <li key={`${it.target.kind}:${it.target.id}:${it.kind}`}>
              <button
                type="button"
                data-testid="attention-item"
                className="w-full truncate rounded-lg px-2 py-1.5 text-left hover:bg-paper-2"
                onClick={() => {
                  setOpen(false);
                  openAttention(it);
                }}
              >
                <b>{it.projectName}</b> — {it.text}
                <span className="text-ink-soft"> · {FLOOR_SHORT[it.floorId] ?? it.floorId}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
