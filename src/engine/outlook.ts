/**
 * v0.2 own-nation outlook (design note 6): provisional National Power, projected income, shortages and
 * economic opportunities for ONE nation. It reads only that nation's own state, public harbor facts and
 * the public scenario table, so it can be sent to that seat without revealing any rival's information.
 */
import { MERIDIAN_STRAIT_V0_1 as S } from '../scenario/meridian-strait.v0_1.js';
import { rulesOf } from '../scenario/rulesets.js';
import { harborBenefit } from './briefing.js';
import { available } from './reservations.js';
import { incomePoints, militaryPoints, reservesPoints, scoreFromInputs } from './scoring.js';
import type { Game, NationId, Resource, Stock } from './types.js';
import { HARBOR_IDS, NATION_IDS, RESOURCES } from './util.js';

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
  /** This round, if domestic operations ran now with the default orders (all factories the stock allows). */
  projectedIncome: { total: number; lines: { label: string; amount: number }[] };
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

/** Stock once this round's locked trades settle (incoming goods included; only valid before DOMESTIC). */
function afterTrades(g: Game, n: NationId): Stock {
  const s = { ...g.nations[n].inventory };
  if (g.phase !== 'BRIEFING' && g.phase !== 'DIPLOMACY') return s;
  for (const t of g.trades) {
    if (t.status !== 'LOCKED' || !t.parties.includes(n)) continue;
    const other = t.parties[0] === n ? t.parties[1] : t.parties[0];
    for (const k of ['capital', ...RESOURCES] as const) s[k] += (t.outbound[other]![k] ?? 0) - (t.outbound[n]![k] ?? 0);
    if (t.feePayer === n) s.capital -= t.fee;
    if (t.carrier === n) s.capital += t.fee;
  }
  return s;
}

export function nationOutlook(g: Game, n: NationId): Outlook {
  const rules = rulesOf(g);
  const nation = g.nations[n];
  const stock = afterTrades(g, n);
  const beforeDomestic = g.phase === 'BRIEFING' || g.phase === 'DIPLOMACY' || g.phase === 'DOMESTIC';
  const factories = nation.assets.factory;

  // Projected income for the round (zero once domestic operations have run).
  const lines: { label: string; amount: number }[] = [];
  if (beforeDomestic) {
    const eat = Math.min(S.food.demand, stock.grain);
    const runs = Math.min(factories, Math.floor(stock.iron / S.factory.iron), Math.floor(stock.fuel / S.factory.fuel));
    if (eat) lines.push({ label: `Feeding your people (${eat} grain)`, amount: eat * S.food.capitalPerGrain });
    if (runs) lines.push({ label: `${runs} factor${runs === 1 ? 'y' : 'ies'} running`, amount: runs * S.factory.capital });
    let commerce = 0;
    for (const h of HARBOR_IDS) if (g.harbors[h].control.kind === 'NEUTRAL') commerce += harborBenefit(g, n, h).commerce;
    if (commerce) lines.push({ label: 'Harbor trade income', amount: commerce });
    const home = nation.groups.filter((x) => x.location === 'HOME').length;
    const abroad = nation.groups.length - home;
    const upkeep = home * S.military.homeUpkeep + abroad * S.military.foreignUpkeep;
    if (upkeep) lines.push({ label: `Army upkeep (${nation.groups.length} group${nation.groups.length === 1 ? '' : 's'})`, amount: -upkeep });
    const held = HARBOR_IDS.filter((h) => g.harbors[h].atRoundStart.occupier === n).length;
    if (held) lines.push({ label: 'Holding occupied harbors', amount: -held * S.occupation.upkeep });
  }
  const total = lines.reduce((s, l) => s + l.amount, 0);

  // Shortages: inputs for every factory you own, and food.
  const shortages: Outlook['shortages'] = [];
  if (beforeDomestic) {
    for (const good of ['iron', 'fuel'] as const) {
      const need = factories * S.factory[good];
      if (stock[good] < need) shortages.push({ good, need, have: stock[good], why: `to run all ${factories} of your factories` });
    }
    if (stock.grain < S.food.demand) shortages.push({ good: 'grain', need: S.food.demand, have: stock.grain, why: 'to feed your people (1 capital per grain)' });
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
        ? `the market pays 1 capital for 2 grain`
        : `the market pays 1 capital for ${rules.market.sellLot[good]} ${good}`
      : good === 'grain'
        ? `the market pays 1 capital for 2 grain`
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

  return { provisional: lastPower(g, n), final: ownFinal(g, n), projectedIncome: { total, lines }, expectedStock: stock, shortages, opportunities: g.phase === 'FINAL' ? [] : ops };
}
