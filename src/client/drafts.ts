/**
 * Small, browser-free pieces of the Orders screen, kept here so tests can check them directly:
 * - previews are tagged with the plan they were computed for, and a late answer for an older plan is dropped;
 * - a draft remembers what was last saved, so "Saved" never describes an older plan.
 */

export interface Keyed<T> {
  key: string;
  value: T | null;
}

/** The stored answer, only if it was computed for the plan on screen now. */
export function matching<T>(stored: Keyed<T> | null, key: string): T | null {
  return stored && stored.key === key ? stored.value : null;
}

/**
 * Ask for an answer for `key` after a short pause. The returned function cancels it: call it when the plan changes,
 * and an answer that arrives later is never delivered.
 */
export function schedule<T>(key: string, fetch: () => Promise<T>, deliver: (r: Keyed<T>) => void, delayMs = 200): () => void {
  let live = true;
  const t = setTimeout(() => {
    fetch().then(
      (value) => live && deliver({ key, value }),
      () => live && deliver({ key, value: null }),
    );
  }, delayMs);
  return () => {
    live = false;
    clearTimeout(t);
  };
}

/** Tracks whether the plan on screen differs from the last saved one (or from how the screen opened). */
export class DraftBaseline {
  private baseline: string | null = null;

  /** The first complete plan seen becomes the baseline. */
  observe(current: string | null): void {
    if (this.baseline === null && current !== null) this.baseline = current;
  }

  dirty(current: string | null): boolean {
    return current !== null && this.baseline !== null && current !== this.baseline;
  }

  /** After a successful save of `snapshot`. Edits made while the save was in flight still count as unsaved. */
  saved(snapshot: string | null): void {
    if (snapshot !== null) this.baseline = snapshot;
  }
}
