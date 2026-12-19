/** Phase 3, Domestic operations (F§3, F§4.3, F§8, D5, D8, B5, B6, B12). */
import { MERIDIAN_STRAIT_V0_1 as S } from '../scenario/meridian-strait.v0_1.js';
import { harborBenefit } from './briefing.js';
import type { DomesticOrders, Game, NationId, PaymentToken } from './types.js';
import { Ctx, fail, HARBOR_IDS, isHarbor, NATION_IDS, privateTo, PUBLIC, requireNonNegInt } from './util.js';

export const DEFAULT_PAYMENT_PRIORITY: PaymentToken[] = [
  { kind: 'HARBOR_GROUPS', harbor: 'MARAVIA' },
  { kind: 'HARBOR_GROUPS', harbor: 'ESTORIA' },
  { kind: 'OCCUPATION', harbor: 'MARAVIA' },
  { kind: 'OCCUPATION', harbor: 'ESTORIA' },
  { kind: 'HOME_GROUPS' },
];

const tokenKey = (t: PaymentToken) => (t.kind === 'HOME_GROUPS' ? t.kind : `${t.kind}:${t.harbor}`);

function grainEaten(grain: number): number {
  return Math.min(S.food.demand, grain);
}

export function maxFactories(g: Game, n: NationId): number {
  const nation = g.nations[n];
  return Math.min(nation.assets.factory, Math.floor(nation.inventory.iron / S.factory.iron), Math.floor(nation.inventory.fuel / S.factory.fuel));
}

export function submitDomesticOrders(ctx: Ctx, actor: NationId, p: DomesticOrders): void {
  const g = ctx.game;
  const nation = g.nations[actor];
  const factories = requireNonNegInt(p.factoriesToRun, 'factoriesToRun');
  const pairs = requireNonNegInt(p.grainPairsToSell, 'grainPairsToSell');
  if (factories > maxFactories(g, actor)) {
    fail('FACTORY_INPUTS', `${actor} can run at most ${maxFactories(g, actor)} factories (needs ${S.factory.iron} iron + ${S.factory.fuel} fuel each)`);
  }
  const surplus = nation.inventory.grain - grainEaten(nation.inventory.grain);
  if (pairs * S.grainMarket.grainPerSale > surplus) fail('GRAIN_SURPLUS', `Only ${Math.floor(surplus / 2)} whole pairs of surplus grain after feeding`);
  let priority: PaymentToken[] | undefined;
  if (p.paymentPriority !== undefined) {
    const keys = p.paymentPriority.map((t) => {
      if (t.kind !== 'HOME_GROUPS' && (!isHarbor(t.harbor) || (t.kind !== 'HARBOR_GROUPS' && t.kind !== 'OCCUPATION'))) fail('BAD_PRIORITY', 'Bad payment token');
      return tokenKey(t);
    });
    const expected = DEFAULT_PAYMENT_PRIORITY.map(tokenKey);
    if (keys.length !== expected.length || new Set(keys).size !== keys.length || !expected.every((k) => keys.includes(k))) {
      fail('BAD_PRIORITY', `paymentPriority must order exactly: ${expected.join(', ')}`);
    }
    priority = p.paymentPriority.map((t) => ({ ...t }));
  }
  g.domesticOrders[actor] = { factoriesToRun: factories, grainPairsToSell: pairs, ...(priority ? { paymentPriority: priority } : {}) };
  ctx.emit('DOMESTIC_ORDERS_SUBMITTED', privateTo(actor), { orders: structuredClone(g.domesticOrders[actor]) });
}

export function closeDomestic(ctx: Ctx): void {
  const g = ctx.game;
  const r = g.round;
  for (const n of NATION_IDS) {
    const nation = g.nations[n];
    const inv = nation.inventory;
    const L = nation.ledger;
    const orders: DomesticOrders = g.domesticOrders[n] ?? { factoriesToRun: maxFactories(g, n), grainPairsToSell: 0 }; // B12
    const defaulted = !g.domesticOrders[n];

    // Income first (B6). Grain eaten automatically (B5).
    const eat = grainEaten(inv.grain);
    inv.grain -= eat;
    inv.capital += eat * S.food.capitalPerGrain;
    L.grainConsumed = eat;
    L.foodRevenue = eat * S.food.capitalPerGrain;
    L.domesticUse.grain += eat;

    const k = orders.factoriesToRun;
    inv.iron -= k * S.factory.iron;
    inv.fuel -= k * S.factory.fuel;
    inv.capital += k * S.factory.capital;
    L.factoriesRun = k;
    L.factoryRevenue = k * S.factory.capital;
    L.domesticUse.iron += k * S.factory.iron;
    L.domesticUse.fuel += k * S.factory.fuel;

    const pairs = orders.grainPairsToSell;
    inv.grain -= pairs * S.grainMarket.grainPerSale;
    inv.capital += pairs * S.grainMarket.capitalPerSale;
    L.externalGrainSold = pairs * S.grainMarket.grainPerSale;
    L.grainSaleRevenue = pairs * S.grainMarket.capitalPerSale;

    // Commercial income from active functional exclusive concessions at neutral harbors.
    for (const h of HARBOR_IDS) {
      if (g.harbors[h].control.kind !== 'NEUTRAL') continue;
      const c = harborBenefit(g, n, h).commerce;
      if (c > 0) {
        inv.capital += c;
        L.harborCommercialIncome += c;
      }
    }

    ctx.emit(
      'DOMESTIC_INCOME',
      privateTo(n),
      { nation: n, defaulted, grainEaten: eat, foodRevenue: L.foodRevenue, factoriesRun: k, factoryRevenue: L.factoryRevenue, grainSold: L.externalGrainSold, grainSaleRevenue: L.grainSaleRevenue, harborCommercialIncome: L.harborCommercialIncome },
      [{ nation: n, stock: { capital: L.foodRevenue + L.factoryRevenue + L.grainSaleRevenue + L.harborCommercialIncome, grain: -(eat + L.externalGrainSold), iron: -k, fuel: -k } }],
    );

    // Costs, in priority order; payment stops at the first item that cannot be paid (B6).
    const priority = orders.paymentPriority ?? DEFAULT_PAYMENT_PRIORITY;
    let shortfall = false;
    const unpaidGroups: string[] = [];
    const paidGroups: string[] = [];
    const stationedPaid: Record<string, number> = { MARAVIA: 0, ESTORIA: 0 };
    for (const token of priority) {
      if (token.kind === 'OCCUPATION') {
        const harbor = g.harbors[token.harbor];
        if (harbor.atRoundStart.occupier !== n) continue;
        if (!shortfall && inv.capital >= S.occupation.upkeep) {
          inv.capital -= S.occupation.upkeep;
          L.occupationPaid += S.occupation.upkeep;
          harbor.occupationPaidRound = r;
          ctx.emit('OCCUPATION_PAID', privateTo(n), { harbor: token.harbor, amount: S.occupation.upkeep }, [{ nation: n, stock: { capital: -S.occupation.upkeep } }]);
          // A restored harbor's commerce is a benefit of a paid occupation (D5; decision log I1).
          if (harbor.condition === 'FUNCTIONAL') {
            inv.capital += S.occupation.restored.commerce;
            L.harborCommercialIncome += S.occupation.restored.commerce;
            ctx.emit('OCCUPATION_COMMERCE', privateTo(n), { harbor: token.harbor, amount: S.occupation.restored.commerce }, [{ nation: n, stock: { capital: S.occupation.restored.commerce } }]);
          }
        } else {
          shortfall = true;
          harbor.occupationUnpaidRound = r;
          ctx.emit('OCCUPATION_UNPAID', PUBLIC, { harbor: token.harbor, occupier: n }, [], `${nation.name} cannot pay to hold ${harbor.name}.`);
        }
        continue;
      }
      const loc = token.kind === 'HOME_GROUPS' ? 'HOME' : token.harbor;
      const cost = loc === 'HOME' ? S.military.homeUpkeep : S.military.foreignUpkeep; // D8
      for (const grp of nation.groups.filter((x) => x.location === loc)) {
        if (!shortfall && inv.capital >= cost) {
          inv.capital -= cost;
          L.upkeepPaid += cost;
          grp.upkeepPaidRound = r;
          paidGroups.push(grp.id);
          if (loc !== 'HOME') stationedPaid[loc] = (stationedPaid[loc] ?? 0) + 1;
        } else {
          shortfall = true;
          grp.location = 'HOME'; // F§8: unpaid groups become inactive and return home
          unpaidGroups.push(grp.id);
        }
      }
    }
    for (const h of HARBOR_IDS) {
      const harbor = g.harbors[h];
      if (harbor.atRoundStart.occupier === n && harbor.occupationPaidRound === r && (stationedPaid[h] ?? 0) > 0) harbor.maintainedRound = r;
    }
    ctx.emit('UPKEEP_SETTLED', privateTo(n), { nation: n, paidGroups, unpaidGroups, upkeepPaid: L.upkeepPaid }, [{ nation: n, stock: { capital: -L.upkeepPaid } }]);
    if (unpaidGroups.length) ctx.emit('GROUPS_INACTIVE', PUBLIC, { nation: n, groups: unpaidGroups }, [], `${nation.name} stands down ${unpaidGroups.length} unpaid task group(s).`);
  }
}
