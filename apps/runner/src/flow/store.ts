import { JsonStore } from '../json-store.ts';
import type { Flow } from './types.ts';

/** Flows on disk (`<dataDir>/flows`). */
export class FlowStore extends JsonStore<Flow> {
  constructor(dataDir: string) {
    super(dataDir, 'flows');
  }
}
