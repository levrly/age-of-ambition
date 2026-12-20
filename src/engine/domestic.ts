/** Phase 3, Domestic operations (F§3, F§4.3, F§8, D5, D8, B5, B6, B12). */
import { MERIDIAN_STRAIT_V0_1 as S } from '../scenario/meridian-strait.v0_1.js';
import { rulesOf } from '../scenario/rulesets.js';
import { harborBenefit } from './briefing.js';
import { available } from './reservations.js';
import type { DomesticOrders, Game, Goods, NationId, PaymentToken } from './types.js';
import { Ctx, fail, HARBOR_IDS, isHarbor, NATION_IDS, privateTo, PUBLIC, requireNonNegInt, zeroGoods } from './util.js';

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

export function maxFactories(g: Game, n: NationId, bought: Partial<Goods> = {}): number {
  const nation = g.nations[n];
  const iron = nation.inventory.iron + (bought.iron ?? 0);
  const fuel = nation.inventory.fuel + (bought.fuel ?? 0);
  return Math.min(nation.assets.factory, Math.floor(iron / S.factory.iron), Math.floor(fuel / S.factory.fuel));
}

/** v0.2 market orders, validated. Absent fields are zero. */
function marketOrders(g: Game, actor: NationId, p: DomesticOrders): { buy: Goods; sellLots: { iron: number; fuel: number } } | null {
  if (p.marketBuy === undefined && p.marketSellLots === undefined) return null;
  const market = rulesOf(g).market;
  if (!market) fail('NO_MARKET', 'This ruleset has no outside market');
  const buy = zeroGoods();
  for (const k of ['grain', 'iron', 'fuel'] as const) buy[k] = requireNonNegInt(p.marketBuy?.[k] ?? 0, `marketBuy.${k}`);
  const sellLots = {
    iron: requireNonNegInt(p.marketSellLots?.iron ?? 0, 'marketSellLots.iron'),
    fuel: requireNonNegInt(p.marketSellLots?.fuel ?? 0, 'marketSellLots.fuel'),
  };
  const cost = buy.grain * market.buyPrice.grain + buy.iron * market.buyPrice.iron + buy.fuel * market.buyPrice.fuel;
  const cash = available(g, actor).capital;
  if (cost > cash) fail('MARKET_FUNDS', `Buying costs ${cost} capital; ${actor} has ${cash}`);
  return { buy, sellLots };
}

export function submitDomesticOrders(ctx: Ctx, actor: NationId, p: DomesticOrders): void {
  const g = ctx.game;
  const nation = g.nations[actor];
  const factories = requireNonNegInt(p.factoriesToRun, 'factoriesToRun');
  const pairs = requireNonNegInt(p.grainPairsToSell, 'grainPairsToSell');
  const market = marketOrders(g, actor, p);
  const bought = market?.buy ?? zeroGoods();
  const most = maxFactories(g, actor, bought);
  if (factories > most) {
    fail('FACTORY_INPUTS', `${actor} can run at most ${most} factories (needs ${S.factory.iron} iron + ${S.factory.fuel} fuel each)`);
  }
  const grain = nation.inventory.grain + bought.grain;
  const surplus = grain - grainEaten(grain);
  if (pairs * S.grainMarket.grainPerSale > surplus) fail('GRAIN_SURPLUS', `Only ${Math.floor(surplus / 2)} whole pairs of surplus grain after feeding`);
  if (market) {
    const lot = rulesOf(g).market!.sellLot;
    const ironLeft = nation.inventory.iron + bought.iron - factories * S.factory.iron;
    const fuelLeft = nation.inventory.fuel + bought.fuel - factories * S.factory.fuel;
    if (market.sellLots.iron * lot.iron > ironLeft) fail('MARKET_GOODS', `Only ${ironLeft} iron left after factories: ${Math.floor(ironLeft / lot.iron)} lots of ${lot.iron}`);
    if (market.sellLots.fuel * lot.fuel > fuelLeft) fail('MARKET_GOODS', `Only ${fuelLeft} fuel left after factories: ${Math.floor(fuelLeft / lot.fuel)} lots of ${lot.fuel}`);
  }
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
  g.domesticOrders[actor] = {
    factoriesToRun: factories,
    grainPairsToSell: pairs,
    ...(priority ? { paymentPriority: priority } : {}),
    ...(market ? { marketBuy: { ...market.buy }, marketSellLots: { ...market.sellLots } } : {}),
  };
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
    const market = rulesOf(g).market;

    // v0.2: market purchases arrive first, so they can feed people and factories this round.
    if (market) {
      L.market = { bought: zeroGoods(), buyCost: 0, sold: zeroGoods(), saleRevenue: 0 };
      const buy = orders.marketBuy ?? {};
      let cost = 0;
      for (const k of ['grain', 'iron', 'fuel'] as const) {
        const q = buy[k] ?? 0;
        inv[k] += q;
        L.market.bought[k] = q;
        cost += q * market.buyPrice[k];
      }
      inv.capital -= cost;
      L.market.buyCost = cost;
      if (cost > 0) {
        ctx.emit('MARKET_BOUGHT', privateTo(n), { nation: n, bought: { ...L.market.bought }, cost }, [
          { nation: n, stock: { capital: -cost, grain: L.market.bought.grain, iron: L.market.bought.iron, fuel: L.market.bought.fuel } },
        ]);
      }
    }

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

    // v0.2: iron and fuel sold to the outside market, after factories.
    if (market && L.market) {
      for (const k of ['iron', 'fuel'] as const) {
        const lots = orders.marketSellLots?.[k] ?? 0;
        inv[k] -= lots * market.sellLot[k];
        inv.capital += lots;
        L.market.sold[k] = lots * market.sellLot[k];
        L.market.saleRevenue += lots;
      }
      if (L.market.saleRevenue > 0) {
        ctx.emit('MARKET_SOLD', privateTo(n), { nation: n, sold: { ...L.market.sold }, revenue: L.market.saleRevenue }, [
          { nation: n, stock: { capital: L.market.saleRevenue, iron: -L.market.sold.iron, fuel: -L.market.sold.fuel } },
        ]);
      }
    }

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
      // A group already sent home unpaid this round is not charged or listed again under home groups.
      for (const grp of nation.groups.filter((x) => x.location === loc && !unpaidGroups.includes(x.id))) {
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
