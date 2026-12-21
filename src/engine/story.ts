/**
 * The story of the game, for the final reveal and the debrief: who traded with whom, who clashed, the turning
 * points and each nation's income round by round. Built only from the finished game. It changes no state and
 * no score, so replays and fingerprints are unaffected. Losing bids and private trades are revealed here on
 * purpose: by FINAL every secret is open (the objectives are revealed at the same moment).
 */
import { S, withScenario } from '../scenario/active.js';
import type { Game, GameEvent, HarborId, NationId, Stock } from './types.js';
import { NATION_IDS } from './util.js';

export interface StoryRound {
  round: number;
  income: Record<NationId, number>;
  standings: Record<NationId, 'HIGH' | 'MIDDLE' | 'LOW'> | null;
  moments: string[];
}

export interface StoryPair {
  a: NationId;
  b: NationId;
  trades: number;
  units: number;
}

export interface StoryHighlight {
  title: string;
  text: string;
}

export interface GameStory {
  rounds: StoryRound[];
  /** Pairs that completed at least one trade, busiest first. */
  partners: StoryPair[];
  /** Pairs that never completed a trade. */
  strangers: [NationId, NationId][];
  rivalries: string[];
  highlights: StoryHighlight[];
}

const short = (n: NationId | string): string => (n in S.nations ? S.nations[n as NationId].name.split(' ')[0]! : 'the neutral garrison');
const harbor = (h: unknown): string => S.harbors[h as HarborId]?.name ?? String(h);
const one = (x: number) => String(Math.round(x * 10) / 10);

function goods(s: Partial<Stock> | undefined): string {
  const parts = (['capital', 'grain', 'iron', 'fuel'] as const).filter((k) => (s?.[k] ?? 0) > 0).map((k) => `${s![k]} ${k}`);
  return parts.length ? parts.join(' and ') : 'nothing';
}

function units(s: Partial<Stock> | undefined): number {
  return (s?.grain ?? 0) + (s?.iron ?? 0) + (s?.fuel ?? 0) + (s?.capital ?? 0);
}

function pairKey(a: NationId, b: NationId): [NationId, NationId] {
  return NATION_IDS.indexOf(a) < NATION_IDS.indexOf(b) ? [a, b] : [b, a];
}

/** One public event as a sentence of the story, or null for events the story doesn't tell. */
export function momentText(e: GameEvent): string | null {
  const d = e.data;
  switch (e.type) {
    case 'TRADE_SETTLED': {
      const [a, b] = d['parties'] as [NationId, NationId];
      const out = d['outbound'] as Partial<Record<NationId, Partial<Stock>>>;
      return `${short(a)} and ${short(b)} traded: ${short(a)} sent ${goods(out[a])}, ${short(b)} sent ${goods(out[b])}.`;
    }
    case 'CONCESSION_WON':
      return `${short(d['nation'] as NationId)} won the ${String(d['tier']).toLowerCase()} concession at ${harbor(d['harbor'])} for ${String(d['amount'])} capital.`;
    case 'ACCESS_GRANTED':
      return `${short(d['nation'] as NationId)} bought ${String(d['tier']).toLowerCase()} access at ${harbor(d['harbor'])}.`;
    case 'HARBOR_CAPTURED':
      return `${short(d['by'] as NationId)} captured ${harbor(d['harbor'])} from ${short(d['from'] as string)}.`;
    case 'ATTACK_REPELLED':
      return `${short(d['by'] as NationId)} attacked ${harbor(d['harbor'])} and was driven off by ${short(d['defender'] as string)}.`;
    case 'HARBOR_REVERTED':
      return `${short(d['from'] as NationId)} lost its hold on ${harbor(d['harbor'])} (${String(d['reason'])}); the harbor is independent again.`;
    case 'HARBOR_RECOVERED':
      return `${harbor(d['harbor'])} recovered from the fighting.`;
    case 'RAID_DECLARED':
      return `${short(d['nation'] as NationId)} declared a raid on ${short(d['target'] as NationId)}'s shipping past ${harbor(d['harbor'])}, for round ${String(d['round'])}.`;
    case 'SHIPMENT_CAPTURED':
      return `${short(d['raider'] as NationId)} raiders off ${harbor(d['harbor'])} seized ${goods(d['goods'] as Partial<Stock>)} that ${short(d['from'] as NationId)} was shipping to ${short(d['to'] as NationId)} (raid ${String(d['raidStrength'])} against escort ${String(d['escortStrength'])}).`;
    case 'SHIPMENT_SUNK':
      return `${goods(d['goods'] as Partial<Stock>)} from ${short(d['from'] as NationId)} to ${short(d['to'] as NationId)} went down off ${harbor(d['harbor'])}: raid and escort were evenly matched (${String(d['raidStrength'])} each).`;
    case 'RAID_REPELLED':
      return `${short(d['from'] as NationId)}'s escorts drove off ${short(d['raider'] as NationId)} raiders near ${harbor(d['harbor'])} (escort ${String(d['escortStrength'])} against raid ${String(d['raidStrength'])}).`;
    case 'ASSETS_ACTIVATED':
      return e.visibility.scope === 'PUBLIC' ? `${short(d['nation'] as NationId)} opened ${(d['kinds'] as string[]).map((k) => `a new ${k === 'well' ? 'oil well' : k === 'mine' ? 'iron mine' : k}`).join(', ')}.` : null;
    default:
      return null;
  }
}

function buildStory_(g: Game): GameStory {
  const zero = () => Object.fromEntries(NATION_IDS.map((n) => [n, 0])) as Record<NationId, number>;

  const rounds: StoryRound[] = g.history.map((h) => {
    const income = zero();
    for (const n of NATION_IDS) income[n] = h.nations[n].netOperatingIncome;
    return { round: h.round, income, standings: h.standings ?? null, moments: [] };
  });
  for (const e of g.events) {
    const text = momentText(e);
    const r = rounds.find((x) => x.round === e.round);
    if (text && r) r.moments.push(text);
  }

  // Partners: settled trades by pair.
  const pairs = new Map<string, StoryPair>();
  for (let i = 0; i < NATION_IDS.length; i++)
    for (let j = i + 1; j < NATION_IDS.length; j++) pairs.set(`${NATION_IDS[i]}|${NATION_IDS[j]}`, { a: NATION_IDS[i]!, b: NATION_IDS[j]!, trades: 0, units: 0 });
  let biggest: { e: GameEvent; units: number } | null = null;
  const tradesBy = zero();
  for (const e of g.events.filter((x) => x.type === 'TRADE_SETTLED')) {
    const [a, b] = pairKey(...(e.data['parties'] as [NationId, NationId]));
    const out = e.data['outbound'] as Partial<Record<NationId, Partial<Stock>>>;
    const u = units(out[a]) + units(out[b]);
    const p = pairs.get(`${a}|${b}`)!;
    p.trades++;
    p.units += u;
    tradesBy[a]++;
    tradesBy[b]++;
    if (!biggest || u > biggest.units) biggest = { e, units: u };
  }
  const all = [...pairs.values()];
  const partners = all.filter((p) => p.trades > 0).sort((x, y) => y.trades - x.trades || y.units - x.units);
  const strangers = all.filter((p) => p.trades === 0).map((p) => [p.a, p.b] as [NationId, NationId]);

  // Rivalries: attacks on a nation, and outbid at a harbor.
  const rivalries: string[] = [];
  for (const e of g.events) {
    const d = e.data;
    if ((e.type === 'HARBOR_CAPTURED' && d['from'] !== 'NEUTRAL') || (e.type === 'ATTACK_REPELLED' && d['defender'] !== 'NEUTRAL')) {
      const victim = (e.type === 'HARBOR_CAPTURED' ? d['from'] : d['defender']) as NationId;
      const how = e.type === 'HARBOR_CAPTURED' ? 'took it' : 'was driven off';
      rivalries.push(`${short(d['by'] as NationId)} attacked ${short(victim)} at ${harbor(d['harbor'])} in round ${e.round} and ${how}.`);
    }
    if (e.type === 'BID_LOST') {
      const loser = (e.visibility.scope === 'PRIVATE' ? e.visibility.to[0] : undefined) as NationId | undefined;
      const win = g.events.find((x) => x.type === 'CONCESSION_WON' && x.round === e.round && x.data['harbor'] === d['harbor']);
      if (loser && win)
        rivalries.push(
          `${short(win.data['nation'] as NationId)} outbid ${short(loser)} for the concession at ${harbor(d['harbor'])} in round ${e.round} (${String(win.data['amount'])} against ${String(d['amount'])}).`,
        );
    }
  }

  // Highlights.
  const highlights: StoryHighlight[] = [];
  const res = g.result;
  if (res) {
    const [first, second] = res.ranking;
    const top = res.scores[first!].total;
    const gap = second ? top - res.scores[second].total : 0;
    if (res.winners.length > 1) highlights.push({ title: 'Dead heat', text: `${res.winners.map(short).join(' and ')} finished level on ${one(top)}.` });
    else if (second && gap < 3) highlights.push({ title: 'Photo finish', text: `${short(first!)} beat ${short(second)} by ${one(gap)} point${gap === 1 ? '' : 's'}.` });
    else if (second) highlights.push({ title: 'Clear winner', text: `${short(first!)} finished ${one(gap)} points ahead of ${short(second)}.` });

    // Comebacks and falls: from the broad standings to the final rank.
    const labelled = rounds.filter((r) => r.standings);
    const last = res.ranking.length;
    const turns: StoryHighlight[] = [];
    for (const n of NATION_IDS) {
      const rank = res.scores[n].rank;
      const low = labelled.find((r) => r.standings![n] === 'LOW');
      const high = labelled.find((r) => r.standings![n] === 'HIGH');
      if (low && rank === 1) turns.unshift({ title: 'Comeback', text: `${short(n)} was in the low group after round ${low.round} and won.` });
      else if (high && rank === last) turns.push({ title: 'Hard fall', text: `${short(n)} was in the high group after round ${high.round} and finished last.` });
    }
    highlights.push(...turns);
  }
  const busiest = NATION_IDS.reduce((a, b) => (tradesBy[b] > tradesBy[a] ? b : a));
  if (tradesBy[busiest] > 0) highlights.push({ title: 'Busiest trader', text: `${short(busiest)} completed ${tradesBy[busiest]} trade${tradesBy[busiest] === 1 ? '' : 's'}.` });
  if (biggest) {
    const [a, b] = biggest.e.data['parties'] as [NationId, NationId];
    const out = biggest.e.data['outbound'] as Partial<Record<NationId, Partial<Stock>>>;
    highlights.push({ title: 'Biggest deal', text: `Round ${biggest.e.round}: ${short(a)} sent ${goods(out[a])} for ${short(b)}'s ${goods(out[b])}.` });
  }
  if (!partners.length) highlights.push({ title: 'Nobody traded', text: 'No trade between nations was completed all game.' });

  const marketUnits = zero();
  for (const h of g.history) for (const n of NATION_IDS) {
    const m = h.nations[n].ledger.market;
    if (m) marketUnits[n] += m.bought.grain + m.bought.iron + m.bought.fuel;
  }
  const shopper = NATION_IDS.reduce((a, b) => (marketUnits[b] > marketUnits[a] ? b : a));
  if (marketUnits[shopper] > 0) highlights.push({ title: 'Best market customer', text: `${short(shopper)} bought ${marketUnits[shopper]} ${marketUnits[shopper] === 1 ? 'unit' : 'units'} from the outside market.` });

  // Tied attacks cancel out (ATTACK_NOT_SELECTED) but are still attacks: the game was not peaceful.
  const firstShot = g.events.find((e) => e.type === 'HARBOR_CAPTURED' || e.type === 'ATTACK_REPELLED' || e.type === 'ATTACK_NOT_SELECTED');
  if (firstShot) highlights.push({ title: 'First shot', text: `${short((firstShot.data['by'] ?? firstShot.data['nation']) as NationId)} attacked ${harbor(firstShot.data['harbor'])} in round ${firstShot.round}.` });
  else highlights.push({ title: 'Peace held', text: 'Nobody attacked a harbor all game.' });

  return { rounds, partners, strangers, rivalries, highlights };
}


/** buildStory, run under the scenario of the game's ruleset. */
export function buildStory(...args: Parameters<typeof buildStory_>): ReturnType<typeof buildStory_> {
  return withScenario(args[0].scenarioVersion, () => buildStory_(...args));
}
