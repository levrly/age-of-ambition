/**
 * World Analyst, tier 0 (docs/plans/2026-12-20-world-analyst-plan.md): scripted answers to the common questions,
 * from the seat's own view only (a Projection), the public starting table and the rules. No model is involved.
 *
 * Every answer lists its sources. With learning mode on, an answer may add one suggested move with its reasoning;
 * with it off, the Analyst gives facts only. Suggestions use the same information as the facts: nothing hidden.
 */
import { type HarborId, type Resource } from '../scenario/meridian-strait.v0_1.js';
import { S, withScenario } from '../scenario/active.js';
import { rulesFor } from '../scenario/rulesets.js';
import { producersOf } from './outlook.js';
import type { OwnNationView, Projection } from './projection.js';
import { momentText } from './story.js';
import type { GameEvent, NationId, Stock, Tier } from './types.js';

export type AnalystSource = 'your nation' | 'your ledger' | 'public board' | 'public events' | 'starting table' | 'rules';

export type ScriptedId = 'round' | 'short' | 'factories' | 'harbors' | 'attack' | 'happened';

export interface ScriptedAnswer {
  id: ScriptedId;
  question: string;
  lines: string[];
  /** Learning mode only: one suggested move and why. */
  suggestion: string | null;
  sources: AnalystSource[];
}

export const SCRIPTED_QUESTIONS: { id: ScriptedId; question: string }[] = [
  { id: 'round', question: 'Explain my last round' },
  { id: 'short', question: 'What am I short of?' },
  { id: 'factories', question: 'Can my factories run?' },
  { id: 'harbors', question: 'What are my harbor options?' },
  { id: 'attack', question: 'Can I attack a harbor?' },
  { id: 'happened', question: 'What happened last round?' },
];

const STOCK_KEYS = ['capital', 'grain', 'iron', 'fuel'] as const;
const SHORT = (n: NationId) => S.nations[n].name.split(' ')[0]!;
const HARBOR_IDS = Object.keys(S.harbors) as HarborId[];
const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function goods(s: Partial<Stock>, signed = false): string {
  const parts = STOCK_KEYS.filter((k) => (s[k] ?? 0) !== 0).map((k) => `${signed && s[k]! > 0 ? '+' : ''}${s[k]} ${k}`);
  return parts.length ? parts.join(', ') : 'no change';
}

// ---------------------------------------------------------------- timing and harbor options (shared with the board)

/**
 * Rounds a right bought this round covers, how many of them score, and what it adds to the final score: each harbor
 * scores the average of its points in the two scored rounds (F§9), so a right covering one of them is worth half.
 * `points` assumes no other right of yours at that harbor in those rounds.
 */
export function rightTiming(round: number, tier: Tier) {
  const from = round + 1;
  const to = Math.min(S.rounds, round + S.tiers[tier].term);
  const sustained = S.scoring.sustainedRounds as readonly number[];
  const scored = sustained.filter((r) => r >= from && r <= to).length;
  const points = (S.tiers[tier].score * scored) / sustained.length;
  if (from > S.rounds) return { text: 'Would start after the game ends: scores nothing.', scored: 0, points: 0 };
  const rounds = from === to ? `round ${from}` : `rounds ${from} and ${to}`;
  const worth = scored ? `worth ${points} points in the final score (${S.tiers[tier].score} in each scored round it covers, averaged over rounds ${sustained.join(' and ')})` : 'not a scored round: no points';
  return { text: `Active ${rounds}: ${worth}.`, scored, points };
}

export interface HarborOption {
  tier: Tier;
  /** Fixed price, or the minimum bid for a concession. */
  price: number;
  timing: string;
  scored: number;
  /** Final-score points if you hold no other right at this harbor in those rounds. */
  points: number;
  /** Why it can't be requested now, or null. */
  block: string | null;
}

/** The request options at one harbor for this seat, with the reason each is unavailable. */
function harborOptions_(p: Projection, h: HarborId): { options: HarborOption[]; standing: OwnNationView['harborRequests'][number] | null; capital: number } {
  const me = p.me;
  const hb = p.harbors[h];
  const occ = hb.control === 'NEUTRAL' ? null : hb.control;
  const live = hb.rights.filter((r) => r.status === 'ACTIVE' || r.status === 'SCHEDULED');
  const slotOpen = !hb.rights.some((r) => S.tiers[r.tier].exclusive && (r.status === 'ACTIVE' || r.status === 'SCHEDULED') && r.endRound > p.round);
  const standing = me?.harborRequests.find((q) => q.status === 'STANDING' && q.harbor === h && q.round === p.round) ?? null;
  // A new request replaces the standing one here (rule B15), so its reserved capital counts as free for the new one.
  const cap = (me?.available.capital ?? 0) + (standing?.amount ?? 0);
  const why = (tier: Tier, price: number): string | null => {
    if (!me) return 'Only players can request rights.';
    if (p.phase !== 'DIPLOMACY') return 'Rights are requested during Negotiate.';
    if (occ) return 'No new agreements while the harbor is occupied.';
    const held = live.find((r) => r.holder === me.id && r.endRound >= p.round + 1 && S.tiers[r.tier].rank >= S.tiers[tier].rank);
    if (held) return `You already hold ${held.tier.toLowerCase()} here through round ${held.endRound}.`;
    if (S.tiers[tier].exclusive && !slotOpen) return 'The concession is taken and not expiring.';
    if (cap < price) return `Needs ${price} free capital; you have ${cap}.`;
    if (standing && standing.tier === tier && (!S.tiers[tier].exclusive || standing.amount === price)) return 'This is your current request.';
    return null;
  };
  const options: HarborOption[] = (['ORDINARY', 'SECURED', 'PREFERENTIAL', 'PRIMARY'] as const).map((tier) => {
    const t = S.tiers[tier];
    const price = t.exclusive ? t.minBid! : t.price!;
    const timing = rightTiming(p.round, tier);
    return { tier, price, timing: timing.text, scored: timing.scored, points: timing.points, block: why(tier, price) };
  });
  return { options, standing, capital: cap };
}

export interface AttackCheck {
  harbor: HarborId;
  defense: number;
  groupsNeeded: number;
  fuelNeeded: number;
  block: string | null;
}

/** What an attack on a harbor needs, from the rules and public armies. */
function attackCheck_(p: Projection, h: HarborId): AttackCheck {
  const me = p.me;
  const hb = p.harbors[h];
  const occ = hb.control === 'NEUTRAL' ? null : hb.control;
  const defense = occ ? p.nations[occ].groups[h] * S.military.strengthPerGroup : S.neutralDefense;
  const groupsNeeded = Math.floor(defense / S.military.strengthPerGroup) + 1;
  const fuelNeeded = groupsNeeded * S.military.fuelPerAttackingGroup;
  const home = me ? me.groups.filter((g) => g.location === 'HOME').length : 0;
  const block = !me
    ? 'Only players can attack.'
    : occ === me.id
      ? 'You hold this harbor.'
      : home < groupsNeeded
        ? `Needs ${plural(groupsNeeded, 'task group')} at home (you have ${home}).`
        : me.available.fuel < fuelNeeded
          ? `Needs ${fuelNeeded} fuel (you have ${me.available.fuel}).`
          : null;
  return { harbor: h, defense, groupsNeeded, fuelNeeded, block };
}

// ---------------------------------------------------------------- the scripted answers

const LABEL: Record<string, string> = {
  PRODUCTION: 'Production',
  DOMESTIC_INCOME: 'Feeding your people and running factories',
  UPKEEP_SETTLED: 'Army upkeep',
  INVESTMENTS_PAID: 'Building',
  MARKET_BOUGHT: 'Bought at the market',
  MARKET_SOLD: 'Sold at the market',
  CONCESSION_WON: 'Harbor concession',
  ACCESS_GRANTED: 'Harbor access',
  RIGHT_REFUNDED: 'Harbor right refunded',
  OPERATION_FUEL_SPENT: 'Fuel for attacks',
  OCCUPATION_PAID: 'Holding a captured harbor',
  OCCUPATION_COMMERCE: 'Trade at a harbor you hold',
};

function eventLabel(e: GameEvent, me: NationId): string {
  if (e.type === 'TRADE_SETTLED') {
    const [a, b] = e.data['parties'] as [NationId, NationId];
    const other = a === me ? b : b === me ? a : null;
    return other ? `Trade with ${SHORT(other)}` : 'Carrying a trade';
  }
  return LABEL[e.type] ?? e.headline ?? e.type.toLowerCase().replace(/_/g, ' ');
}

/** The last finished round this seat has a record for, or null. */
export function lastFinishedRound(p: Projection): number | null {
  return p.me?.history.at(-1)?.round ?? null;
}

/**
 * Each change to this nation's stock in a finished round, grouped by cause, from the events this seat can see.
 * The changes add up exactly to the round's end stock minus its start (tested for every nation and round).
 */
function explainRound_(p: Projection, round: number) {
  const me = p.me!;
  const rec = me.history.find((x) => x.round === round);
  if (!rec) return null;
  const groups = new Map<string, Partial<Stock>>();
  for (const e of p.events) {
    if (e.round !== round) continue;
    for (const d of e.deltas) {
      if (d.nation !== me.id) continue;
      const label = eventLabel(e, me.id);
      const g = groups.get(label) ?? {};
      for (const k of STOCK_KEYS) if (d.stock[k]) g[k] = (g[k] ?? 0) + d.stock[k]!;
      groups.set(label, g);
    }
  }
  const items = [...groups].map(([label, change]) => ({ label, change })).filter((x) => STOCK_KEYS.some((k) => x.change[k]));
  const net = Object.fromEntries(STOCK_KEYS.map((k) => [k, rec.endStock[k] - rec.ledger.start[k]])) as unknown as Stock;
  return { round, start: rec.ledger.start, end: rec.endStock, items, net, income: rec.netOperatingIncome };
}

function scriptedAnswer_(p: Projection, id: ScriptedId, learning: boolean): ScriptedAnswer {
  const q = SCRIPTED_QUESTIONS.find((x) => x.id === id)!.question;
  const me = p.me;
  if (!me) return { id, question: q, lines: ['The Analyst answers for a seated player.'], suggestion: null, sources: [] };
  const rules = rulesFor(p.scenarioVersion);
  const market = rules.market;
  const opportunities = me.outlook?.opportunities ?? [];
  const out = (lines: string[], sources: AnalystSource[], suggestion: string | null = null): ScriptedAnswer => ({ id, question: q, lines, suggestion: learning ? suggestion : null, sources });

  switch (id) {
    case 'round': {
      const r = lastFinishedRound(p);
      const x = r === null ? null : explainRound(p, r);
      if (!x) return out(['No round has finished yet. After round 1, this explains every change to your stock.'], ['your ledger']);
      return out(
        [
          `Round ${x.round}: you started with ${goods(x.start)} and ended with ${goods(x.end)}.`,
          ...x.items.map((i) => `${i.label}: ${goods(i.change, true)}.`),
          `Net operating income ${x.income >= 0 ? '+' : ''}${x.income} capital (what the income score counts; building and harbor rights are paid separately).`,
        ],
        ['your ledger'],
        opportunities[0]?.text ?? null,
      );
    }
    case 'short': {
      const short = me.outlook?.shortages ?? [];
      if (!short.length) return out(['Nothing: after this round\'s agreed trades you have what your people and factories need.'], ['your nation', 'rules'], opportunities[0]?.text ?? null);
      const lines = short.map((s) => {
        const from = producersOf(s.good, me.id).map(SHORT);
        const buy = market ? ` The market sells ${s.good} at ${market.buyPrice[s.good]} capital each.` : '';
        return `${s.need - s.have} ${s.good} (need ${s.need}, have ${s.have}): ${s.why}. ${from.length ? `${list(from)} started with ${s.good} production.` : `No rival started with ${s.good} production.`}${buy}`;
      });
      const first = short[0]!;
      const sellers = producersOf(first.good, me.id).map(SHORT);
      return out(lines, ['your nation', 'starting table', 'rules'], sellers.length ? `Offer ${sellers[0]} a trade for ${first.need - first.have} ${first.good} now: a trade usually costs less than the market${market ? ` (${market.buyPrice[first.good]} capital each)` : ''}, and it is delivered when Negotiate ends.` : null);
    }
    case 'factories': {
      const f = me.assets.factory;
      const pending = me.pendingAssets.filter((a) => a.kind === 'factory').length;
      if (!f) {
        const c = S.investments.factory;
        return out(
          [`You have no factory${pending ? ` yet (${plural(pending, 'factory')} ready next round)` : ''}. A factory costs ${c.capital} capital and ${c.iron} iron, works from the next round, and turns ${S.factory.iron} iron and ${S.factory.fuel} fuel into ${S.factory.capital} capital each round.`],
          ['your nation', 'rules'],
          pending ? null : me.available.capital >= c.capital && me.available.iron >= c.iron ? `You can afford a factory now (${c.capital} capital, ${c.iron} iron). Order it in the Orders phase; it pays ${S.factory.capital} capital a round for each iron and fuel you feed it.` : null,
        );
      }
      const stock = me.outlook?.expectedStock ?? me.inventory;
      const runs = Math.min(f, Math.floor(stock.iron / S.factory.iron), Math.floor(stock.fuel / S.factory.fuel));
      const lines = [`You have ${plural(f, 'factory', 'factories')}. Each needs ${S.factory.iron} iron and ${S.factory.fuel} fuel to make ${S.factory.capital} capital.`, `After this round's agreed trades you will have ${stock.iron} iron and ${stock.fuel} fuel, enough to run ${runs} of ${f}.`];
      let suggestion: string | null = null;
      if (runs < f) {
        const missing = (['iron', 'fuel'] as const).filter((g) => stock[g] < f * S.factory[g]);
        for (const g of missing) {
          const need = f * S.factory[g] - stock[g];
          lines.push(`To run them all you need ${need} more ${g}.${market ? ` At the market that costs ${need * market.buyPrice[g]} capital.` : ''}`);
        }
        const g = missing[0]!;
        const price = market?.buyPrice[g];
        if (price !== undefined && price < S.factory.capital) suggestion = `Each extra factory run earns ${S.factory.capital} capital; buying its ${g} at the market costs ${price}, so even the market pays (+${S.factory.capital - price} each). A trade with ${producersOf(g, me.id).map(SHORT).join(' or ') || 'a rival'} may cost less.`;
      }
      return out(lines, ['your nation', 'rules'], suggestion);
    }
    case 'harbors': {
      const lines: string[] = [];
      let best: { h: HarborId; o: HarborOption } | null = null;
      for (const h of HARBOR_IDS) {
        const { options } = harborOptions(p, h);
        const open = options.filter((o) => !o.block);
        const hb = p.harbors[h];
        const held = hb.rights.filter((r) => r.status === 'ACTIVE' || r.status === 'SCHEDULED').map((r) => `${SHORT(r.holder)} ${r.tier.toLowerCase()} to round ${r.endRound}`);
        lines.push(`${hb.name}: ${hb.control === 'NEUTRAL' ? 'neutral' : `held by ${SHORT(hb.control)}`}${held.length ? `; rights: ${held.join(', ')}` : ''}.`);
        if (!open.length) lines.push(`  Nothing you can request now: ${options[0]!.block}`);
        else if (open.every((o) => !o.scored)) {
          const price = (t: Tier) => open.find((o) => o.tier === t)?.price;
          const parts = [price('ORDINARY') !== undefined && `ordinary ${price('ORDINARY')}`, price('SECURED') !== undefined && `secured ${price('SECURED')}`, price('PREFERENTIAL') !== undefined && `concession bids from ${price('PREFERENTIAL')} (primary from ${S.tiers.PRIMARY.minBid})`].filter(Boolean);
          lines.push(`  You can request ${parts.join(', ')} capital, but none of these reach a scored round.`);
        }
        for (const o of open) {
          if (open.every((x) => !x.scored)) break;
          lines.push(`  ${o.tier.charAt(0)}${o.tier.slice(1).toLowerCase()}: ${S.tiers[o.tier].exclusive ? `bid from ${o.price}` : `${o.price}`} capital. ${o.timing}`);
          // Suggest the best right you are sure to get: access tiers are granted to everyone who asks; bids can lose.
          if (o.scored && !S.tiers[o.tier].exclusive && (!best || o.points > best.o.points || (o.points === best.o.points && o.price < best.o.price))) best = { h, o };
        }
      }
      lines.push(`Harbor points count only in rounds ${S.scoring.sustainedRounds.join(' and ')}, up to ${S.scoring.harborCap} per harbor.`);
      const suggestion = best
        ? `${best.o.tier.charAt(0)}${best.o.tier.slice(1).toLowerCase()} access at ${p.harbors[best.h].name} for ${best.o.price} capital is worth ${best.o.points} points and is certain: access is granted to everyone who asks. A concession is worth more (${S.tiers.PREFERENTIAL.score} or ${S.tiers.PRIMARY.score} a scored round) but goes to the highest bid.`
        : p.round < 3 && p.phase === 'DIPLOMACY'
          ? 'Rights bought now expire before the scored rounds. Rights bought in round 3 cover both rounds 4 and 5, so save capital for then.'
          : null;
      return out(lines, ['public board', 'your nation', 'rules'], suggestion);
    }
    case 'attack': {
      const lines: string[] = [];
      let possible: AttackCheck | null = null;
      for (const h of HARBOR_IDS) {
        const a = attackCheck(p, h);
        lines.push(`${p.harbors[h].name}: defence ${a.defense}, so you need ${plural(a.groupsNeeded, 'task group')} and ${a.fuelNeeded} fuel. ${a.block ?? 'You can do this.'}`);
        if (!a.block && !possible) possible = a;
      }
      lines.push(`An attack is planned in the Orders phase and resolved at the end of the round. Groups abroad cost ${S.military.foreignUpkeep} capital each a round, and holding a captured harbor costs ${S.occupation.upkeep} capital a round.`);
      lines.push('Rivals may move groups in the same round, and their orders are private.');
      const suggestion = possible
        ? `An attack on ${p.harbors[possible.harbor].name} is within reach. Weigh it against peace: capturing cancels the harbor's agreements, damages it, and costs upkeep every round you hold it.`
        : null;
      return out(lines, ['public board', 'your nation', 'rules'], suggestion);
    }
    case 'happened': {
      const r = lastFinishedRound(p);
      if (r === null) return out(['No round has finished yet. Trades, harbor rights and any fighting will be listed here after round 1.'], ['public events'], opportunities[0]?.text ?? null);
      const moments = p.events.filter((e) => e.round === r && e.visibility.scope === 'PUBLIC').map(momentText).filter((x): x is string => !!x);
      return out(moments.length ? [`Round ${r}:`, ...moments] : [`Nothing public happened in round ${r}: no trades settled, no rights granted and no fighting.`], ['public events'], opportunities[0]?.text ?? null);
    }
  }
}


/** harborOptions, run under the scenario of the game's ruleset. */
export function harborOptions(...args: Parameters<typeof harborOptions_>): ReturnType<typeof harborOptions_> {
  return withScenario(args[0].scenarioVersion, () => harborOptions_(...args));
}

/** attackCheck, run under the scenario of the game's ruleset. */
export function attackCheck(...args: Parameters<typeof attackCheck_>): ReturnType<typeof attackCheck_> {
  return withScenario(args[0].scenarioVersion, () => attackCheck_(...args));
}

/** explainRound, run under the scenario of the game's ruleset. */
export function explainRound(...args: Parameters<typeof explainRound_>): ReturnType<typeof explainRound_> {
  return withScenario(args[0].scenarioVersion, () => explainRound_(...args));
}

/** scriptedAnswer, run under the scenario of the game's ruleset. */
export function scriptedAnswer(...args: Parameters<typeof scriptedAnswer_>): ReturnType<typeof scriptedAnswer_> {
  return withScenario(args[0].scenarioVersion, () => scriptedAnswer_(...args));
}
