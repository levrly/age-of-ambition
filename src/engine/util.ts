import { HARBOR_IDS, NATION_IDS, RESOURCES } from '../scenario/meridian-strait.v0_1.js';
import type { Game, GameEvent, Goods, NationId, RoundLedger, Stock, StockKey, Visibility } from './types.js';

export const STOCK_KEYS: StockKey[] = ['capital', 'grain', 'iron', 'fuel'];

/** A rule violation: the command is rejected and state is unchanged. */
export class RuleError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/** An engine invariant broke: this is a bug, never a player error. */
export class InvariantError extends Error {}

export function fail(code: string, message: string): never {
  throw new RuleError(code, message);
}

export function zeroStock(): Stock {
  return { capital: 0, grain: 0, iron: 0, fuel: 0 };
}

export function zeroGoods(): Goods {
  return { grain: 0, iron: 0, fuel: 0 };
}

export function toStock(p: Partial<Stock> | undefined): Stock {
  const s = zeroStock();
  if (!p) return s;
  for (const k of STOCK_KEYS) {
    const v = p[k];
    if (v === undefined) continue;
    if (!Number.isInteger(v) || v < 0) fail('BAD_QUANTITY', `${k} must be a non-negative integer (got ${String(v)})`);
    s[k] = v;
  }
  return s;
}

export function addInto(target: Stock, delta: Partial<Stock>, sign = 1): void {
  for (const k of STOCK_KEYS) target[k] += sign * (delta[k] ?? 0);
}

export function goodsUnits(s: Stock): number {
  return s.grain + s.iron + s.fuel;
}

export function emptyLedger(start: Stock): RoundLedger {
  return {
    start: { ...start },
    production: zeroGoods(),
    tradeNetCapital: 0,
    exports: zeroGoods(),
    imports: zeroGoods(),
    domesticUse: zeroGoods(),
    externalGrainSold: 0,
    grainConsumed: 0,
    foodRevenue: 0,
    factoriesRun: 0,
    factoryRevenue: 0,
    grainSaleRevenue: 0,
    harborCommercialIncome: 0,
    upkeepPaid: 0,
    occupationPaid: 0,
    excluded: { investments: 0, concessionPayments: 0, restoration: 0, refunds: 0 },
  };
}

export function isInt(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n);
}

export function requireNonNegInt(n: unknown, what: string): number {
  if (!isInt(n) || n < 0) fail('BAD_QUANTITY', `${what} must be a non-negative integer`);
  return n;
}

export function isNation(x: unknown): x is NationId {
  return typeof x === 'string' && (NATION_IDS as readonly string[]).includes(x);
}

export function isHarbor(x: unknown): x is (typeof HARBOR_IDS)[number] {
  return typeof x === 'string' && (HARBOR_IDS as readonly string[]).includes(x);
}

export { HARBOR_IDS, NATION_IDS, RESOURCES };

/** Mutable working context for one command application. */
export class Ctx {
  readonly events: GameEvent[] = [];
  constructor(public readonly game: Game) {}

  emit(
    type: string,
    visibility: Visibility,
    data: Record<string, unknown> = {},
    deltas: GameEvent['deltas'] = [],
    headline?: string,
  ): void {
    const g = this.game;
    const ev: GameEvent = { seq: g.nextSeq++, round: g.round, phase: g.phase, type, visibility, deltas, data };
    if (headline) ev.headline = headline;
    g.events.push(ev);
    this.events.push(ev);
  }
}

export const PUBLIC: Visibility = { scope: 'PUBLIC' };
export const FACILITATOR: Visibility = { scope: 'FACILITATOR' };
export function privateTo(...to: NationId[]): Visibility {
  return { scope: 'PRIVATE', to: [...new Set(to)] };
}
