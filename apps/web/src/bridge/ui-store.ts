import { create } from 'zustand';

export type Selection =
  | { kind: 'employee'; id: string }
  | { kind: 'room'; id: string }
  | { kind: 'object'; id: string }
  | null;

export type CameraProjection = 'perspective' | 'orthographic';

export type SideTab = 'team' | 'day' | 'projects' | 'hiring';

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
  setSideTab: (tab: SideTab) => void;
  select: (selection: Selection) => void;
  hover: (id: string | null) => void;
  follow: (id: string | null) => void;
  setProjection: (projection: CameraProjection) => void;
  toggle: (key: 'showNames' | 'showRoomLabels' | 'debug') => void;
}

/** Interaction state. Never holds business state or per-frame render state (ADR-0004). */
export const useUiStore = create<UiState>((set) => ({
  selection: null,
  hoveredId: null,
  followId: null,
  projection: 'perspective',
  showNames: false,
  showRoomLabels: true,
  debug: false,
  sideTab: 'team',
  setSideTab: (sideTab) => set({ sideTab }),
  select: (selection) => set({ selection }),
  hover: (hoveredId) => set({ hoveredId }),
  follow: (followId) => set({ followId }),
  setProjection: (projection) => set({ projection }),
  toggle: (key) => set((s) => ({ [key]: !s[key] }) as Partial<UiState>),
}));
