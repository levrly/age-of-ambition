/** The Orders screen's browser-free logic: stale previews are dropped, and "Saved" never describes an older plan. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DraftBaseline, matching, schedule, type Keyed } from '../../src/client/drafts.js';

afterEach(() => vi.useRealTimers());

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

describe('Exact preview', () => {
  it('drops an answer for an older plan that arrives after the answer for the newer one', async () => {
    vi.useFakeTimers();
    let stored: Keyed<string> | null = null;
    const deliver = (r: Keyed<string>) => (stored = r);
    const a = deferred<string>();
    const b = deferred<string>();
    // Plan A is asked for; the player changes the plan to B before A's answer arrives (the screen cancels A).
    const cancelA = schedule('A', () => a.promise, deliver, 200);
    vi.advanceTimersByTime(200);
    cancelA();
    schedule('B', () => b.promise, deliver, 200);
    vi.advanceTimersByTime(200);
    b.resolve('result for B');
    await b.promise;
    a.resolve('result for A'); // late, out of order
    await a.promise;
    await Promise.resolve();
    expect(stored).toEqual({ key: 'B', value: 'result for B' });
    expect(matching(stored, 'B')).toBe('result for B');
  });

  it('shows nothing (Calculating…) while the stored answer belongs to another plan, so no budget comes from it', () => {
    expect(matching({ key: 'A', value: 'old' }, 'B')).toBeNull();
    expect(matching(null, 'B')).toBeNull();
  });

  it('never asks for a plan replaced within the pause', () => {
    vi.useFakeTimers();
    const fetch = vi.fn(() => Promise.resolve('x'));
    const cancel = schedule('A', fetch, () => {}, 200);
    vi.advanceTimersByTime(100);
    cancel();
    vi.advanceTimersByTime(500);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('Unsaved changes', () => {
  it('is clean when the screen opens, dirty after an edit, clean again after saving', () => {
    const d = new DraftBaseline();
    d.observe(null); // drafts not ready yet
    expect(d.dirty(null)).toBe(false);
    d.observe('plan-1');
    expect(d.dirty('plan-1')).toBe(false);
    expect(d.dirty('plan-2')).toBe(true);
    d.saved('plan-2');
    expect(d.dirty('plan-2')).toBe(false);
  });

  it('keeps an edit made while a save was in flight as unsaved', () => {
    const d = new DraftBaseline();
    d.observe('plan-1');
    const snapshot = 'plan-2'; // what was sent
    d.saved(snapshot); // the save answers after the player already changed the plan again
    expect(d.dirty('plan-3')).toBe(true);
  });

  it('does not move the baseline when later plans are observed', () => {
    const d = new DraftBaseline();
    d.observe('plan-1');
    d.observe('plan-2');
    expect(d.dirty('plan-2')).toBe(true);
  });
});
