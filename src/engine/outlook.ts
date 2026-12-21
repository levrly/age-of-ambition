/**
 * v0.2 own-nation outlook (design note 6): provisional National Power, projected income, shortages and
 * economic opportunities for ONE nation. It reads only that nation's own state, public harbor facts and
 * the public scenario table, so it can be sent to that seat without revealing any rival's information.
 */
import { S, withScenario } from '../scenario/active.js';
import { rulesOf } from '../scenario/rulesets.js';
import { harborBenefit } from './briefing.js';
import { closeDomestic } from './domestic.js';
import { available } from './reservations.js';
import { incomePoints, militaryPoints, netOperatingIncome, reservesPoints, scoreFromInputs } from './scoring.js';
import type { Game, NationId, Resource, RoundLedger, Stock } from './types.js';
import { Ctx, feePaid, feeTransfers, HARBOR_IDS, NATION_IDS, RESOURCES } from './util.js';

export interface PowerParts {
  round: number;
  utilization: number;
  income: number;
  reserves: number;
  harbors: number;
  military: number;
  total: number;
}

export interface Opportunity {
  kind: 'market-buy' | 'market-sell' | 'trade-buy' | 'trade-sell' | 'build' | 'harbor';
  text: string;
}

export interface Outlook {
  /** National Power by the final-scoring formula, applied to the last finished round only. */
  provisional: PowerParts | null;
  /**
   * Own final National Power, exactly as final scoring will compute it, once both sustained rounds (4 and 5) are
   * recorded. Null before then. Uses only this nation's records.
   */
  final: Omit<PowerParts, 'round'> | null;
  /**
   * This round's net operating income (what the income score counts; builds and harbor rights are paid separately).
   * - estimate: before trades settle, with the default orders (every factory the stock allows);
   * - saved / default: in the Orders phase, computed by the rules engine with your saved orders, or the defaults;
   * - actual: after the round's economy has run.
   */
  projectedIncome: { total: number; lines: { label: string; amount: number }[]; basis: 'estimate' | 'saved' | 'default' | 'actual' };
  /** Goods after this round's agreed trades settle. */
  expectedStock: Stock;
  shortages: { good: Resource; need: number; have: number; why: string }[];
  opportunities: Opportunity[];
}

const PRODUCER: Record<Resource, 'farms' | 'mines' | 'wells'> = { grain: 'farms', iron: 'mines', fuel: 'wells' };

/** Nations that start with a producer of `good` (public scenario table). */
export function producersOf(good: Resource, except?: NationId): NationId[] {
  return NATION_IDS.filter((n) => n !== except && S.nations[n][PRODUCER[good]] > 0);
}

/** Nations that start with factories, and so want iron and fuel (public scenario table). */
export function factoryNations(except?: NationId): NationId[] {
  return NATION_IDS.filter((n) => n !== except && S.nations[n].factories > 0);
}

function lastPower(g: Game, n: NationId): PowerParts | null {
  const rec = g.history[g.history.length - 1];
  if (!rec) return null;
  const x = rec.nations[n];
  const harbors = HARBOR_IDS.reduce((s, h) => s + x.harborPoints[h], 0);
  const parts = {
    round: rec.round,
    utilization: x.utilization,
    income: incomePoints(x.netOperatingIncome),
    reserves: reservesPoints(x.endStock.capital),
    harbors,
    military: militaryPoints(x.groupsPaid),
  };
  return { ...parts, total: parts.utilization + parts.income + parts.reserves + parts.harbors + parts.military };
}

function ownFinal(g: Game, n: NationId): Omit<PowerParts, 'round'> | null {
  const [ra, rb] = S.scoring.sustainedRounds;
  const a = g.history.find((h) => h.round === ra)?.nations[n];
  const b = g.history.find((h) => h.round === rb)?.nations[n];
  if (!a || !b) return null;
  const x = scoreFromInputs(n, {
    utilization: [a.utilization, b.utilization],
    income: [a.netOperatingIncome, b.netOperatingIncome],
    finalCapital: g.nations[n].inventory.capital,
    harbors: Object.fromEntries(HARBOR_IDS.map((h) => [h, [a.harborPoints[h], b.harborPoints[h]]])) as Record<(typeof HARBOR_IDS)[number], [number, number]>,
    paidGroupsAtEnd: b.groupsPaid,
  });
  return { utilization: x.utilizedInfrastructure, income: x.netIncomePoints, reserves: x.reserves, harbors: x.strategic, military: x.military, total: x.total };
}

/** Stock once this round's locked trades settle (incoming goods included; only valid before DOMESTIC), and the trades' net capital including shipping fees. */
function afterTrades(g: Game, n: NationId): { stock: Stock; tradeCapital: number } {
  const s = { ...g.nations[n].inventory };
  let tradeCapital = 0;
  if (g.phase !== 'BRIEFING' && g.phase !== 'DIPLOMACY') return { stock: s, tradeCapital };
  for (const t of g.trades) {
    if (t.status !== 'LOCKED') continue;
    // Carriers earn their share of the fee, parties or not.
    const earned = feeTransfers(t).filter((x) => x.to === n).reduce((a, x) => a + x.amount, 0);
    s.capital += earned;
    tradeCapital += earned;
    if (!t.parties.includes(n)) continue;
    const other = t.parties[0] === n ? t.parties[1] : t.parties[0];
    for (const k of ['capital', ...RESOURCES] as const) s[k] += (t.outbound[other]![k] ?? 0) - (t.outbound[n]![k] ?? 0);
    tradeCapital += (t.outbound[other]!.capital ?? 0) - (t.outbound[n]!.capital ?? 0);
    if (t.feePayer === n) {
      s.capital -= feePaid(t);
      tradeCapital -= feePaid(t);
    }
  }
  return { stock: s, tradeCapital };
}

/** Income lines from a round ledger, exactly as net operating income counts them. */
function ledgerLines(L: RoundLedger): { label: string; amount: number }[] {
  const lines: { label: string; amount: number }[] = [];
  const add = (label: string, amount: number) => amount && lines.push({ label, amount });
  if (L.market?.buyCost) add('Outside market purchases', -L.market.buyCost);
  add(`Feeding your people (${L.grainConsumed} grain)`, L.foodRevenue);
  add(`${L.factoriesRun} factor${L.factoriesRun === 1 ? 'y' : 'ies'} running`, L.factoryRevenue);
  add('Grain sold', L.grainSaleRevenue);
  if (L.market?.saleRevenue) add('Outside market sales', L.market.saleRevenue);
  add('Harbor trade income', L.harborCommercialIncome);
  add("This round's trades and shipping fees", L.tradeNetCapital);
  add('Army upkeep', -L.upkeepPaid);
  add('Holding occupied harbors', -L.occupationPaid);
  return lines;
}

/** The Orders phase: this nation's economy run by the rules engine on a copy, with its saved orders or the defaults. */
function ordersPhaseIncome(g: Game, n: NationId): Outlook['projectedIncome'] {
  const copy = structuredClone(g);
  closeDomestic(new Ctx(copy)); // nations' economies are independent here; only this nation's ledger is read
  const L = copy.nations[n].ledger;
  return { lines: ledgerLines(L), total: netOperatingIncome(L), basis: g.domesticOrders[n] ? 'saved' : 'default' };
}

function nationOutlook_(g: Game, n: NationId): Outlook {
  const rules = rulesOf(g);
  const nation = g.nations[n];
  const { stock, tradeCapital } = afterTrades(g, n);
  const beforeDomestic = g.phase === 'BRIEFING' || g.phase === 'DIPLOMACY' || g.phase === 'DOMESTIC';
  const factories = nation.assets.factory;

  // This round's operating income: estimated before trades settle, exact in the Orders phase, actual afterwards.
  const lines: { label: string; amount: number }[] = [];
  if (g.phase === 'BRIEFING' || g.phase === 'DIPLOMACY') {
    const eat = Math.min(S.food.demand, stock.grain);
    const runs = Math.min(factories, Math.floor(stock.iron / S.factory.iron), Math.floor(stock.fuel / S.factory.fuel));
    if (eat) lines.push({ label: `Feeding your people (${eat} grain)`, amount: eat * S.food.capitalPerGrain });
    if (runs) lines.push({ label: `${runs} factor${runs === 1 ? 'y' : 'ies'} running`, amount: runs * S.factory.capital });
    let commerce = 0;
    for (const h of HARBOR_IDS) if (g.harbors[h].control.kind === 'NEUTRAL') commerce += harborBenefit(g, n, h).commerce;
    if (commerce) lines.push({ label: 'Harbor trade income', amount: commerce });
    if (tradeCapital) lines.push({ label: "This round's agreed trades and shipping fees", amount: tradeCapital });
    const home = nation.groups.filter((x) => x.location === 'HOME').length;
    const abroad = nation.groups.length - home;
    const upkeep = home * S.military.homeUpkeep + abroad * S.military.foreignUpkeep;
    if (upkeep) lines.push({ label: `Army upkeep (${nation.groups.length} group${nation.groups.length === 1 ? '' : 's'})`, amount: -upkeep });
    const held = HARBOR_IDS.filter((h) => g.harbors[h].atRoundStart.occupier === n);
    if (held.length) lines.push({ label: 'Holding occupied harbors', amount: -held.length * S.occupation.upkeep });
    // A restored harbor you hold pays its commerce once its occupation fee is paid (decision log I1).
    const restored = held.filter((h) => g.harbors[h].atRoundStart.condition === 'FUNCTIONAL').length;
    if (restored) lines.push({ label: 'Trade at restored harbors you hold (after their fee)', amount: restored * S.occupation.restored.commerce });
  }
  const projectedIncome: Outlook['projectedIncome'] =
    g.phase === 'DOMESTIC'
      ? ordersPhaseIncome(g, n)
      : g.phase === 'ORDERS' || g.phase === 'RESOLUTION'
        ? { lines: ledgerLines(nation.ledger), total: netOperatingIncome(nation.ledger), basis: 'actual' }
        : { lines, total: lines.reduce((s, l) => s + l.amount, 0), basis: 'estimate' };

  // Shortages: inputs for every factory you own, and food.
  const shortages: Outlook['shortages'] = [];
  if (beforeDomestic) {
    for (const good of ['iron', 'fuel'] as const) {
      const need = factories * S.factory[good];
      if (stock[good] < need) shortages.push({ good, need, have: stock[good], why: `to run all ${factories} of your factories` });
    }
    if (stock.grain < S.food.demand) shortages.push({ good: 'grain', need: S.food.demand, have: stock.grain, why: `to feed your people (${S.food.capitalPerGrain} capital per grain)` });
  }

  // Opportunities.
  const ops: Opportunity[] = [];
  const name = (x: NationId) => S.nations[x].name;
  const list = (xs: NationId[]) => xs.map(name).join(' or ');
  for (const s of shortages) {
    if (s.good === 'grain') continue;
    const missing = s.need - s.have;
    const from = producersOf(s.good, n);
    if (from.length) ops.push({ kind: 'trade-buy', text: `${list(from)} produce${from.length === 1 ? 's' : ''} ${s.good}: ${missing} more runs ${missing} more factor${missing === 1 ? 'y' : 'ies'} (+${S.factory.capital} each).` });
    if (rules.market) {
      const price = rules.market.buyPrice[s.good];
      ops.push({ kind: 'market-buy', text: `Or buy ${s.good} from the outside market at ${price} capital a unit (a factory run earns ${S.factory.capital}).` });
    }
  }
  const avail = available(g, n);
  for (const good of RESOURCES) {
    const keep = good === 'grain' ? S.food.demand : factories * S.factory[good as 'iron' | 'fuel'];
    const spare = stock[good] - keep;
    if (spare <= 0) continue;
    // Likely buyers: nations that need the good and do not produce it themselves (public starting table).
    const buyers = (good === 'grain' ? NATION_IDS.filter((x) => x !== n) : factoryNations(n)).filter((x) => S.nations[x][PRODUCER[good]] === 0);
    const line = buyers.length ? `${list(buyers)} may want ${good}` : '';
    const sell = rules.market
      ? good === 'grain'
        ? `the market pays ${S.grainMarket.capitalPerSale} capital for ${S.grainMarket.grainPerSale} grain`
        : `the market pays ${rules.market.lotPrice} capital for ${rules.market.sellLot[good]} ${good}`
      : good === 'grain'
        ? `the market pays ${S.grainMarket.capitalPerSale} capital for ${S.grainMarket.grainPerSale} grain`
        : '';
    ops.push({ kind: line ? 'trade-sell' : 'market-sell', text: `You have ${spare} spare ${good}. ${[line, sell].filter(Boolean).join('; ')}.` });
  }
  if (g.round < S.rounds) {
    const builds = (['factory', 'farm', 'mine', 'well', 'merchant', 'group'] as const).filter((k) => {
      if (k === 'mine' && !nation.canBuild.mine) return false;
      if (k === 'well' && !nation.canBuild.well) return false;
      const c = S.investments[k];
      return avail.capital >= c.capital && avail.iron >= c.iron;
    });
    if (builds.length) ops.push({ kind: 'build', text: `You can afford to build: ${builds.join(', ')} (in the Orders step).` });
    else ops.push({ kind: 'build', text: `Every build needs iron and capital (a factory: ${S.investments.factory.capital} capital + ${S.investments.factory.iron} iron).` });
  }
  if (g.round < S.rounds && avail.capital >= (S.tiers.SECURED.price ?? 0) && HARBOR_IDS.every((h) => harborBenefit(g, n, h).score === 0)) {
    ops.push({ kind: 'harbor', text: `A harbor agreement adds harbor points every round it is active (Secured access: ${S.tiers.SECURED.price} capital, 2 rounds).` });
  }

  return { provisional: lastPower(g, n), final: ownFinal(g, n), projectedIncome, expectedStock: stock, shortages, opportunities: g.phase === 'FINAL' ? [] : ops };
}


/** nationOutlook, run under the scenario of the game's ruleset. */
export function nationOutlook(...args: Parameters<typeof nationOutlook_>): ReturnType<typeof nationOutlook_> {
  return withScenario(args[0].scenarioVersion, () => nationOutlook_(...args));
}
