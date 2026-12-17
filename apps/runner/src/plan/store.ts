import { JsonStore } from '../json-store.ts';
import type { Plan } from './types.ts';

/** Plans on disk (`<dataDir>/plans`). */
export class PlanStore extends JsonStore<Plan> {
  constructor(dataDir: string) {
    super(dataDir, 'plans');
  }
}
