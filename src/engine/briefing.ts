/** Phase 1, Briefing & raw production (F§4.1). Runs on entry to BRIEFING. */
import { S } from '../scenario/active.js';
import { rulesOf } from '../scenario/rulesets.js';
import type { Game, HarborId, NationId } from './types.js';
import { Ctx, emptyLedger, HARBOR_IDS, NATION_IDS, PUBLIC, privateTo } from './util.js';

/** Best capacity/commerce/score a nation receives at one harbor this round. */
export function harborBenefit(game: Game, n: NationId, h: HarborId): { capacity: number; commerce: number; score: number; source: string } {
  const harbor = game.harbors[h];
  const none = { capacity: 0, commerce: 0, score: 0, source: 'none' };
  if (harbor.control.kind === 'OCCUPIED') {
    if (harbor.control.by !== n) return none;
    const terms = harbor.condition === 'FUNCTIONAL' ? S.occupation.restored : S.occupation.disrupted;
    return { ...terms, source: harbor.condition === 'FUNCTIONAL' ? 'occupation-restored' : 'occupation-disrupted' };
  }
  if (harbor.condition !== 'FUNCTIONAL') return none;
  let best = none;
  for (const r of harbor.rights) {
    if (r.status !== 'ACTIVE' || r.holder !== n) continue;
    const t = S.tiers[r.tier];
    if (t.rank > (best.source === 'none' ? 0 : S.tiers[best.source as keyof typeof S.tiers].rank)) {
      best = { capacity: t.capacity, commerce: t.commerce, score: t.score, source: r.tier };
    }
  }
  return best;
}

export function runBriefing(ctx: Ctx): void {
  const g = ctx.game;
  const r = g.round;

  // Reset round-scoped working state (D9).
  g.trades = [];
  g.harborRequests = [];
  g.domesticOrders = {};
  g.militaryOrders = {};
  g.investmentOrders = {};
  g.contested = [];

  // (a) Activate completed assets and groups (F§6: effect starting next round).
  for (const n of NATION_IDS) {
    const nation = g.nations[n];
    const due = nation.pendingAssets.filter((p) => p.activatesRound === r);
    nation.pendingAssets = nation.pendingAssets.filter((p) => p.activatesRound !== r);
    for (const p of due) {
      if (p.kind === 'group') {
        nation.groups.push({ id: `${n}-G${nation.nextGroupNumber++}`, location: 'HOME', upkeepPaidRound: null, createdRound: r });
      } else {
        nation.assets[p.kind]++;
      }
    }
    // v0.5: buildings are public (task groups stay private until they act).
    const pub = rulesOf(g).publicBuilds && due.some((d) => d.kind !== 'group');
    if (due.length) ctx.emit('ASSETS_ACTIVATED', pub ? PUBLIC : privateTo(n), { nation: n, kinds: pub ? due.filter((d) => d.kind !== 'group').map((d) => d.kind) : due.map((d) => d.kind) });
    if (pub && due.some((d) => d.kind === 'group')) ctx.emit('ASSETS_ACTIVATED', privateTo(n), { nation: n, kinds: due.filter((d) => d.kind === 'group').map((d) => d.kind) });
  }

  // (b) Harbor rights: expire finished terms, activate scheduled ones on neutral functional harbors, refund the rest (D3, B10).
  for (const h of HARBOR_IDS) {
    const harbor = g.harbors[h];
    for (const right of harbor.rights) {
      if (right.status === 'ACTIVE' && right.endRound < r) {
        right.status = 'EXPIRED';
        ctx.emit('RIGHT_EXPIRED', PUBLIC, { harbor: h, holder: right.holder, tier: right.tier });
      }
    }
    for (const right of harbor.rights) {
      if (right.status !== 'SCHEDULED' || right.startRound !== r) continue;
      if (harbor.control.kind === 'NEUTRAL' && harbor.condition === 'FUNCTIONAL') {
        right.status = 'ACTIVE';
        ctx.emit('RIGHT_ACTIVATED', PUBLIC, { harbor: h, holder: right.holder, tier: right.tier, through: right.endRound });
      } else {
        right.status = 'REFUNDED';
        const holder = g.nations[right.holder];
        holder.inventory.capital += right.pricePaid;
        ctx.emit(
          'RIGHT_REFUNDED',
          PUBLIC,
          { harbor: h, holder: right.holder, tier: right.tier, amount: right.pricePaid, reason: 'harbor not neutral and functional at start of term' },
          [{ nation: right.holder, stock: { capital: right.pricePaid } }],
        );
      }
    }
    harbor.atRoundStart = {
      occupier: harbor.control.kind === 'OCCUPIED' ? harbor.control.by : null,
      condition: harbor.condition,
    };
  }

  // (c) Shipping capacity recalculated from base, expansions and harbor benefits; used reset (D9).
  for (const n of NATION_IDS) {
    const nation = g.nations[n];
    let cap = nation.shipping.base + nation.assets.merchant * S.merchantCapacity;
    for (const h of HARBOR_IDS) cap += harborBenefit(g, n, h).capacity;
    nation.shipping.capacity = cap;
    nation.shipping.used = 0;
  }

  // (d) Raw production.
  for (const n of NATION_IDS) {
    const nation = g.nations[n];
    nation.ledger = emptyLedger(nation.inventory);
    const grain = nation.assets.farm * S.output.farm;
    const iron = nation.assets.mine * S.output.mine;
    const fuel = nation.assets.well * S.output.well;
    nation.inventory.grain += grain;
    nation.inventory.iron += iron;
    nation.inventory.fuel += fuel;
    nation.ledger.production = { grain, iron, fuel };
    ctx.emit('PRODUCTION', privateTo(n), { nation: n, grain, iron, fuel, shippingCapacity: nation.shipping.capacity }, [
      { nation: n, stock: { grain, iron, fuel } },
    ]);
  }
  ctx.emit('ROUND_BRIEFING', PUBLIC, { round: r }, [], `Round ${r} begins.`);
}
