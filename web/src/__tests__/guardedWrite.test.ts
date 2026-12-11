import { describe, it, expect, vi } from 'vitest';
import { runGuardedWrite } from '@/lib/guardedWrite';

/**
 * Q69's guard. Both halves are pinned here, because both were real defects at ~10 staff write
 * sites: a double-click that wrote twice (and so notified the customer twice), and an optimistic
 * update whose `catch` only logged, leaving staff reading "Confirmed" after a rejected write.
 *
 * `environment: 'node'` with no jsdom, which is exactly why the logic lives in a plain function
 * with injected state accessors rather than inside the hook.
 */

/** Minimal stand-in for the component's `pendingKey` state, so a test can drive two calls in one tick. */
function makeSlot() {
  const slot = {
    key: null as string | null,
    history: [] as (string | null)[],
    set(next: string | null) {
      slot.key = next;
      slot.history.push(next);
    },
  };
  return slot;
}

describe('runGuardedWrite', () => {
  it('runs the write and returns its value', async () => {
    const slot = makeSlot();
    const write = vi.fn().mockResolvedValue('ok');

    const result = await runGuardedWrite({
      key: 'a1',
      pendingKey: slot.key,
      setPendingKey: slot.set,
      write,
      onError: vi.fn(),
    });

    expect(result).toBe('ok');
    expect(write).toHaveBeenCalledTimes(1);
  });

  it('applies the optimistic update before awaiting the write, and does not roll it back on success', async () => {
    const slot = makeSlot();
    const order: string[] = [];
    const rollback = vi.fn();

    await runGuardedWrite({
      key: 'a1',
      pendingKey: slot.key,
      setPendingKey: slot.set,
      optimistic: () => order.push('optimistic'),
      rollback,
      write: async () => {
        order.push('write');
      },
      onError: vi.fn(),
    });

    expect(order).toEqual(['optimistic', 'write']);
    expect(rollback).not.toHaveBeenCalled();
  });

  it('clears the pending key after a successful write', async () => {
    const slot = makeSlot();

    await runGuardedWrite({
      key: 'a1',
      pendingKey: slot.key,
      setPendingKey: slot.set,
      write: async () => undefined,
      onError: vi.fn(),
    });

    expect(slot.history).toEqual(['a1', null]);
    expect(slot.key).toBeNull();
  });

  // The defect itself: two clicks before the first write settles.
  it('suppresses a second call while a write is in flight, so the customer is notified once', async () => {
    const slot = makeSlot();
    const write = vi.fn().mockImplementation(() => new Promise((resolve) => setTimeout(resolve, 5)));

    const first = runGuardedWrite({
      key: 'a1',
      pendingKey: slot.key,
      setPendingKey: slot.set,
      write,
      onError: vi.fn(),
    });
    // Same tick, same row -- this is the double-click.
    const second = await runGuardedWrite({
      key: 'a1',
      pendingKey: slot.key,
      setPendingKey: slot.set,
      write,
      onError: vi.fn(),
    });
    await first;

    expect(second).toBeUndefined();
    expect(write).toHaveBeenCalledTimes(1);
  });

  it('suppresses a second call for a DIFFERENT row too, and leaves the in-flight key untouched', async () => {
    const slot = makeSlot();
    slot.set('a1');
    slot.history.length = 0;
    const write = vi.fn();

    const result = await runGuardedWrite({
      key: 'b2',
      pendingKey: slot.key,
      setPendingKey: slot.set,
      write,
      onError: vi.fn(),
    });

    expect(result).toBeUndefined();
    expect(write).not.toHaveBeenCalled();
    // A suppressed call must not clear the key the in-flight write is holding.
    expect(slot.history).toEqual([]);
    expect(slot.key).toBe('a1');
  });

  it('rolls back and reports to the user when the write throws', async () => {
    const slot = makeSlot();
    const rollback = vi.fn();
    const onError = vi.fn();
    const boom = new Error('permission-denied');

    const result = await runGuardedWrite({
      key: 'a1',
      pendingKey: slot.key,
      setPendingKey: slot.set,
      optimistic: vi.fn(),
      rollback,
      write: async () => {
        throw boom;
      },
      onError,
    });

    expect(result).toBeUndefined();
    expect(rollback).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith(boom);
  });

  it('clears the pending key even when the write throws, so the row is not stuck disabled', async () => {
    const slot = makeSlot();

    await runGuardedWrite({
      key: 'a1',
      pendingKey: slot.key,
      setPendingKey: slot.set,
      write: async () => {
        throw new Error('nope');
      },
      onError: vi.fn(),
    });

    expect(slot.key).toBeNull();
    expect(slot.history).toEqual(['a1', null]);
  });

  it('does not swallow the failure silently -- onError fires exactly once per failed write', async () => {
    const slot = makeSlot();
    const onError = vi.fn();

    await runGuardedWrite({
      key: 'a1',
      pendingKey: slot.key,
      setPendingKey: slot.set,
      write: async () => {
        throw new Error('nope');
      },
      onError,
    });

    expect(onError).toHaveBeenCalledTimes(1);
  });
});
