/** Phase 4, Military fuel and investment orders (F§4.4, F§6, F§8, B7, B12, B13). */
import { BUILD_KINDS } from '../scenario/meridian-strait.v0_1.js';
import { S } from '../scenario/active.js';
import { available, investmentCost, militaryFuel } from './reservations.js';
import type { BuildKind, GroupAssignment, HarborId, InvestmentOrders, MilitaryOrders, NationId } from './types.js';
import { Ctx, fail, isHarbor, NATION_IDS, privateTo, PUBLIC, requireNonNegInt } from './util.js';
import { rulesOf } from '../scenario/rulesets.js';

export function submitMilitaryOrders(ctx: Ctx, actor: NationId, p: MilitaryOrders): void {
  const g = ctx.game;
  const nation = g.nations[actor];
  const assignments: Record<string, GroupAssignment> = {};
  for (const [gid, a] of Object.entries(p.assignments ?? {})) {
    const grp = nation.groups.find((x) => x.id === gid);
    if (!grp) fail('UNKNOWN_GROUP', `${actor} has no group ${gid}`);
    if (grp.upkeepPaidRound !== g.round) fail('GROUP_INACTIVE', `${gid} did not pay upkeep this round and cannot act (F§8)`);
    if (a === 'HOLD') {
      assignments[gid] = 'HOLD';
    } else if (a === 'WITHDRAW') {
      if (grp.location === 'HOME') fail('ALREADY_HOME', `${gid} is already at home`);
      assignments[gid] = 'WITHDRAW';
    } else if (a && typeof a === 'object' && isHarbor(a.attack)) {
      const harbor = g.harbors[a.attack];
      if (harbor.control.kind === 'OCCUPIED' && harbor.control.by === actor) {
        fail('OWN_HARBOR', `Operations target neutral or rival-held harbors only; reinforcing ${a.attack} is not allowed in v0.1 (B7, temporary)`);
      }
      assignments[gid] = { attack: a.attack };
    } else {
      fail('BAD_ASSIGNMENT', `Bad assignment for ${gid}`);
    }
  }
  const orders: MilitaryOrders = { assignments };
  if (p.raid != null) {
    if (!rulesOf(g).seaRaids) fail('NO_RAIDS', 'This ruleset has no raids or escorts at sea');
    if (g.round >= S.rounds) fail('LAST_ROUND', 'A raid strikes the next round; this is the last round');
  }
  if (p.raid != null) {
    const { harbor, target } = p.raid;
    if (!isHarbor(harbor)) fail('BAD_HARBOR', 'Unknown harbor');
    if (!NATION_IDS.includes(target) || target === actor) fail('BAD_TARGET', 'Raid another nation');
    const hc = g.harbors[harbor].control;
    if (hc.kind !== 'OCCUPIED' || hc.by !== actor) fail('NOT_OCCUPIER', `Only the nation holding ${harbor} by force can raid from it`);
    const staying = nation.groups.filter((x) => x.location === harbor && assignments[x.id] !== 'WITHDRAW' && typeof assignments[x.id] !== 'object');
    if (!staying.length) fail('NO_RAIDERS', `Keep at least one group at ${harbor} to raid from it`);
    orders.raid = { harbor, target };
  }
  const fuel = militaryFuel(orders);
  const av = available(g, actor, { excludeMilitary: true });
  if (fuel > av.fuel) fail('INSUFFICIENT_FUEL', `${actor} has ${av.fuel} uncommitted fuel; the operation needs ${fuel}`);
  g.militaryOrders[actor] = orders;
  ctx.emit('MILITARY_ORDERS_SUBMITTED', privateTo(actor), { orders: structuredClone(orders), fuel });
}

export function submitInvestmentOrders(ctx: Ctx, actor: NationId, p: InvestmentOrders): void {
  const g = ctx.game;
  const nation = g.nations[actor];
  const builds: Partial<Record<BuildKind, number>> = {};
  for (const [kind, count] of Object.entries(p.builds ?? {})) {
    if (!(BUILD_KINDS as readonly string[]).includes(kind)) fail('BAD_BUILD', `Unknown investment ${kind}`);
    const c = requireNonNegInt(count, `${kind} count`);
    if (c === 0) continue;
    if (kind === 'mine' && !nation.canBuild.mine) fail('NOT_ELIGIBLE', `${actor} cannot build mines (F§2)`);
    if (kind === 'well' && !nation.canBuild.well) fail('NOT_ELIGIBLE', `${actor} cannot build oil wells (F§2)`);
    builds[kind as BuildKind] = c;
  }
  const restorations: HarborId[] = [];
  for (const h of p.restorations ?? []) {
    if (!isHarbor(h)) fail('BAD_HARBOR', 'Unknown harbor');
    if (restorations.includes(h)) fail('DUPLICATE_RESTORATION', `${h} listed twice`);
    const harbor = g.harbors[h];
    if (harbor.control.kind !== 'OCCUPIED' || harbor.control.by !== actor) fail('NOT_OCCUPIER', `${actor} does not occupy ${h}`);
    if (g.round <= harbor.control.capturedRound) fail('TOO_EARLY', 'Restoration starts the round after capture (F§8)');
    if (harbor.condition === 'FUNCTIONAL') fail('ALREADY_FUNCTIONAL', `${h} is already restored`);
    restorations.push(h);
  }
  const orders: InvestmentOrders = { builds, restorations };
  const cost = investmentCost(orders);
  const av = available(g, actor, { excludeInvestment: true });
  if (cost.capital > av.capital) fail('INSUFFICIENT_CAPITAL', `${actor} has ${av.capital} uncommitted capital; orders need ${cost.capital}`);
  if (cost.iron > av.iron) fail('INSUFFICIENT_IRON', `${actor} has ${av.iron} uncommitted iron; orders need ${cost.iron}`);
  g.investmentOrders[actor] = orders;
  ctx.emit('INVESTMENT_ORDERS_SUBMITTED', privateTo(actor), { orders: structuredClone(orders), cost, lastRound: g.round === S.rounds });
}

/** Deduct fuel first, then construction (F§4.4). Missing orders: hold, build nothing (B12). */
export function closeOrders(ctx: Ctx): void {
  const g = ctx.game;
  for (const n of NATION_IDS) {
    const nation = g.nations[n];
    const fuel = militaryFuel(g.militaryOrders[n]);
    if (fuel > 0) {
      nation.inventory.fuel -= fuel;
      nation.ledger.domesticUse.fuel += fuel;
      ctx.emit('OPERATION_FUEL_SPENT', privateTo(n), { nation: n, fuel }, [{ nation: n, stock: { fuel: -fuel } }]);
    }
    const inv = g.investmentOrders[n];
    if (!inv) continue;
    const cost = investmentCost(inv);
    nation.inventory.capital -= cost.capital;
    nation.inventory.iron -= cost.iron;
    nation.ledger.domesticUse.iron += cost.iron;
    let restorationCapital = 0;
    for (const h of inv.restorations) {
      g.harbors[h].restorationOrderedRound = g.round;
      restorationCapital += S.occupation.restoration.capital;
    }
    nation.ledger.excluded.restoration += restorationCapital;
    nation.ledger.excluded.investments += cost.capital - restorationCapital;
    for (const [kind, count] of Object.entries(inv.builds)) {
      for (let i = 0; i < (count ?? 0); i++) {
        nation.pendingAssets.push({ kind: kind as BuildKind, orderedRound: g.round, activatesRound: g.round + 1 });
      }
    }
    ctx.emit('INVESTMENTS_PAID', privateTo(n), { nation: n, builds: inv.builds, restorations: inv.restorations, cost }, [
      { nation: n, stock: { capital: -cost.capital, iron: -cost.iron } },
    ]);
    if (inv.restorations.length) ctx.emit('RESTORATION_ORDERED', PUBLIC, { nation: n, harbors: inv.restorations });
  }
}
