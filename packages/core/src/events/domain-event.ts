/**
 * Envelope shared by every event. Payload types are defined per event in `core-events.ts`.
 * - `occurredAt` / `simMinute`: virtual (simulation) time.
 * - `recordedAt`: wall-clock time when the engine emitted it (observability only).
 * - `correlationId`: the command or tick that started the chain.
 * - `causationId`: the event that directly caused this one, when applicable.
 */
export interface DomainEvent<TType extends string, TPayload> {
  readonly id: string;
  readonly type: TType;
  readonly sequence: number;
  readonly occurredAt: string;
  readonly simMinute: number;
  readonly recordedAt: string;
  readonly entityId: string;
  readonly correlationId: string;
  readonly causationId?: string;
  readonly schemaVersion: number;
  readonly payload: TPayload;
}
