import { describe, expect, it, vi } from 'vitest';
import { EventBus } from '../src/events/event-bus.ts';
import { EventLog } from '../src/events/event-log.ts';

type E = { type: 'A'; n: number } | { type: 'B'; s: string };

describe('EventBus', () => {
  it('delivers events only to subscribers of that type', () => {
    const bus = new EventBus<E>();
    const a = vi.fn();
    const b = vi.fn();
    bus.subscribe('A', a);
    bus.subscribe('B', b);
    bus.publish({ type: 'A', n: 1 });
    expect(a).toHaveBeenCalledWith({ type: 'A', n: 1 });
    expect(b).not.toHaveBeenCalled();
  });

  it('delivers every event to wildcard subscribers after typed ones', () => {
    const bus = new EventBus<E>();
    const order: string[] = [];
    bus.subscribeAll((e) => order.push(`all:${e.type}`));
    bus.subscribe('A', () => order.push('A'));
    bus.publish({ type: 'A', n: 1 });
    bus.publish({ type: 'B', s: 'x' });
    expect(order).toEqual(['A', 'all:A', 'all:B']);
  });

  it('stops delivering after unsubscribe', () => {
    const bus = new EventBus<E>();
    const a = vi.fn();
    const all = vi.fn();
    const offA = bus.subscribe('A', a);
    const offAll = bus.subscribeAll(all);
    expect(bus.listenerCount()).toBe(2);
    offA();
    offAll();
    bus.publish({ type: 'A', n: 1 });
    expect(a).not.toHaveBeenCalled();
    expect(all).not.toHaveBeenCalled();
    expect(bus.listenerCount()).toBe(0);
  });

  it('isolates handler errors and reports them', () => {
    const report = vi.fn();
    const bus = new EventBus<E>(report);
    const after = vi.fn();
    bus.subscribe('A', () => {
      throw new Error('boom');
    });
    bus.subscribe('A', after);
    bus.publish({ type: 'A', n: 1 });
    expect(after).toHaveBeenCalledOnce();
    expect(report).toHaveBeenCalledWith(expect.any(Error), { type: 'A', n: 1 });
  });

  it('is not affected by subscriptions made during dispatch', () => {
    const bus = new EventBus<E>();
    const late = vi.fn();
    bus.subscribe('A', () => {
      bus.subscribe('A', late);
    });
    bus.publish({ type: 'A', n: 1 });
    expect(late).not.toHaveBeenCalled();
    bus.publish({ type: 'A', n: 2 });
    expect(late).toHaveBeenCalledOnce();
  });
});

describe('EventLog', () => {
  it('keeps only the most recent N items, oldest first', () => {
    const log = new EventLog<number>(3);
    for (const n of [1, 2, 3, 4, 5]) log.append(n);
    expect(log.toArray()).toEqual([3, 4, 5]);
    expect(log.size).toBe(3);
  });

  it('rejects invalid capacity', () => {
    expect(() => new EventLog(0)).toThrow(RangeError);
    expect(() => new EventLog(1.5)).toThrow(RangeError);
  });
});
