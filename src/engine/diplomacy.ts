/** Phase 2, Diplomacy, trade and concession bids (F§4.2, F§5, F§7, D1–D3, B1–B3, B14, B15). */
import { S } from '../scenario/active.js';
import { rulesOf } from '../scenario/rulesets.js';
import { available, availableCapacity } from './reservations.js';
import type { Game, GameEvent, HarborId, MarketOffer, NationId, ProposeTradePayload, SeaOrders, Stock, Tier, Trade } from './types.js';
import { addInto, Ctx, fail, feePaid, feeTransfers, goodsUnits, HARBOR_IDS, lanesFor, isHarbor, isNation, NATION_IDS, PUBLIC, privateTo, requireNonNegInt, RESOURCES, toStock } from './util.js';

function findTrade(g: Game, id: string): Trade {
  const t = g.trades.find((x) => x.id === id);
  if (!t) fail('UNKNOWN_TRADE', `No trade ${id} this phase`);
  return t;
}

function tradeVisibility(t: Trade) {
  return privateTo(...t.requiredApprovers);
}

export function proposeTrade(ctx: Ctx, actor: NationId, p: ProposeTradePayload): void {
  const g = ctx.game;
  if (!isNation(p.counterparty)) fail('BAD_NATION', 'Unknown counterparty');
  if (p.counterparty === actor) fail('SELF_TRADE', 'A trade needs two different nations');
  const give = toStock(p.give);
  const receive = toStock(p.receive);
  const units = goodsUnits(give) + goodsUnits(receive);
  if (units === 0 && give.capital === 0 && receive.capital === 0) fail('EMPTY_TRADE', 'A trade must move something');
  const fee = requireNonNegInt(p.fee ?? 0, 'fee');
  const carrier = p.carrier ?? null;
  if (carrier !== null && !isNation(carrier)) fail('BAD_NATION', 'Unknown carrier');
  const autoShip = units > 0 && carrier === null;
  if (autoShip && !rulesOf(g).autoShipping) fail('NO_CARRIER', 'Every shipment of goods must name one carrier (F§5)');
  const feePayer = p.feePayer ?? null;
  const std = rulesOf(g).carrierFee;
  if (std !== null) {
    // v0.3: every shipment of goods pays at least the standard fee; one of the two parties pays it.
    if (units > 0) {
      if (fee < std * units) fail('FEE_TOO_LOW', `Shipping ${units} unit${units === 1 ? '' : 's'} costs at least ${std * units} capital (${std} a unit)`);
      if (feePayer === 'SPLIT') {
        if (!rulesOf(g).feeSplit) fail('BAD_FEE_PAYER', 'This ruleset has no split carrier fee');
      } else if (feePayer === null || (feePayer !== actor && feePayer !== p.counterparty)) fail('BAD_FEE_PAYER', 'The carrier fee is paid by one of the two parties');
    } else if (fee > 0 || feePayer !== null) {
      fail('FEE_WITHOUT_GOODS', 'Only a trade that ships goods pays a carrier fee');
    }
  } else if (fee > 0) {
    if (carrier === null) fail('FEE_WITHOUT_CARRIER', 'A carrier fee needs a carrier');
    if (feePayer === null || (feePayer !== actor && feePayer !== p.counterparty)) fail('BAD_FEE_PAYER', 'The fee is paid by one of the two parties (B14)');
    if (feePayer === carrier) fail('BAD_FEE_PAYER', 'The carrier cannot pay its own fee');
  } else if (feePayer !== null) {
    fail('BAD_FEE_PAYER', 'feePayer given without a fee');
  }
  const parties: [NationId, NationId] = [actor, p.counterparty];
  const required = [...parties];
  if (carrier !== null && !parties.includes(carrier)) required.push(carrier);

  const t: Trade = {
    id: `T${g.round}-${++g.counters.trade}`,
    round: g.round,
    proposer: actor,
    parties,
    outbound: { [actor]: give, [p.counterparty]: receive },
    carrier,
    fee,
    feePayer: fee > 0 ? feePayer : null,
    units,
    approvals: [actor],
    requiredApprovers: required,
    cancelVotes: [],
    status: 'PROPOSED',
    lockedSeq: null,
  };
  if (autoShip) t.autoShip = true;
  g.trades.push(t);
  ctx.emit('TRADE_PROPOSED', tradeVisibility(t), { trade: structuredClone(t) });
}

export function acceptTrade(ctx: Ctx, actor: NationId, tradeId: string): void {
  const g = ctx.game;
  const t = findTrade(g, tradeId);
  if (t.status !== 'PROPOSED') fail('TRADE_NOT_OPEN', `Trade ${t.id} is ${t.status}`);
  if (!t.requiredApprovers.includes(actor)) fail('NOT_A_PARTY', `${actor} is not a party or carrier of ${t.id}`);
  if (t.approvals.includes(actor)) fail('ALREADY_APPROVED', `${actor} already approved ${t.id}`);

  const approvals = [...t.approvals, actor];
  if (approvals.length < t.requiredApprovers.length) {
    t.approvals = approvals;
    ctx.emit('TRADE_APPROVED', tradeVisibility(t), { tradeId: t.id, by: actor });
    return;
  }

  // Last approval: validate and reserve everything atomically (D1, B14). Incoming goods never count (D2).
  // With a standard fee, carriers are fixed first so the payer only needs the share it hands to others.
  const carriage = t.autoShip && rulesOf(g).carrierFee !== null ? pickCarriage(g, t) : undefined;
  for (const party of t.parties) {
    const need = { ...t.outbound[party]! };
    need.capital += feePaid(carriage ? { ...t, carriage } : t, party);
    const av = available(g, party);
    for (const k of ['capital', ...RESOURCES] as const) {
      if (need[k] > av[k]) fail('INSUFFICIENT_AVAILABLE', `${party} has ${av[k]} uncommitted ${k}, needs ${need[k]} for ${t.id}`);
    }
  }
  if (t.units > 0 && t.carrier !== null) {
    const cap = availableCapacity(g, t.carrier);
    if (t.units > cap) fail('INSUFFICIENT_CAPACITY', `${t.carrier} has ${cap} uncommitted shipping capacity, needs ${t.units}`);
  }
  if (t.autoShip) t.carriage = carriage ?? pickCarriage(g, t);
  t.approvals = approvals;
  t.status = 'LOCKED';
  t.lockedSeq = g.nextSeq;
  ctx.emit('TRADE_LOCKED', tradeVisibility(t), { tradeId: t.id, lockedSeq: t.lockedSeq });
}

/**
 * v0.2 automatic shipping: the nation sending more goods carries what its free capacity allows,
 * the other party carries the rest (ties: the proposer is the sender). Fixed when the trade locks.
 */
export function shippingSender(t: Trade): NationId {
  const [a, b] = t.parties;
  const ua = goodsUnits(t.outbound[a]!);
  const ub = goodsUnits(t.outbound[b]!);
  if (ua === ub) return t.proposer;
  return ua > ub ? a : b;
}

function pickCarriage(g: Game, t: Trade): { nation: NationId; units: number }[] {
  const sender = shippingSender(t);
  const receiver = t.parties[0] === sender ? t.parties[1] : t.parties[0];
  const capS = Math.max(0, availableCapacity(g, sender));
  const capR = Math.max(0, availableCapacity(g, receiver));
  const bySender = Math.min(t.units, capS);
  const byReceiver = t.units - bySender;
  if (byReceiver > capR) {
    fail('INSUFFICIENT_CAPACITY', `${sender} and ${receiver} have ${capS + capR} free shipping between them, this trade moves ${t.units} units: name a third nation as carrier`);
  }
  return [
    { nation: sender, units: bySender },
    { nation: receiver, units: byReceiver },
  ].filter((c) => c.units > 0);
}

export function declineTrade(ctx: Ctx, actor: NationId, tradeId: string): void {
  const t = findTrade(ctx.game, tradeId);
  if (t.status !== 'PROPOSED') fail('TRADE_NOT_OPEN', `Trade ${t.id} is ${t.status}`);
  if (!t.requiredApprovers.includes(actor) || actor === t.proposer) fail('NOT_A_PARTY', 'Only a non-proposing party or carrier can decline');
  t.status = 'DECLINED';
  ctx.emit('TRADE_DECLINED', tradeVisibility(t), { tradeId: t.id, by: actor });
}

export function withdrawProposal(ctx: Ctx, actor: NationId, tradeId: string): void {
  const t = findTrade(ctx.game, tradeId);
  if (t.status !== 'PROPOSED') fail('TRADE_NOT_OPEN', `Trade ${t.id} is ${t.status}; locked trades need mutual cancellation`);
  if (actor !== t.proposer) fail('NOT_PROPOSER', 'Only the proposer can withdraw a proposal');
  t.status = 'WITHDRAWN';
  ctx.emit('TRADE_WITHDRAWN', tradeVisibility(t), { tradeId: t.id });
}

/** Mutual cancellation only: every approver must vote (D1, B14). */
export function voteCancelTrade(ctx: Ctx, actor: NationId, tradeId: string): void {
  const t = findTrade(ctx.game, tradeId);
  if (t.status !== 'LOCKED') fail('TRADE_NOT_LOCKED', `Trade ${t.id} is ${t.status}`);
  if (!t.requiredApprovers.includes(actor)) fail('NOT_A_PARTY', `${actor} is not a party or carrier of ${t.id}`);
  if (t.cancelVotes.includes(actor)) fail('ALREADY_VOTED', `${actor} already voted to cancel ${t.id}`);
  t.cancelVotes.push(actor);
  if (t.cancelVotes.length === t.requiredApprovers.length) {
    t.status = 'CANCELED';
    ctx.emit('TRADE_CANCELED', tradeVisibility(t), { tradeId: t.id });
  } else {
    ctx.emit('TRADE_CANCEL_VOTE', tradeVisibility(t), { tradeId: t.id, by: actor, votes: [...t.cancelVotes] });
  }
}

// ---------- Harbor requests ----------

function slotOpen(g: Game, h: HarborId): boolean {
  // Empty or expiring: no exclusive right still live next round (F§7).
  return !g.harbors[h].rights.some(
    (r) => S.tiers[r.tier].exclusive && (r.status === 'ACTIVE' || r.status === 'SCHEDULED') && r.endRound >= g.round + 1,
  );
}

export function submitHarborRequest(ctx: Ctx, actor: NationId, p: { harbor: HarborId; tier: Tier; amount: number }): void {
  const g = ctx.game;
  if (!isHarbor(p.harbor)) fail('BAD_HARBOR', 'Unknown harbor');
  const terms = S.tiers[p.tier as Tier];
  if (!terms) fail('BAD_TIER', 'Unknown tier');
  const amount = requireNonNegInt(p.amount, 'amount');
  const harbor = g.harbors[p.harbor];
  if (harbor.control.kind !== 'NEUTRAL') fail('HARBOR_OCCUPIED', 'No new agreements at an occupied harbor (F§8)');

  if (terms.exclusive) {
    if (amount < terms.minBid!) fail('BID_BELOW_MINIMUM', `${p.tier} needs a bid of at least ${terms.minBid}`);
    if (!slotOpen(g, p.harbor)) fail('SLOT_TAKEN', `The exclusive slot at ${p.harbor} is neither empty nor expiring`);
  } else if (amount !== terms.price) {
    fail('WRONG_PRICE', `${p.tier} costs exactly ${terms.price}`);
  }

  // B3: no lower or equal tier while an own right still covers next round (renewing an expiring right is fine).
  for (const r of harbor.rights) {
    if (r.holder !== actor || (r.status !== 'ACTIVE' && r.status !== 'SCHEDULED')) continue;
    if (r.endRound >= g.round + 1 && S.tiers[r.tier].rank >= terms.rank) {
      fail('LOWER_TIER_IN_FORCE', `${actor} already holds ${r.tier} at ${p.harbor} through round ${r.endRound}`);
    }
  }

  const av = available(g, actor, { excludeRequestHarbor: p.harbor });
  if (amount > av.capital) fail('INSUFFICIENT_AVAILABLE', `${actor} has ${av.capital} uncommitted capital, needs ${amount}`);

  // One standing request per nation per harbor; a new one replaces it with a new lock time (B15).
  for (const q of g.harborRequests) {
    if (q.status === 'STANDING' && q.nation === actor && q.harbor === p.harbor) q.status = 'REPLACED';
  }
  const id = `R${g.round}-${++g.counters.request}`;
  g.harborRequests.push({ id, round: g.round, nation: actor, harbor: p.harbor, tier: p.tier, amount, lockedSeq: g.nextSeq, status: 'STANDING' });
  ctx.emit('HARBOR_REQUEST_LOCKED', privateTo(actor), { id, harbor: p.harbor, tier: p.tier, amount });
}

export function withdrawHarborRequest(ctx: Ctx, actor: NationId, harbor: HarborId): void {
  const q = ctx.game.harborRequests.find((x) => x.status === 'STANDING' && x.nation === actor && x.harbor === harbor);
  if (!q) fail('NO_REQUEST', `${actor} has no standing request at ${harbor}`);
  q.status = 'WITHDRAWN';
  ctx.emit('HARBOR_REQUEST_WITHDRAWN', privateTo(actor), { id: q.id, harbor });
}

// ---------- Phase close ----------

export function closeDiplomacy(ctx: Ctx): void {
  const g = ctx.game;

  // 1) Settle every locked trade together (D1). Reservations guarantee sufficiency.
  const locked = g.trades.filter((t) => t.status === 'LOCKED').sort((a, b) => a.lockedSeq! - b.lockedSeq!);
  const sea = g.sea?.round === g.round ? g.sea : null;
  // v0.5: escorts burn their fuel as the ships sail.
  for (const n of NATION_IDS) {
    const fuel = sea ? (sea.escorts[n] ?? 0) * S.military.fuelPerAttackingGroup : 0;
    if (!fuel) continue;
    g.nations[n].inventory.fuel -= fuel;
    g.nations[n].ledger.domesticUse.fuel += fuel;
    ctx.emit('ESCORT_FUEL_SPENT', privateTo(n), { nation: n, fuel, groups: sea!.escorts[n] }, [{ nation: n, stock: { fuel: -fuel } }]);
  }
  for (const t of locked) {
    const [a, b] = t.parties;
    const outA = t.outbound[a]!;
    const outB = t.outbound[b]!;
    const na = g.nations[a];
    const nb = g.nations[b];
    // v0.5: each side's goods may be raided on the way; capital is paid, not shipped, so it always arrives.
    const fateA = sea ? raidFate(ctx, sea, t, a) : null;
    const fateB = sea ? raidFate(ctx, sea, t, b) : null;
    const arrives = (out: Stock, fate: RaidFate | null): Stock => (fate && fate.outcome !== 'REPELLED' ? { ...out, grain: 0, iron: 0, fuel: 0 } : out);
    const inA = arrives(outA, fateA);
    const inB = arrives(outB, fateB);
    addInto(na.inventory, outA, -1);
    addInto(nb.inventory, inA, +1);
    addInto(nb.inventory, outB, -1);
    addInto(na.inventory, inB, +1);
    na.ledger.tradeNetCapital += outB.capital - outA.capital;
    nb.ledger.tradeNetCapital += outA.capital - outB.capital;
    for (const res of RESOURCES) {
      na.ledger.exports[res] += outA[res];
      nb.ledger.imports[res] += inA[res];
      nb.ledger.exports[res] += outB[res];
      na.ledger.imports[res] += inB[res];
    }
    const deltas: GameEvent['deltas'] = [
      { nation: a, stock: { capital: inB.capital - outA.capital, grain: inB.grain - outA.grain, iron: inB.iron - outA.iron, fuel: inB.fuel - outA.fuel } },
      { nation: b, stock: { capital: inA.capital - outB.capital, grain: inA.grain - outB.grain, iron: inA.iron - outB.iron, fuel: inA.fuel - outB.fuel } },
    ];
    for (const x of feeTransfers(t)) {
      const payer = g.nations[x.from];
      const carrier = g.nations[x.to];
      payer.inventory.capital -= x.amount;
      carrier.inventory.capital += x.amount;
      payer.ledger.tradeNetCapital -= x.amount;
      carrier.ledger.tradeNetCapital += x.amount;
      deltas.push({ nation: x.from, stock: { capital: -x.amount } });
      deltas.push({ nation: x.to, stock: { capital: x.amount } });
    }
    if (t.carrier) g.nations[t.carrier].shipping.used += t.units;
    for (const c of t.carriage ?? []) g.nations[c.nation].shipping.used += c.units;
    t.status = 'SETTLED';
    const headline = `${g.nations[a].name} and ${g.nations[b].name} complete a trade.`;
    ctx.emit(
      'TRADE_SETTLED',
      PUBLIC,
      { tradeId: t.id, parties: t.parties, outbound: t.outbound, carrier: t.carrier, fee: t.fee, feePayer: t.feePayer, units: t.units, ...(t.carriage ? { carriage: t.carriage } : {}) },
      deltas,
      headline,
    );
    // The raid's own news (and the raider's prize) follows the delivery it struck.
    for (const [from, out, fate] of [[a, outA, fateA], [b, outB, fateB]] as const) if (fate) emitRaid(ctx, t, from, out, fate);
  }

  // v0.6: untaken market offers lapse with the round.
  for (const o of g.offers ?? []) if (o.status === 'OPEN') o.status = 'LAPSED';

  // 2) Unlocked proposals lapse.
  for (const t of g.trades) {
    if (t.status === 'PROPOSED') {
      t.status = 'EXPIRED';
      ctx.emit('TRADE_EXPIRED', tradeVisibility(t), { tradeId: t.id });
    }
  }

  // 3) Adjudicate harbor requests and pay (F§4.2, F§7, B1, B2).
  for (const h of HARBOR_IDS) {
    const standing = g.harborRequests.filter((q) => q.status === 'STANDING' && q.harbor === h);
    const grant = (q: (typeof standing)[number], outcome: 'GRANTED' | 'WON') => {
      const terms = S.tiers[q.tier];
      const nation = g.nations[q.nation];
      nation.inventory.capital -= q.amount;
      nation.ledger.excluded.concessionPayments += q.amount;
      q.status = outcome;
      g.harbors[h].rights.push({
        id: `H${++g.counters.right}`,
        harbor: h,
        holder: q.nation,
        tier: q.tier,
        startRound: g.round + 1,
        endRound: g.round + terms.term,
        pricePaid: q.amount,
        purchasedRound: g.round,
        status: 'SCHEDULED',
      });
      ctx.emit(
        outcome === 'WON' ? 'CONCESSION_WON' : 'ACCESS_GRANTED',
        PUBLIC,
        { harbor: h, nation: q.nation, tier: q.tier, amount: q.amount, startRound: g.round + 1, endRound: g.round + terms.term },
        [{ nation: q.nation, stock: { capital: -q.amount } }],
        outcome === 'WON' ? `${nation.name} wins the ${q.tier.toLowerCase()} concession at ${g.harbors[h].name}.` : undefined,
      );
    };
    for (const q of standing) if (!S.tiers[q.tier].exclusive) grant(q, 'GRANTED');
    const bids = standing.filter((q) => S.tiers[q.tier].exclusive).sort((x, y) => y.amount - x.amount || x.lockedSeq - y.lockedSeq);
    const [winner, ...losers] = bids;
    if (winner) grant(winner, 'WON');
    for (const q of losers) {
      q.status = 'LOST';
      ctx.emit('BID_LOST', privateTo(q.nation), { harbor: h, tier: q.tier, amount: q.amount });
    }
  }
}

// ---------- v0.5: raids at sea ----------

/** Send home task groups to escort your exports in this round's deliveries; fuel like an attack, burned as they sail. */
export function setEscorts(ctx: Ctx, actor: NationId, groups: number): void {
  const g = ctx.game;
  if (!rulesOf(g).seaRaids) fail('NO_RAIDS', 'This ruleset has no escorts');
  const n = requireNonNegInt(groups, 'groups');
  const home = g.nations[actor].groups.filter((x) => x.location === 'HOME').length;
  if (n > home) fail('TOO_MANY_ESCORTS', `${actor} has ${home} group${home === 1 ? '' : 's'} at home`);
  if (g.sea?.round !== g.round) g.sea = { round: g.round, raids: [], escorts: {} };
  const av = available(g, actor, { excludeEscorts: true });
  const fuel = n * S.military.fuelPerAttackingGroup;
  if (fuel > av.fuel) fail('INSUFFICIENT_FUEL', `${actor} has ${av.fuel} uncommitted fuel; ${n} escort${n === 1 ? '' : 's'} need ${fuel}`);
  if (n) g.sea.escorts[actor] = n;
  else delete g.sea.escorts[actor];
  ctx.emit('ESCORTS_SET', privateTo(actor), { nation: actor, groups: n, fuel });
}

interface RaidFate {
  raider: NationId;
  harbor: HarborId;
  outcome: 'CAPTURED' | 'SUNK' | 'REPELLED';
  raid: number;
  escort: number;
}

/**
 * Whether `from`'s goods in this trade are raided. Raids aimed at `from` from harbors on the trade's lanes are tried
 * in harbor order; the raider must still hold the harbor with a group there, and must not be a party. Raid stronger
 * than the escort: captured. Equal: sunk. Weaker: driven off (the next raid may still strike). No goods: no target.
 */
function raidFate(ctx: Ctx, sea: SeaOrders, t: Trade, from: NationId): RaidFate | null {
  const g = ctx.game;
  const out = t.outbound[from]!;
  if (out.grain + out.iron + out.fuel === 0) return null;
  const lanes = lanesFor(t.parties[0], t.parties[1]);
  const home = g.nations[from].groups.filter((x) => x.location === 'HOME').length;
  const escort = Math.min(sea.escorts[from] ?? 0, home) * S.military.strengthPerGroup;
  let last: RaidFate | null = null;
  for (const h of HARBOR_IDS) {
    for (const r of sea.raids) {
      if (r.harbor !== h || r.target !== from || t.parties.includes(r.nation) || !lanes.includes(h)) continue;
      const hc = g.harbors[h].control;
      const there = g.nations[r.nation].groups.filter((x) => x.location === h).length;
      if (hc.kind !== 'OCCUPIED' || hc.by !== r.nation || there === 0) continue;
      const raid = there * S.military.strengthPerGroup;
      const outcome = raid > escort ? 'CAPTURED' : raid === escort ? 'SUNK' : 'REPELLED';
      last = { raider: r.nation, harbor: h, outcome, raid, escort };
      if (outcome !== 'REPELLED') return last;
    }
  }
  return last;
}

function emitRaid(ctx: Ctx, t: Trade, from: NationId, out: Stock, f: RaidFate): void {
  const g = ctx.game;
  const goods = { grain: out.grain, iron: out.iron, fuel: out.fuel };
  const to = t.parties[0] === from ? t.parties[1] : t.parties[0];
  const data = { tradeId: t.id, raider: f.raider, harbor: f.harbor, from, to, goods, raidStrength: f.raid, escortStrength: f.escort };
  const n = (x: NationId) => g.nations[x].name;
  const what = (['grain', 'iron', 'fuel'] as const).filter((k) => goods[k] > 0).map((k) => `${goods[k]} ${k}`).join(' and ');
  if (f.outcome === 'CAPTURED') {
    const raider = g.nations[f.raider];
    addInto(raider.inventory, { capital: 0, ...goods }, +1);
    ctx.emit('SHIPMENT_CAPTURED', PUBLIC, data, [{ nation: f.raider, stock: goods }], `${n(f.raider)} raiders off ${g.harbors[f.harbor].name} seize ${what} bound for ${n(to)}.`);
  } else if (f.outcome === 'SUNK') {
    ctx.emit('SHIPMENT_SUNK', PUBLIC, data, [], `${what} from ${n(from)} is sunk off ${g.harbors[f.harbor].name}.`);
  } else {
    ctx.emit('RAID_REPELLED', PUBLIC, data, [], `${n(from)}'s escorts drive off ${n(f.raider)} raiders near ${g.harbors[f.harbor].name}.`);
  }
}

// ---------- v0.6: open market ----------

const MAX_OPEN_OFFERS = 3;

function findOffer(g: Game, id: string): MarketOffer {
  const o = (g.offers ?? []).find((x) => x.id === id);
  if (!o) fail('NO_SUCH_OFFER', `No offer ${id}`);
  return o;
}

/** Post an offer to every nation. Nothing is reserved until someone takes it. */
export function postOffer(ctx: Ctx, actor: NationId, p: { give: Partial<Stock>; want: Partial<Stock> }): void {
  const g = ctx.game;
  if (!rulesOf(g).openMarket) fail('NO_MARKET', 'This ruleset has no open market');
  const give = toStock(p.give);
  const want = toStock(p.want);
  if (goodsUnits(give) + give.capital === 0 || goodsUnits(want) + want.capital === 0) fail('EMPTY_OFFER', 'An offer gives something and asks for something');
  if (goodsUnits(give) + goodsUnits(want) === 0) fail('EMPTY_OFFER', 'An offer must move goods');
  const open = (g.offers ?? []).filter((o) => o.by === actor && o.status === 'OPEN').length;
  if (open >= MAX_OPEN_OFFERS) fail('TOO_MANY_OFFERS', `At most ${MAX_OPEN_OFFERS} open offers at a time`);
  const av = available(g, actor);
  for (const k of ['capital', ...RESOURCES] as const) if (give[k] > av[k]) fail('INSUFFICIENT_AVAILABLE', `${actor} has ${av[k]} uncommitted ${k}, the offer gives ${give[k]}`);
  g.offers ??= [];
  const o: MarketOffer = { id: `M${g.round}-${g.offers.length + 1}`, round: g.round, by: actor, give, want, status: 'OPEN', takenBy: null, tradeId: null };
  g.offers.push(o);
  ctx.emit('OFFER_POSTED', PUBLIC, { offer: structuredClone(o) }, [], `${g.nations[actor].name} posts an offer on the open market.`);
}

/** Take an open offer: a trade with the poster, at the standard carrier fee split half each, locked at once. */
export function takeOffer(ctx: Ctx, actor: NationId, offerId: string): void {
  const g = ctx.game;
  if (!rulesOf(g).openMarket) fail('NO_MARKET', 'This ruleset has no open market');
  const o = findOffer(g, offerId);
  if (o.status !== 'OPEN' || o.round !== g.round) fail('OFFER_CLOSED', `Offer ${o.id} is ${o.status.toLowerCase()}`);
  if (o.by === actor) fail('OWN_OFFER', 'You cannot take your own offer');
  const units = goodsUnits(o.give) + goodsUnits(o.want);
  const std = rulesOf(g).carrierFee ?? 0;
  proposeTrade(ctx, o.by, { counterparty: actor, give: o.give, receive: o.want, ...(units > 0 ? { fee: std * units, feePayer: 'SPLIT' as const } : {}) });
  const t = g.trades[g.trades.length - 1]!;
  acceptTrade(ctx, actor, t.id); // checks both sides can pay and ship; if not, the whole take is refused
  o.status = 'TAKEN';
  o.takenBy = actor;
  o.tradeId = t.id;
  ctx.emit('OFFER_TAKEN', PUBLIC, { offerId: o.id, by: o.by, takenBy: actor, tradeId: t.id }, [], `${g.nations[actor].name} takes ${g.nations[o.by].name}'s market offer.`);
}

export function withdrawOffer(ctx: Ctx, actor: NationId, offerId: string): void {
  const o = findOffer(ctx.game, offerId);
  if (o.by !== actor) fail('NOT_PROPOSER', 'Only the poster can withdraw an offer');
  if (o.status !== 'OPEN') fail('OFFER_CLOSED', `Offer ${o.id} is ${o.status.toLowerCase()}`);
  o.status = 'WITHDRAWN';
  ctx.emit('OFFER_WITHDRAWN', PUBLIC, { offerId: o.id, by: actor });
}
