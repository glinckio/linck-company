import { type FloorId, isFloorId } from '@empresa/core';
import { create } from 'zustand';
import { applyTheme } from '../theme/apply.ts';
import { isThemeId, THEMES, type ThemeId } from '../theme/themes.ts';

export type Selection =
  | { kind: 'employee'; id: string }
  | { kind: 'room'; id: string }
  | { kind: 'object'; id: string }
  | null;

export type CameraProjection = 'perspective' | 'orthographic';

export type SideTab = 'team' | 'day';

/** Floating panels the director can show or hide. */
export type PanelKey = 'side' | 'events' | 'camera';

export type Modal =
  | { kind: 'event'; day: number | null }
  /** Connections of one floor (defaults to the floor being viewed). */
  | { kind: 'connections'; floor?: FloorId }
  /**
   * A project's agent-team tasks (ADR-0014); `create` opens the new-task form, `planGoal` the
   * new-plan form already filled (a meeting's minutes, ADR-0019).
   */
  | {
      kind: 'team-tasks';
      projectId: string;
      create?: boolean;
      planGoal?: string;
      /** Opens right on a plan or task (what waits for the director). */
      focus?: { kind: 'plan' | 'flow' | 'board'; id: string };
    }
  /** The director's finances and the agents' spend (ADR-0018). */
  | { kind: 'finance' }
  /** A client meeting (ADR-0019); without an id, the new-meeting form. */
  | { kind: 'meeting'; meetingId?: string }
  /** The channel's studio (ADR-0025): the video in progress, decisions and schedule. */
  | { kind: 'studio' }
  /** Voice call with an employee (ADR-0020). */
  | { kind: 'call'; employeeId: string }
  | null;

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
  /** Floor shown in the scene (one at a time). Panels follow it. */
  floor: FloorId;
  /** Visual theme of the whole company (scene + panels). */
  themeId: ThemeId;
  setTheme: (id: ThemeId) => void;
  setFloor: (floor: FloorId) => void;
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

type Prefs = Pick<
  UiState,
  'panels' | 'showNames' | 'showRoomLabels' | 'sideTab' | 'floor' | 'themeId'
>;

function loadPrefs(): Partial<Prefs> {
  try {
    if (typeof localStorage === 'undefined') return {};
    return JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') as Partial<Prefs>;
  } catch {
    return {};
  }
}

const prefs = loadPrefs();
const initialTheme: ThemeId = isThemeId(prefs.themeId) ? prefs.themeId : 'neon';
applyTheme(THEMES[initialTheme]);

/** Interaction state. Never holds business state or per-frame render state (ADR-0004). */
export const useUiStore = create<UiState>((set) => ({
  selection: null,
  hoveredId: null,
  followId: null,
  projection: 'perspective',
  showNames: prefs.showNames ?? false,
  showRoomLabels: prefs.showRoomLabels ?? true,
  debug: false,
  // Older prefs may point at tabs that moved (projects → dev room, hiring → HR).
  sideTab: prefs.sideTab === 'team' ? 'team' : 'day',
  panels: { ...DEFAULT_PANELS, ...prefs.panels },
  focusMode: false,
  modal: null,
  floor: isFloorId(prefs.floor) ? prefs.floor : 'floor.1',
  themeId: initialTheme,
  // Colors are applied before the state changes, so the remounted scene reads them.
  setTheme: (themeId) => {
    applyTheme(THEMES[themeId]);
    set({ themeId });
  },
  // Selection and camera follow belong to the floor being left.
  setFloor: (floor) =>
    set((s) =>
      s.floor === floor ? {} : { floor, selection: null, followId: null, hoveredId: null },
    ),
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
      floor: s.floor,
      themeId: s.themeId,
    };
    localStorage.setItem(PREFS_KEY, JSON.stringify(p));
  } catch {
    // ignore (private mode / tests without storage)
  }
});
