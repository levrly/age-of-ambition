/**
 * Three first-turn prompts for one seat (Milestone 2, Manus brief §5).
 *
 * Every prompt is a fixed rule over the seat's own Projection: its own stock and assets, the public starting
 * table and the rule numbers. A prompt never states a rival's stockpile, shortage or plans, and each one says
 * where its information comes from, so it can be checked (and so a later "intelligence" source can be added).
 */
import { NATION_IDS, type NationId, type Resource } from '../scenario/meridian-strait.v0_1.js';
import { S, withScenario } from '../scenario/active.js';
import { rulesFor } from '../scenario/rulesets.js';
import type { Projection } from './projection.js';

export type Source = 'your nation' | 'starting table' | 'rules';

export interface FirstMove {
  title: string;
  text: string;
  /** What it costs, in the game's own units. */
  cost: string;
  /** When it takes effect. */
  when: string;
  /** Where each fact came from. */
  sources: Source[];
  /** The screen where you act on it. */
  tab: 'trade' | 'harbors' | 'orders';
}

const PRODUCER: Record<Resource, 'farms' | 'mines' | 'wells'> = { grain: 'farms', iron: 'mines', fuel: 'wells' };
const name = (n: NationId) => S.nations[n].name;
const list = (xs: NationId[]) => (xs.length <= 1 ? xs.map(name).join('') : `${xs.slice(0, -1).map(name).join(', ')} and ${name(xs[xs.length - 1]!)}`);

function firstMoves_(p: Projection): FirstMove[] {
  const me = p.me;
  if (!me) return [];
  const rules = rulesFor(p.scenarioVersion);
  const out: FirstMove[] = [];
  const stock = me.inventory;
  const factories = me.assets.factory;
  const run = `a factory turns ${S.factory.iron} iron + ${S.factory.fuel} fuel into ${S.factory.capital} capital`;

  // Economic prompts, most pressing first; the harbor prompt always comes last.
  // 1. Factory inputs you lack, or your first factory.
  if (factories > 0) {
    const missing = (['iron', 'fuel'] as const).map((g) => ({ g, n: factories * S.factory[g] - stock[g] })).filter((x) => x.n > 0);
    if (missing.length) {
      const goods = missing.map((x) => `${x.n} ${x.g}`).join(' and ');
      const from = missing.map((x) => {
        const ps = NATION_IDS.filter((y) => y !== me.id && S.nations[y][PRODUCER[x.g]] > 0);
        return ps.length ? `${list(ps)} produce${ps.length === 1 ? 's' : ''} ${x.g}.` : '';
      });
      out.push({
        title: `Get ${goods} so your factor${factories === 1 ? 'y runs' : 'ies run'}`,
        text: `You have ${factories} factor${factories === 1 ? 'y' : 'ies'}; ${run}. ${from.filter(Boolean).join(' ')} Offer them something in return.`,
        cost: rules.market
          ? `What you agree in the trade. For comparison, the outside market sells ${missing.map((x) => `${x.g} at ${rules.market!.buyPrice[x.g]}`).join(' and ')} capital a unit.`
          : 'What you agree in the trade.',
        when: "A locked trade is delivered when Negotiate ends, in time for this round's factories.",
        sources: ['your nation', 'starting table', 'rules'],
        tab: 'trade',
      });
    }
  } else {
    const c = S.investments.factory;
    const short = [stock.capital < c.capital ? `${c.capital - stock.capital} capital` : '', stock.iron < c.iron ? `${c.iron - stock.iron} iron` : ''].filter(Boolean);
    out.push({
      title: 'Build your first factory',
      text: `You have no factory, so your goods earn little on their own: ${run}. You have ${stock.capital} capital and ${stock.iron} iron${short.length ? `, so you are short of ${short.join(' and ')}` : ''}.`,
      cost: `${c.capital} capital + ${c.iron} iron.`,
      when: 'Order it in the Orders phase. It runs from next round.',
      sources: ['your nation', 'rules'],
      tab: 'orders',
    });
  }

  // 2. Food.
  if (stock.grain < S.food.demand) {
    const from = NATION_IDS.filter((y) => y !== me.id && S.nations[y].farms > 0);
    out.push({
      title: `Get ${S.food.demand - stock.grain} grain to feed your people`,
      text: `Your people eat ${S.food.demand} grain a round and you have ${stock.grain}. Each grain you are short costs ${S.food.capitalPerGrain} capital of income. ${from.length ? `${list(from)} ${from.length === 1 ? 'has' : 'have'} farms.` : ''}`,
      cost: rules.market ? `What you agree in the trade. For comparison, the outside market sells grain at ${rules.market.buyPrice.grain} capital.` : 'What you agree in the trade.',
      when: 'Food is counted in the Orders phase, after trades are delivered.',
      sources: ['your nation', 'starting table', 'rules'],
      tab: 'trade',
    });
  }

  // 3. Your spare goods: who is likely to want them, from the starting table.
  // Without a factory, keep the iron for building the first one (prompt 1).
  const keep = (g: Resource) => (g === 'grain' ? S.food.demand : factories > 0 ? factories * S.factory[g] : g === 'iron' ? S.investments.factory.iron : 0);
  const spare = (['fuel', 'iron', 'grain'] as const).map((g) => ({ g, n: stock[g] - keep(g) })).filter((x) => x.n > 0);
  const best = spare.sort((a, b) => b.n - a.n)[0];
  if (best) {
    const buyers = NATION_IDS.filter((x) => x !== me.id && S.nations[x][PRODUCER[best.g]] === 0 && (best.g === 'grain' || S.nations[x].factories > 0));
    const one = buyers.length === 1;
    const marketLine = best.g === 'grain' ? `${S.grainMarket.capitalPerSale} capital for ${S.grainMarket.grainPerSale} grain` : rules.market ? `${rules.market.lotPrice} capital for ${rules.market.sellLot[best.g]} ${best.g}` : '';
    out.push({
      title: `Sell your ${best.n} spare ${best.g}`,
      text: `After ${best.g === 'grain' ? 'feeding your people' : factories > 0 ? 'your own factories' : best.g === 'iron' ? 'keeping iron for a factory' : 'your own needs'}, you have ${best.n} ${best.g} to spare. ${buyers.length ? `${list(buyers)} produce${one ? 's' : ''} no ${best.g}${best.g === 'grain' ? '' : ` but run${one ? 's' : ''} factories`}, so ${one ? 'it is a likely buyer' : 'they are likely buyers'}.` : ''}`,
      cost: marketLine ? `Nothing. For comparison, the outside market pays ${marketLine}.` : 'Nothing.',
      when: 'Delivered when Negotiate ends; you are paid at the same time.',
      sources: ['your nation', 'starting table', 'rules'],
      tab: 'trade',
    });
  }

  const economic = out.splice(0, 2);
  // 3. Harbors: the biggest part of the score, and only rounds 4 and 5 count.
  const [ra, rb] = S.scoring.sustainedRounds as [number, number];
  const sec = S.tiers.SECURED;
  out.push({
    title: `Plan your harbor rights for rounds ${ra} and ${rb}`,
    text: `Harbors are worth up to ${S.scoring.harborCap} points each (${2 * S.scoring.harborCap} for both), the largest part of the score, but only rounds ${ra} and ${rb} count. A right bought in a round is active for the next ${sec.term}: buy in round ${ra - 1} to cover both scored rounds.`,
    cost: `Secured access: ${sec.price} capital. Concessions are bid for, from ${S.tiers.PREFERENTIAL.minBid} capital.`,
    when: `Bought now, a right is active in rounds ${p.round + 1} and ${p.round + sec.term}, which score nothing. Keep capital for round ${ra - 1}.`,
    sources: ['rules'],
    tab: 'harbors',
  });

  return [...economic, ...out];
}


/** firstMoves, run under the scenario of the game's ruleset. */
export function firstMoves(...args: Parameters<typeof firstMoves_>): ReturnType<typeof firstMoves_> {
  return withScenario(args[0].scenarioVersion, () => firstMoves_(...args));
}
