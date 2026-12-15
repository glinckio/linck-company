import { create } from 'zustand';

export type Selection =
  | { kind: 'employee'; id: string }
  | { kind: 'room'; id: string }
  | { kind: 'object'; id: string }
  | null;

export type CameraProjection = 'perspective' | 'orthographic';

export type SideTab = 'team' | 'day' | 'projects' | 'hiring';

/** Floating panels the director can show or hide. */
export type PanelKey = 'side' | 'events' | 'camera';

export type Modal = { kind: 'event'; day: number | null } | { kind: 'calendars' } | null;

interface UiState {
  selection: Selection;
  hoveredId: string | null;
  /** Employee the camera keeps centered, if any. */
  followId: string | null;
  projection: CameraProjection;
  showNames: boolean;
  showRoomLabels: boolean;
  debug: boolean;
  sideTab: SideTab;
  panels: Record<PanelKey, boolean>;
  /** Hides every panel (clean view of the office). */
  focusMode: boolean;
  modal: Modal;
  setSideTab: (tab: SideTab) => void;
  select: (selection: Selection) => void;
  hover: (id: string | null) => void;
  follow: (id: string | null) => void;
  setProjection: (projection: CameraProjection) => void;
  toggle: (key: 'showNames' | 'showRoomLabels' | 'debug') => void;
  togglePanel: (key: PanelKey) => void;
  setFocusMode: (on: boolean) => void;
  openModal: (modal: Modal) => void;
}

const PREFS_KEY = 'empresa-virtual/ui';
const DEFAULT_PANELS: Record<PanelKey, boolean> = { side: true, events: false, camera: true };

type Prefs = Pick<UiState, 'panels' | 'showNames' | 'showRoomLabels' | 'sideTab'>;

function loadPrefs(): Partial<Prefs> {
  try {
    if (typeof localStorage === 'undefined') return {};
    return JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') as Partial<Prefs>;
  } catch {
    return {};
  }
}

const prefs = loadPrefs();

/** Interaction state. Never holds business state or per-frame render state (ADR-0004). */
export const useUiStore = create<UiState>((set) => ({
  selection: null,
  hoveredId: null,
  followId: null,
  projection: 'perspective',
  showNames: prefs.showNames ?? false,
  showRoomLabels: prefs.showRoomLabels ?? true,
  debug: false,
  sideTab: prefs.sideTab ?? 'day',
  panels: { ...DEFAULT_PANELS, ...prefs.panels },
  focusMode: false,
  modal: null,
  setSideTab: (sideTab) => set({ sideTab }),
  select: (selection) => set({ selection }),
  hover: (hoveredId) => set({ hoveredId }),
  follow: (followId) => set({ followId }),
  setProjection: (projection) => set({ projection }),
  toggle: (key) => set((s) => ({ [key]: !s[key] }) as Partial<UiState>),
  togglePanel: (key) => set((s) => ({ panels: { ...s.panels, [key]: !s.panels[key] } })),
  setFocusMode: (focusMode) => set({ focusMode }),
  openModal: (modal) => set({ modal }),
}));

// Remember layout preferences between sessions.
useUiStore.subscribe((s) => {
  try {
    const p: Prefs = {
      panels: s.panels,
      showNames: s.showNames,
      showRoomLabels: s.showRoomLabels,
      sideTab: s.sideTab,
    };
    localStorage.setItem(PREFS_KEY, JSON.stringify(p));
  } catch {
    // ignore (private mode / tests without storage)
  }
});
