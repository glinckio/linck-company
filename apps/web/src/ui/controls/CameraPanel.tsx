import { useUiStore } from '../../bridge/ui-store.ts';
import { cameraApi } from '../../world3d/camera/camera-api.ts';
import { FLOOR_LAYOUTS } from '../../world3d/floors.ts';

const btn = 'rounded-full px-2.5 py-1 text-xs hover:bg-paper-2';
const on = 'rounded-full px-2.5 py-1 text-xs bg-accent text-night';

/** Camera and view toggles. Everything here is also reachable without touching the 3D scene. */
export function CameraPanel() {
  const projection = useUiStore((s) => s.projection);
  const showNames = useUiStore((s) => s.showNames);
  const showRoomLabels = useUiStore((s) => s.showRoomLabels);
  const debug = useUiStore((s) => s.debug);
  const floor = useUiStore((s) => s.floor);
  const { setProjection, toggle, follow } = useUiStore.getState();

  return (
    <nav
      data-testid="camera-panel"
      className="pointer-events-auto flex flex-wrap items-center gap-1 rounded-2xl glass px-2 py-1.5"
    >
      <button
        type="button"
        data-testid="cam-overview"
        className={btn}
        onClick={() => {
          follow(null);
          cameraApi.overview();
        }}
      >
        Visão geral
      </button>
      <select
        data-testid="cam-room"
        aria-label="Focar sala"
        className="rounded-full bg-transparent px-2 py-1 text-xs hover:bg-paper-2"
        value=""
        onChange={(e) => {
          if (!e.target.value) return;
          follow(null);
          cameraApi.focusRoom(e.target.value);
          useUiStore.getState().select({ kind: 'room', id: e.target.value });
        }}
      >
        <option value="">Ir para sala…</option>
        {FLOOR_LAYOUTS[floor].rooms
          .filter((r) => r.kind !== 'CORRIDOR')
          .map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
      </select>
      <span className="mx-1 h-4 w-px bg-line" />
      <button
        type="button"
        aria-label="Girar à esquerda"
        className={btn}
        onClick={() => cameraApi.rotate(-1)}
      >
        ⟲
      </button>
      <button
        type="button"
        aria-label="Girar à direita"
        className={btn}
        onClick={() => cameraApi.rotate(1)}
      >
        ⟳
      </button>
      <button
        type="button"
        aria-label="Aproximar"
        className={btn}
        onClick={() => cameraApi.zoom(1.3)}
      >
        ＋
      </button>
      <button
        type="button"
        aria-label="Afastar"
        className={btn}
        onClick={() => cameraApi.zoom(1 / 1.3)}
      >
        －
      </button>
      <span className="mx-1 h-4 w-px bg-line" />
      <button
        type="button"
        data-testid="cam-projection"
        className={btn}
        onClick={() => setProjection(projection === 'perspective' ? 'orthographic' : 'perspective')}
        title="Alternar projeção"
      >
        {projection === 'perspective' ? 'Perspectiva' : 'Isométrica'}
      </button>
      <span className="mx-1 h-4 w-px bg-line" />
      <button
        type="button"
        data-testid="toggle-names"
        aria-pressed={showNames}
        className={showNames ? on : btn}
        onClick={() => toggle('showNames')}
      >
        Nomes
      </button>
      <button
        type="button"
        aria-pressed={showRoomLabels}
        className={showRoomLabels ? on : btn}
        onClick={() => toggle('showRoomLabels')}
      >
        Salas
      </button>
      <button
        type="button"
        data-testid="toggle-debug"
        aria-pressed={debug}
        className={debug ? on : btn}
        onClick={() => toggle('debug')}
      >
        Debug
      </button>
    </nav>
  );
}
