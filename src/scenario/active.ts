/**
 * The scenario numbers in force for the game being worked on.
 *
 * Rulesets can change scenario numbers (v0.3 counts capital in hundreds), so engine, bot and client code reads
 * `S` from here instead of the frozen v0.1 table. Engine entry points run inside `withScenario(version, ...)`;
 * the browser, which shows one game at a time, calls `setScenario` when a game arrives. Everything is
 * synchronous, so a scoped switch never leaks into another game.
 */
import { MERIDIAN_STRAIT_V0_1 as BASE, type Scenario } from './meridian-strait.v0_1.js';
import { rulesFor } from './rulesets.js';

let current: Scenario = BASE;

export const S: Scenario = new Proxy({} as Scenario, {
  get: (_t, k) => (current as unknown as Record<string | symbol, unknown>)[k],
  has: (_t, k) => k in current,
  ownKeys: () => Reflect.ownKeys(current),
  getOwnPropertyDescriptor: (_t, k) => ({ ...Reflect.getOwnPropertyDescriptor(current, k)!, configurable: true }),
});

export function scenarioFor(version: string): Scenario {
  return rulesFor(version).scenario;
}

/** Runs `fn` with the scenario of ruleset `version` in force, then restores the previous one. */
export function withScenario<T>(version: string, fn: () => T): T {
  const prev = current;
  current = scenarioFor(version);
  try {
    return fn();
  } finally {
    current = prev;
  }
}

/** Browser only: the game on screen now uses ruleset `version`. */
export function setScenario(version: string): void {
  current = scenarioFor(version);
}

/** Whole capital amounts in v0.1/v0.2 units (1 there is 100 in v0.3): for prices written into text. */
export const capitalUnit = (): number => current.capitalUnit;
