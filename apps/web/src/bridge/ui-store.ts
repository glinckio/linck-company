import { create } from 'zustand';

export type Selection =
  | { kind: 'employee'; id: string }
  | { kind: 'room'; id: string }
  | { kind: 'object'; id: string }
  | null;

interface UiState {
  selection: Selection;
  hoveredId: string | null;
  select: (selection: Selection) => void;
  hover: (id: string | null) => void;
}

/** Interaction state (selection, hover). Never holds business or per-frame render state. */
export const useUiStore = create<UiState>((set) => ({
  selection: null,
  hoveredId: null,
  select: (selection) => set({ selection }),
  hover: (hoveredId) => set({ hoveredId }),
}));
