/** Fixed-capacity ring buffer keeping the most recent events for observability panels. */
export class EventLog<E> {
  private readonly buffer: E[] = [];
  readonly capacity: number;

  constructor(capacity: number) {
    if (!Number.isInteger(capacity) || capacity <= 0) {
      throw new RangeError('EventLog capacity must be a positive integer');
    }
    this.capacity = capacity;
  }

  append(event: E): void {
    this.buffer.push(event);
    if (this.buffer.length > this.capacity) this.buffer.shift();
  }

  /** Oldest first. */
  toArray(): readonly E[] {
    return [...this.buffer];
  }

  get size(): number {
    return this.buffer.length;
  }
}
