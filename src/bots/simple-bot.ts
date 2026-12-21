/**
 * Simple computer-controlled player (design note 4).
 *
 * A bot sees exactly what a human in the same seat sees: its own Projection (its own state, public
 * facts, its own trades) and the public scenario table. It never reads the Game. Everything it does is
 * an ordinary command that the engine validates under the same rules as a human's. It is meant to fill
 * empty seats and to drive automated campaigns that look for dead ends, not to play well.
 */
import { feePaid, feeTransfers, goodsUnits } from '../engine/util.js';
import { type NationId, type Resource } from '../scenario/meridian-strait.v0_1.js';
import { S, withScenario } from '../scenario/active.js';
import { rulesFor } from '../scenario/rulesets.js';
import type { Projection } from '../engine/projection.js';
import type { CommandBody, GroupAssignment, InvestmentOrders, MarketOffer, MilitaryOrders, ProposeTradePayload, Stock, Trade } from '../engine/types.js';

export interface Personality {
  /** 0..1: how readily the bot builds groups and attacks harbors. */
  aggression: number;
  /** Capital the bot offers (or asks) per unit of a factory input in a trade. Below the market price. */
  unitPrice: 1 | 2;
  /** 0..1: how readily the bot buys harbor access. */
  harborAppetite: number;
  /**
   * Competitive level (decision S1, Milestone 2). Absent for Steady, whose decisions are unchanged. It changes only
   * how the bot chooses among legal moves, never a rule or what it can see:
   * - harbor rights timed for the scored rounds, bidding for concessions when it can afford them;
   * - a second task group early, and attacks on neutral or lightly held harbors in rounds 2-4 when it can pay;
   * - spare grain offered to nations without farms;
   * - trade prices nearer the outside market.
   */
  competitive?: true;
}

export type BotLevel = 'steady' | 'competitive';

export type BotStep = 'propose' | 'respond' | 'domestic' | 'orders';

export interface BotDecision {
  commands: CommandBody[];
  /** Why the bot declined each trade it declined (for campaign reports). */
  declines: { tradeId: string; reason: string }[];
}

const GOODS = ['grain', 'iron', 'fuel'] as const;
/** Capital is counted in units of this size (100 in v0.3): the bot's thresholds scale with it. */
const C = () => S.capitalUnit;
const NATIONS = ['IRON', 'MERIDIAN', 'CONTINENTAL', 'AZHAR'] as const;
const PRODUCER: Record<Resource, 'farms' | 'mines' | 'wells'> = { grain: 'farms', iron: 'mines', fuel: 'wells' };

/** Deterministic small PRNG (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function personalityFor(seed: number, nation: NationId, level: BotLevel = 'steady'): Personality {
  const r = rng(seed * 7919 + NATIONS.indexOf(nation) * 104729 + 1);
  const p: Personality = { aggression: Math.round(r() * 100) / 100, unitPrice: r() < 0.5 ? 1 : 2, harborAppetite: Math.round(r() * 100) / 100 };
  if (level === 'competitive') return { aggression: Math.max(0.7, p.aggression), unitPrice: 2, harborAppetite: 1, competitive: true };
  return p;
}

/** Whether the exclusive (concession) slot at a harbor is empty or expiring, from the public rights list. */
function slotOpen(p: Projection, h: Projection['harbors'][keyof Projection['harbors']]): boolean {
  return !h.rights.some((x) => S.tiers[x.tier].exclusive && (x.status === 'ACTIVE' || x.status === 'SCHEDULED') && x.endRound > p.round);
}

/** Competitive harbor request: only when the right would cover a scored round; the best tier it can afford. */
function competitiveHarbor(p: Projection, r: () => number): CommandBody | null {
  const m = me(p);
  const [ra, rb] = S.scoring.sustainedRounds as [number, number];
  const from = p.round + 1;
  if (from > rb || from + 1 < ra) return null; // would score nothing: keep the capital
  if (m.harborRequests.some((q) => q.status === 'STANDING')) return null;
  const covers = (h: (typeof p.harbors)[keyof typeof p.harbors]) =>
    h.rights.some((x) => x.holder === m.id && (x.status === 'ACTIVE' || x.status === 'SCHEDULED') && x.endRound >= rb);
  const open = Object.values(p.harbors).filter((h) => h.control === 'NEUTRAL' && !covers(h));
  if (!open.length) return null;
  const reserve = m.groups.length * S.military.homeUpkeep + 3 * C();
  const spend = m.available.capital - reserve;
  const h = open[Math.floor(r() * open.length)]!;
  if (slotOpen(p, h)) {
    for (const tier of ['PRIMARY', 'PREFERENTIAL'] as const) {
      const min = S.tiers[tier].minBid!;
      if (spend >= min) return { type: 'SUBMIT_HARBOR_REQUEST', payload: { harbor: h.id, tier, amount: Math.min(spend, min + C()) } };
    }
  }
  const held = h.rights.some((x) => x.holder === m.id && (x.status === 'ACTIVE' || x.status === 'SCHEDULED') && x.endRound >= p.round + 1 && S.tiers[x.tier].rank >= S.tiers.SECURED.rank);
  if (!held && spend >= S.tiers.SECURED.price!) return { type: 'SUBMIT_HARBOR_REQUEST', payload: { harbor: h.id, tier: 'SECURED', amount: S.tiers.SECURED.price! } };
  return null;
}

function me(p: Projection) {
  if (!p.me) throw new Error('A bot needs a seat projection');
  return p.me;
}

/** Stock once this round's agreed trades settle. */
function expected(p: Projection): Stock {
  const m = me(p);
  const s = { ...m.inventory };
  if (p.phase !== 'DIPLOMACY') return s;
  for (const t of m.trades) {
    if (t.status !== 'LOCKED' || !t.parties.includes(m.id)) continue;
    const other = t.parties[0] === m.id ? t.parties[1] : t.parties[0];
    for (const k of ['capital', ...GOODS] as const) s[k] += (t.outbound[other]![k] ?? 0) - (t.outbound[m.id]![k] ?? 0);
    s.capital -= feePaid(t, m.id);
    s.capital += feeTransfers(t).filter((x) => x.to === m.id).reduce((a, x) => a + x.amount, 0);
  }
  return s;
}

/** Units of each good the bot wants for next domestic step: factory inputs and food. */
function needs(p: Projection, s: Stock): Record<Resource, number> {
  const f = me(p).assets.factory;
  return {
    grain: Math.max(0, S.food.demand - s.grain),
    iron: Math.max(0, f * S.factory.iron - s.iron),
    fuel: Math.max(0, f * S.factory.fuel - s.fuel),
  };
}

/** What the bot will keep rather than sell: inputs for its factories, food, and iron for building. */
function keep(p: Projection, good: Resource): number {
  const f = me(p).assets.factory;
  if (good === 'grain') return S.food.demand + 2;
  if (good === 'iron') return f * S.factory.iron + S.investments.factory.iron + 1;
  return f * S.factory.fuel + 2;
}

/** Rough value of one unit to this bot, in capital. */
function unitValue(p: Projection, s: Stock, good: Resource): number {
  const n = needs(p, s);
  if (n[good] > 0) return good === 'grain' ? S.food.capitalPerGrain : 3 * C();
  if (good === 'iron' && s.iron < keep(p, 'iron')) return 1.5 * C();
  return (good === 'grain' ? 0.5 : 0.4) * C();
}

function tradeValue(p: Projection, t: Trade): { value: number; reason: string } {
  const m = me(p);
  const s = expected(p);
  const other = t.parties[0] === m.id ? t.parties[1] : t.parties[0];
  if (!t.parties.includes(m.id)) {
    // Asked to carry for others.
    if (m.shipping.available < t.units) return { value: -1, reason: 'no free shipping' };
    return { value: t.fee, reason: t.fee > 0 ? 'carrier fee' : 'carrying for free' }; // a non-party carrier is paid the whole fee
  }
  const give = t.outbound[m.id]!;
  const get = t.outbound[other]!;
  for (const k of ['capital', ...GOODS] as const) {
    if (give[k] > m.available[k]) return { value: -99, reason: `not enough ${k}` };
  }
  let v = get.capital - give.capital - feePaid(t, m.id) + feeTransfers(t).filter((x) => x.to === m.id).reduce((a, x) => a + x.amount, 0);
  for (const g of GOODS) {
    // Value each unit at the margin: the first fuel a dry factory gets is worth more than the fifth.
    for (let i = 0; i < get[g]; i++) v += unitValue(p, { ...s, [g]: s[g] + i }, g);
    for (let i = 1; i <= give[g]; i++) {
      const left = { ...s, [g]: s[g] - i };
      v -= g !== 'grain' && left[g] < keep(p, g) ? Math.max(2, unitValue(p, left, g)) : unitValue(p, left, g);
    }
  }
  return { value: v, reason: v < 0 ? 'terms not worth it' : 'worth it' };
}

function proposeTrades(p: Projection, pers: Personality, r: () => number, humansOrBots: readonly NationId[]): CommandBody[] {
  const m = me(p);
  const rules = rulesFor(p.scenarioVersion);
  const s = expected(p);
  const n = needs(p, s);
  if (pers.competitive) {
    // Fuel for an attack: each attacking group burns fuel, on top of what the factories need.
    const ready = m.groups.filter((g) => g.location === 'HOME').length >= S.neutralDefense + 1;
    if (ready && p.round >= 2 && p.round < S.rounds) n.fuel = Math.max(n.fuel, m.assets.factory * S.factory.fuel + (S.neutralDefense + 1) * S.military.fuelPerAttackingGroup - s.fuel);
  }
  const out: CommandBody[] = [];
  // v0.6: post the biggest spare good on the open market, at a little under the outside price.
  if (rules.openMarket && !m.offers.some((o) => o.by === m.id && o.status === 'OPEN')) {
    const good = GOODS.map((g) => [g, s[g] - keep(p, g)] as const).sort((a, b) => b[1] - a[1])[0]!;
    if (good[1] >= 2) {
      const qty = Math.min(good[1], 3);
      out.push({ type: 'POST_OFFER', payload: { give: { [good[0]]: qty }, want: { capital: qty * (good[0] === 'grain' ? 1.5 : 2) * C() } } });
    }
  }
  const open = m.trades.filter((t) => t.proposer === m.id && (t.status === 'PROPOSED' || t.status === 'LOCKED'));
  if (open.length >= 2) return out;
  const partners = (good: Resource) =>
    NATIONS.filter((x) => x !== m.id && humansOrBots.includes(x) && S.nations[x][PRODUCER[good]] > 0);
  const carrierFor = (cp: NationId, units: number): Partial<ProposeTradePayload> => {
    // v0.3: the proposing bot pays the standard carrier fee on its own offers.
    if (rules.carrierFee !== null) return units > 0 ? { fee: feeFor(units), feePayer: m.id } : {};
    if (rules.autoShipping) return {};
    if (m.shipping.available >= units) return { carrier: m.id };
    return { carrier: cp };
  };
  let cash = m.available.capital - 3 * C(); // keep something back for upkeep
  // v0.3: the standard carrier fee this bot pays on its own offers (0 under earlier rules).
  const feeFor = (units: number) => (rules.carrierFee ?? 0) * units;
  const canPayFee = (units: number) => rules.carrierFee === null || cash >= feeFor(units);
  // Buy what the factories lack.
  for (const good of ['fuel', 'iron'] as const) {
    if (n[good] <= 0 || out.length + open.length >= 2) continue;
    const from = partners(good);
    if (!from.length) continue;
    const cp = from[Math.floor(r() * from.length)]!;
    const qty = Math.min(n[good], 3);
    // Pay with a spare good the partner lacks, or with capital.
    const spare = GOODS.find((g) => g !== good && s[g] - keep(p, g) >= qty && S.nations[cp][PRODUCER[g]] === 0);
    if (spare && canPayFee(qty * 2)) {
      cash -= feeFor(qty * 2);
      out.push({ type: 'PROPOSE_TRADE', payload: { counterparty: cp, give: { [spare]: qty }, receive: { [good]: qty }, ...carrierFor(cp, qty * 2) } });
    } else if (!spare && cash >= qty * pers.unitPrice * C() + feeFor(qty)) {
      cash -= qty * pers.unitPrice * C() + feeFor(qty);
      out.push({ type: 'PROPOSE_TRADE', payload: { counterparty: cp, give: { capital: qty * pers.unitPrice * C() }, receive: { [good]: qty }, ...carrierFor(cp, qty) } });
    }
  }
  // Offer spare goods to nations that run factories.
  if (out.length + open.length < 2) {
    for (const good of ['fuel', 'iron'] as const) {
      const spare = s[good] - keep(p, good);
      if (spare < 2) continue;
      const buyers = NATIONS.filter((x) => x !== m.id && humansOrBots.includes(x) && S.nations[x].factories > 0 && S.nations[x][PRODUCER[good]] === 0);
      if (!buyers.length) continue;
      const cp = buyers[Math.floor(r() * buyers.length)]!;
      const qty = Math.min(spare, 3);
      if (!canPayFee(qty)) break;
      cash -= feeFor(qty);
      out.push({ type: 'PROPOSE_TRADE', payload: { counterparty: cp, give: { [good]: qty }, receive: { capital: qty * pers.unitPrice * C() }, ...carrierFor(cp, qty) } });
      break;
    }
  }
  if (pers.competitive) {
    // Spare grain to nations that grow none (public starting table).
    const spareGrain = s.grain - keep(p, 'grain');
    if (out.length + open.length < 2 && spareGrain >= 2) {
      const buyers = NATIONS.filter((x) => x !== m.id && humansOrBots.includes(x) && S.nations[x].farms === 0);
      const qty = Math.min(spareGrain, 3);
      if (buyers.length && canPayFee(qty)) {
        const cp = buyers[Math.floor(r() * buyers.length)]!;
        out.push({ type: 'PROPOSE_TRADE', payload: { counterparty: cp, give: { grain: qty }, receive: { capital: qty * C() }, ...carrierFor(cp, qty) } });
      }
    }
    const h = competitiveHarbor(p, r);
    if (h) out.push(h);
    return out;
  }
  // Harbor access for points.
  const holds = Object.values(p.harbors).some((h) => h.rights.some((x) => x.holder === m.id && (x.status === 'ACTIVE' || x.status === 'SCHEDULED') && x.endRound > p.round));
  if (!holds && p.round < S.rounds && r() < pers.harborAppetite && m.available.capital >= 9 * C() && !m.harborRequests.some((q) => q.status === 'STANDING')) {
    const neutral = Object.values(p.harbors).filter((h) => h.control === 'NEUTRAL');
    if (neutral.length) {
      const h = neutral[Math.floor(r() * neutral.length)]!;
      out.push({ type: 'SUBMIT_HARBOR_REQUEST', payload: { harbor: h.id, tier: 'SECURED', amount: S.tiers.SECURED.price! } });
    }
  }
  return out;
}

/** v0.6: an open offer seen as the trade it would make with this bot (the fee split half each). */
function offerAsTrade(p: Projection, o: MarketOffer): Trade {
  const units = goodsUnits(o.give) + goodsUnits(o.want);
  const fee = (rulesFor(p.scenarioVersion).carrierFee ?? 0) * units;
  const m = me(p).id;
  return {
    id: o.id, round: o.round, proposer: o.by, parties: [o.by, m], outbound: { [o.by]: o.give, [m]: o.want },
    carrier: null, fee, feePayer: fee > 0 ? 'SPLIT' : null, units, approvals: [o.by], requiredApprovers: [o.by, m],
    cancelVotes: [], status: 'PROPOSED', lockedSeq: null, autoShip: true,
  };
}

function respond(p: Projection): BotDecision {
  const m = me(p);
  const d: BotDecision = { commands: [], declines: [] };
  // v0.6: take at most one open offer a pass, when it is clearly worth it.
  const best = m.offers
    .filter((o) => o.status === 'OPEN' && o.by !== m.id)
    .map((o) => ({ o, v: tradeValue(p, offerAsTrade(p, o)).value }))
    .filter((x) => x.v > 0.5 * C())
    .sort((a, b) => b.v - a.v)[0];
  if (best) d.commands.push({ type: 'TAKE_OFFER', payload: { offerId: best.o.id } });
  for (const t of m.trades) {
    if (t.status !== 'PROPOSED' || !t.requiredApprovers.includes(m.id) || t.approvals.includes(m.id)) continue;
    const { value, reason } = tradeValue(p, t);
    if (value >= 0) d.commands.push({ type: 'ACCEPT_TRADE', payload: { tradeId: t.id } });
    else {
      d.commands.push({ type: 'DECLINE_TRADE', payload: { tradeId: t.id } });
      d.declines.push({ tradeId: t.id, reason });
    }
  }
  return d;
}

function domestic(p: Projection): CommandBody {
  const m = me(p);
  const rules = rulesFor(p.scenarioVersion);
  const s = { ...m.inventory };
  const f = m.assets.factory;
  const upkeepReserve = m.groups.length * S.military.foreignUpkeep + 2 * C();
  const marketBuy = { grain: 0, iron: 0, fuel: 0 };
  let cash = s.capital;
  if (rules.market) {
    const price = rules.market.buyPrice;
    // Fill factories: always when only one input is missing (+2), and when both are missing if rich.
    for (let i = 0; i < f; i++) {
      const iron = s.iron + marketBuy.iron - i;
      const fuel = s.fuel + marketBuy.fuel - i;
      const needI = iron >= 1 ? 0 : 1;
      const needF = fuel >= 1 ? 0 : 1;
      const cost = needI * price.iron + needF * price.fuel;
      if (cost === 0) continue;
      // One missing input: +2 capital. Both: -1 capital but +4 points of used infrastructure, worth it in scored rounds.
      const scored = (S.scoring.sustainedRounds as readonly number[]).includes(p.round);
      const worth = needI + needF === 1 || scored || cash - cost >= 12 * C();
      if (!worth || cash - cost < upkeepReserve) break;
      marketBuy.iron += needI;
      marketBuy.fuel += needF;
      cash -= cost;
    }
  }
  const iron = s.iron + marketBuy.iron;
  const fuel = s.fuel + marketBuy.fuel;
  const runs = Math.min(f, iron, fuel);
  const grainSurplus = s.grain - Math.min(S.food.demand, s.grain) - 2;
  const grainPairsToSell = Math.max(0, Math.floor(grainSurplus / 2));
  const body: CommandBody = { type: 'SUBMIT_DOMESTIC_ORDERS', payload: { factoriesToRun: runs, grainPairsToSell } };
  if (rules.market) {
    const lot = rules.market.sellLot;
    const sellIron = Math.max(0, Math.floor((iron - runs - keep(p, 'iron') - 3) / lot.iron));
    const sellFuel = Math.max(0, Math.floor((fuel - runs - keep(p, 'fuel') - 3) / lot.fuel));
    body.payload.marketBuy = marketBuy;
    body.payload.marketSellLots = { iron: sellIron, fuel: sellFuel };
  }
  return body;
}

function orders(p: Projection, pers: Personality, r: () => number): CommandBody[] {
  const m = me(p);
  const out: CommandBody[] = [];
  const av = { ...m.available };
  const last = p.round >= S.rounds;
  // Military.
  const assignments: Record<string, GroupAssignment> = {};
  const active = m.groups.filter((g) => g.upkeepPaidRound === p.round);
  const home = active.filter((g) => g.location === 'HOME');
  const abroad = active.filter((g) => g.location !== 'HOME');
  const upkeepNext = home.length * S.military.homeUpkeep + abroad.length * S.military.foreignUpkeep;
  if (abroad.length && av.capital < upkeepNext + 2 * C()) for (const g of abroad) assignments[g.id] = 'WITHDRAW';
  const need = S.neutralDefense + 1;
  const attackRoll = pers.competitive ? p.round <= S.rounds - 1 : r() < pers.aggression;
  if (!last && p.round >= 2 && attackRoll && home.length >= need && av.fuel >= need && av.capital >= 8 * C()) {
    const targets = Object.values(p.harbors).filter((h) => h.control === 'NEUTRAL' || (h.control !== m.id && p.nations[h.control].groups[h.id] < need));
    if (targets.length) {
      const h = targets[Math.floor(r() * targets.length)]!;
      for (const g of home.slice(0, need)) assignments[g.id] = { attack: h.id };
      av.fuel -= need * S.military.fuelPerAttackingGroup;
    }
  }
  // v0.5: from a harbor it holds (and keeps a group at), raid the strongest rival's shipping next round.
  let raid: MilitaryOrders['raid'] = null;
  if (rulesFor(p.scenarioVersion).seaRaids && !last && (pers.competitive || r() < pers.aggression)) {
    const held = Object.values(p.harbors).find((h) => h.control === m.id && m.groups.some((g) => g.location === h.id && assignments[g.id] !== 'WITHDRAW'));
    if (held) {
      const standing = p.standings.at(-1)?.labels;
      const rank = (n: NationId) => (standing?.[n] === 'HIGH' ? 100 : standing?.[n] === 'MIDDLE' ? 50 : 0) + S.nations[n].mines + S.nations[n].wells + S.nations[n].farms;
      const target = NATIONS.filter((n) => n !== m.id).sort((a, b) => rank(b) - rank(a))[0]!;
      raid = { harbor: held.id, target };
    }
  }
  if (Object.keys(assignments).length || raid) out.push({ type: 'SUBMIT_MILITARY_ORDERS', payload: { assignments, ...(raid ? { raid } : {}) } });
  // Investment: one build a round, never in the last round (it would never activate).
  if (!last) {
    const reserve = upkeepNext + 3 * C();
    const can = (k: keyof typeof S.investments) => av.capital - S.investments[k].capital >= reserve && av.iron >= S.investments[k].iron;
    const producesInput = S.nations[m.id].mines + S.nations[m.id].wells > 0;
    let pick: keyof typeof S.investments | null = null;
    if (pers.competitive && m.assets.factory === 0 && can('factory')) pick = 'factory';
    else if (pers.competitive && m.groups.length < need && p.round <= 3 && can('group')) pick = 'group';
    else if (pers.competitive && producesInput && m.assets.factory < 2 && can('factory')) pick = 'factory';
    else if (pers.aggression > 0.6 && m.groups.length < 3 && can('group')) pick = 'group';
    else if (producesInput && m.assets.factory < 2 && can('factory')) pick = 'factory';
    else if (m.canBuild.well && can('well')) pick = 'well';
    else if (m.canBuild.mine && can('mine')) pick = 'mine';
    else if (m.assets.factory > 0 && can('factory') && m.assets.factory < 3) pick = 'factory';
    else if (can('farm') && S.nations[m.id].farms === 0) pick = 'farm';
    if (pick) {
      const inv: InvestmentOrders = { builds: { [pick]: 1 }, restorations: [] };
      out.push({ type: 'SUBMIT_INVESTMENT_ORDERS', payload: inv });
    }
  }
  return out;
}

/** v0.5: when a raid on its shipping is announced for this round, escort with one group more than the raiders, as far as groups and fuel allow. */
function escorts(p: Projection): CommandBody[] {
  if (!rulesFor(p.scenarioVersion).seaRaids) return [];
  const m = me(p);
  const threat = p.events.filter((e) => e.type === 'RAID_DECLARED' && e.data['round'] === p.round && e.data['target'] === m.id).reduce((a, e) => Math.max(a, Number(e.data['strength'])), 0);
  if (!threat) return [];
  const home = m.groups.filter((g) => g.location === 'HOME').length;
  const n = Math.min(home, Math.ceil((threat + 1) / S.military.strengthPerGroup), Math.floor(m.available.fuel / S.military.fuelPerAttackingGroup));
  return n > 0 ? [{ type: 'SET_ESCORTS', payload: { groups: n } }] : [];
}

/**
 * The bot's commands for one step of the current phase.
 * `players` lists the nations that are in the game (human or bot), so a bot never trades with an empty seat.
 */
function botDecide_(p: Projection, step: BotStep, pers: Personality, seed: number, players: readonly NationId[] = NATIONS): BotDecision {
  const r = rng(seed * 31 + p.round * 997 + NATIONS.indexOf(me(p).id) * 13 + step.length);
  switch (step) {
    case 'propose':
      return p.phase === 'DIPLOMACY' ? { commands: [...escorts(p), ...proposeTrades(p, pers, r, players)], declines: [] } : { commands: [], declines: [] };
    case 'respond':
      return p.phase === 'DIPLOMACY' ? respond(p) : { commands: [], declines: [] };
    case 'domestic':
      return p.phase === 'DOMESTIC' && !me(p).orders.domestic ? { commands: [domestic(p)], declines: [] } : { commands: [], declines: [] };
    case 'orders':
      return p.phase === 'ORDERS' ? { commands: orders(p, pers, r), declines: [] } : { commands: [], declines: [] };
  }
}


/** botDecide, run under the scenario of the game's ruleset. */
export function botDecide(...args: Parameters<typeof botDecide_>): ReturnType<typeof botDecide_> {
  return withScenario(args[0].scenarioVersion, () => botDecide_(...args));
}
