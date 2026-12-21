import { HARBOR_IDS, NATION_IDS, RESOURCES } from '../scenario/meridian-strait.v0_1.js';
import type { Game, GameEvent, Goods, HarborId, NationId, RoundLedger, Stock, StockKey, Trade, Visibility } from './types.js';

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

/**
 * Where a trade's carrier fee goes: to each nation that carries its goods, split by the units it carries (the
 * first carrier, the sender, takes any remainder). A share carried by the payer itself stays with the payer.
 * An automatic-shipping trade that has not locked yet has no carriers, so nothing is listed.
 */
type FeeFields = Pick<Trade, 'fee' | 'feePayer' | 'carrier' | 'carriage' | 'units' | 'parties'>;

/** Each payer's part of the fee: all of it for one payer; half each for SPLIT, the proposer (first party) paying an odd 1. */
export function feePortions(t: Pick<Trade, 'fee' | 'feePayer' | 'parties'>): { from: NationId; amount: number }[] {
  if (!t.fee || !t.feePayer) return [];
  if (t.feePayer !== 'SPLIT') return [{ from: t.feePayer, amount: t.fee }];
  const half = Math.floor(t.fee / 2);
  return [
    { from: t.parties[0], amount: t.fee - half },
    { from: t.parties[1], amount: half },
  ];
}

/**
 * Who pays which carrier how much. Each payer's part is shared among the carriers by units carried, the first
 * carrier (the sender) taking any remainder. A share a payer carries itself stays with it, so nothing is paid.
 */
export function feeTransfers(t: FeeFields): { from: NationId; to: NationId; amount: number }[] {
  const shares = t.carrier ? [{ nation: t.carrier, units: t.units }] : (t.carriage ?? []);
  if (!shares.length) return [];
  const out: { from: NationId; to: NationId; amount: number }[] = [];
  for (const p of feePortions(t)) {
    const amounts = shares.map((c, i) => (i === 0 ? 0 : Math.floor((p.amount * c.units) / t.units)));
    amounts[0] = p.amount - amounts.reduce((a, b) => a + b, 0);
    shares.forEach((c, i) => c.nation !== p.from && amounts[i]! > 0 && out.push({ from: p.from, to: c.nation, amount: amounts[i]! }));
  }
  return out;
}

/** Capital `n` hands to carriers: its part of the fee, less any share it carries itself (its whole part until carriers are known). */
export function feePaid(t: FeeFields, n: NationId): number {
  if (!t.carrier && !t.carriage) return feePortions(t).filter((p) => p.from === n).reduce((a, p) => a + p.amount, 0);
  return feeTransfers(t)
    .filter((x) => x.from === n)
    .reduce((a, x) => a + x.amount, 0);
}

/**
 * v0.5 shipping lanes: Maravia lies on the western lane, Estoria on the eastern one. A shipment between two western
 * nations passes Maravia only, between two eastern nations Estoria only, and across the strait it passes both.
 */
export function lanesFor(a: NationId, b: NationId): HarborId[] {
  const west = (n: NationId) => n === 'IRON' || n === 'CONTINENTAL';
  const out: HarborId[] = [];
  if (west(a) || west(b)) out.push('MARAVIA');
  if (!west(a) || !west(b)) out.push('ESTORIA');
  return out;
}
