export type Unsubscribe = () => void;
type Handler<E> = (event: E) => void;
export type HandlerErrorReporter<E> = (error: unknown, event: E) => void;

/**
 * Synchronous, in-memory, typed event bus.
 * A failing handler never prevents other handlers from receiving the event.
 */
export class EventBus<E extends { readonly type: string }> {
  private readonly byType = new Map<string, Set<Handler<E>>>();
  private readonly wildcard = new Set<Handler<E>>();
  private readonly reportError: HandlerErrorReporter<E>;

  constructor(reportError: HandlerErrorReporter<E> = () => {}) {
    this.reportError = reportError;
  }

  subscribe<T extends E['type']>(type: T, handler: Handler<Extract<E, { type: T }>>): Unsubscribe {
    let set = this.byType.get(type);
    if (!set) {
      set = new Set();
      this.byType.set(type, set);
    }
    const h = handler as Handler<E>;
    set.add(h);
    return () => {
      set.delete(h);
    };
  }

  subscribeAll(handler: Handler<E>): Unsubscribe {
    this.wildcard.add(handler);
    return () => {
      this.wildcard.delete(handler);
    };
  }

  publish(event: E): void {
    // Copy so handlers that (un)subscribe during dispatch don't affect this delivery.
    const specific = [...(this.byType.get(event.type) ?? [])];
    for (const handler of [...specific, ...this.wildcard]) {
      try {
        handler(event);
      } catch (error) {
        this.reportError(error, event);
      }
    }
  }

  listenerCount(): number {
    let total = this.wildcard.size;
    for (const set of this.byType.values()) total += set.size;
    return total;
  }
}
