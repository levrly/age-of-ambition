/**
 * Commitments are never stored as running totals. They are derived from the
 * open trades, standing harbor requests and pending orders, so a reservation
 * can never drift from what is actually committed (D1, D2; G2).
 */
import { S } from '../scenario/active.js';
import type { Game, InvestmentOrders, MilitaryOrders, NationId, Stock } from './types.js';
import { addInto, feePaid, zeroStock } from './util.js';

export interface ReservationOptions {
  /** Exclude this nation's military orders (used when they are being replaced). */
  excludeMilitary?: boolean;
  /** Exclude this nation's investment orders (used when they are being replaced). */
  excludeInvestment?: boolean;
  /** Exclude this nation's escort fuel (used when escorts are being replaced). */
  excludeEscorts?: boolean;
  /** Exclude this nation's standing request at this harbor (used when it is being replaced). */
  excludeRequestHarbor?: string;
}

export function militaryFuel(orders: MilitaryOrders | undefined): number {
  if (!orders) return 0;
  let n = 0;
  for (const a of Object.values(orders.assignments)) if (typeof a === 'object') n += S.military.fuelPerAttackingGroup;
  return n;
}

/** v0.5: fuel for this nation's escorts, reserved during Negotiate and burned when the ships sail. */
export function escortFuel(game: Game, n: NationId): number {
  if (game.phase !== 'DIPLOMACY' || game.sea?.round !== game.round) return 0;
  return (game.sea.escorts[n] ?? 0) * S.military.fuelPerAttackingGroup;
}

export function investmentCost(orders: InvestmentOrders | undefined): Stock {
  const c = zeroStock();
  if (!orders) return c;
  for (const [kind, count] of Object.entries(orders.builds)) {
    const cost = S.investments[kind as keyof typeof S.investments];
    c.capital += cost.capital * (count ?? 0);
    c.iron += cost.iron * (count ?? 0);
  }
  for (const _h of orders.restorations) {
    c.capital += S.occupation.restoration.capital;
    c.iron += S.occupation.restoration.iron;
  }
  return c;
}

/** Everything nation `n` has committed but not yet paid. Incoming goods are never counted (D2). */
export function reserved(game: Game, n: NationId, opts: ReservationOptions = {}): Stock {
  const r = zeroStock();
  for (const t of game.trades) {
    if (t.status !== 'LOCKED') continue;
    const out = t.outbound[n];
    if (out) addInto(r, out);
    r.capital += feePaid(t, n);
  }
  for (const q of game.harborRequests) {
    if (q.status === 'STANDING' && q.nation === n && q.harbor !== opts.excludeRequestHarbor) r.capital += q.amount;
  }
  if (!opts.excludeEscorts) r.fuel += escortFuel(game, n);
  // Orders are reservations only while ORDERS is open; at close they are paid (F§6).
  if (game.phase === 'ORDERS') {
    if (!opts.excludeMilitary) r.fuel += militaryFuel(game.militaryOrders[n]);
    if (!opts.excludeInvestment) addInto(r, investmentCost(game.investmentOrders[n]));
  }
  return r;
}

export function available(game: Game, n: NationId, opts: ReservationOptions = {}): Stock {
  const inv = game.nations[n].inventory;
  const res = reserved(game, n, opts);
  return {
    capital: inv.capital - res.capital,
    grain: inv.grain - res.grain,
    iron: inv.iron - res.iron,
    fuel: inv.fuel - res.fuel,
  };
}

/** Shipping capacity `n` has committed as carrier in locked trades. */
export function reservedCapacity(game: Game, n: NationId): number {
  let u = 0;
  for (const t of game.trades) {
    if (t.status !== 'LOCKED') continue;
    if (t.carrier === n) u += t.units;
    for (const c of t.carriage ?? []) if (c.nation === n) u += c.units;
  }
  return u;
}

export function availableCapacity(game: Game, n: NationId): number {
  const s = game.nations[n].shipping;
  return s.capacity - s.used - reservedCapacity(game, n);
}
