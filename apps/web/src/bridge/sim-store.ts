import { create } from 'zustand';
import { EMPTY_VIEW, type SimView } from './projection.ts';

/** Projection of business state for panels and low-frequency scene updates. */
export const useSimStore = create<SimView>(() => EMPTY_VIEW);
