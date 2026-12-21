/** Phase 2, Diplomacy, trade and concession bids (F§4.2, F§5, F§7, D1–D3, B1–B3, B14, B15). */
import { S } from '../scenario/active.js';
import { rulesOf } from '../scenario/rulesets.js';
import { available, availableCapacity } from './reservations.js';
import type { Game, GameEvent, HarborId, NationId, ProposeTradePayload, Tier, Trade } from './types.js';
import { addInto, Ctx, fail, feePaid, feeTransfers, goodsUnits, HARBOR_IDS, isHarbor, isNation, PUBLIC, privateTo, requireNonNegInt, RESOURCES, toStock } from './util.js';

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
  for (const t of locked) {
    const [a, b] = t.parties;
    const outA = t.outbound[a]!;
    const outB = t.outbound[b]!;
    const na = g.nations[a];
    const nb = g.nations[b];
    addInto(na.inventory, outA, -1);
    addInto(nb.inventory, outA, +1);
    addInto(nb.inventory, outB, -1);
    addInto(na.inventory, outB, +1);
    na.ledger.tradeNetCapital += outB.capital - outA.capital;
    nb.ledger.tradeNetCapital += outA.capital - outB.capital;
    for (const res of RESOURCES) {
      na.ledger.exports[res] += outA[res];
      nb.ledger.imports[res] += outA[res];
      nb.ledger.exports[res] += outB[res];
      na.ledger.imports[res] += outB[res];
    }
    const deltas: GameEvent['deltas'] = [
      { nation: a, stock: { capital: outB.capital - outA.capital, grain: outB.grain - outA.grain, iron: outB.iron - outA.iron, fuel: outB.fuel - outA.fuel } },
      { nation: b, stock: { capital: outA.capital - outB.capital, grain: outA.grain - outB.grain, iron: outA.iron - outB.iron, fuel: outA.fuel - outB.fuel } },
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
  }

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
