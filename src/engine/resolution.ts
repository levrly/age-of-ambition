/** Phase 5, Resolution & record (F§4.5, F§8, D3, D4, D5, B7–B11, N1). Runs on entry to RESOLUTION. */
import { S } from '../scenario/active.js';
import { broadStandings, buildRoundRecord } from './scoring.js';
import type { HarborId, NationId, SeaOrders } from './types.js';
import { rulesOf } from '../scenario/rulesets.js';
import { Ctx, HARBOR_IDS, NATION_IDS, PUBLIC } from './util.js';

export function runResolution(ctx: Ctx): void {
  const g = ctx.game;
  const r = g.round;
  const name = (n: NationId) => g.nations[n].name;
  const hname = (h: HarborId) => g.harbors[h].name;
  const headlines: string[] = [];

  // Attack groups per harbor and nation.
  const attacks: Record<HarborId, Partial<Record<NationId, string[]>>> = { MARAVIA: {}, ESTORIA: {} };
  for (const n of NATION_IDS) {
    for (const [gid, a] of Object.entries(g.militaryOrders[n]?.assignments ?? {})) {
      if (typeof a === 'object') (attacks[a.attack][n] ??= []).push(gid);
    }
  }
  g.contested = HARBOR_IDS.filter((h) => Object.keys(attacks[h]).length > 0); // B9

  // 1) Departures before contests (B7): withdrawing groups go home; attacking groups leave their posts.
  for (const n of NATION_IDS) {
    for (const [gid, a] of Object.entries(g.militaryOrders[n]?.assignments ?? {})) {
      const grp = g.nations[n].groups.find((x) => x.id === gid)!;
      if (a === 'WITHDRAW') {
        ctx.emit('GROUP_WITHDRAWN', PUBLIC, { nation: n, group: gid, from: grp.location });
        grp.location = 'HOME';
      } else if (typeof a === 'object') {
        grp.location = 'HOME'; // in transit; winners are stationed at the target below
      }
    }
  }

  const removeGroup = (n: NationId, candidates: string[]) => {
    const id = [...candidates].sort()[0]!;
    g.nations[n].groups = g.nations[n].groups.filter((x) => x.id !== id);
    return id;
  };

  const captured: HarborId[] = [];

  // 2) Contests, Maravia then Estoria (each group has one target, so order cannot change outcomes).
  for (const h of HARBOR_IDS) {
    const harbor = g.harbors[h];
    const byNation = attacks[h];
    const attackers = Object.keys(byNation) as NationId[];
    if (!attackers.length) continue;

    // D4: highest total commitment; on equal totals, highest single contribution; still tied → no challenger.
    const total = (n: NationId) => byNation[n]!.length * S.military.strengthPerGroup;
    const single = (_n: NationId) => S.military.strengthPerGroup; // identical groups, no coalitions in v0.1
    const maxTotal = Math.max(...attackers.map(total));
    let top = attackers.filter((n) => total(n) === maxTotal);
    if (top.length > 1) {
      const maxSingle = Math.max(...top.map(single));
      top = top.filter((n) => single(n) === maxSingle);
    }
    const challenger = top.length === 1 ? top[0]! : null;

    const occupier = harbor.control.kind === 'OCCUPIED' ? harbor.control.by : null;
    const defenders = occupier ? g.nations[occupier].groups.filter((x) => x.location === h).map((x) => x.id) : [];
    const defense = occupier ? defenders.length * S.military.strengthPerGroup : S.neutralDefense; // B8: actual defence, may be 0

    for (const n of attackers) {
      if (n !== challenger) {
        ctx.emit('ATTACK_NOT_SELECTED', PUBLIC, { harbor: h, nation: n, groups: byNation[n], reason: challenger ? 'lower commitment' : 'tied attackers; defender holds (D4)' });
      }
    }
    if (!challenger) {
      headlines.push(`Rival attacks on ${hname(h)} cancel out; the defender holds.`);
      continue;
    }

    const strength = total(challenger);
    if (strength > defense) {
      let lost: string | null = null;
      if (occupier && defenders.length) {
        lost = removeGroup(occupier, defenders);
        for (const grp of g.nations[occupier].groups) if (grp.location === h) grp.location = 'HOME';
      }
      if (occupier) harbor.displaced = { nation: occupier, round: r };
      for (const gid of byNation[challenger]!) g.nations[challenger].groups.find((x) => x.id === gid)!.location = h;
      harbor.control = { kind: 'OCCUPIED', by: challenger, capturedRound: r };
      harbor.condition = 'DISRUPTED';
      harbor.occupationPaidRound = null;
      captured.push(h);
      ctx.emit('HARBOR_CAPTURED', PUBLIC, { harbor: h, by: challenger, strength, defense, from: occupier ?? 'NEUTRAL', defenderLost: lost });
      // Existing rights canceled without refund; scheduled rights refunded in full (F§8, D3).
      for (const right of harbor.rights) {
        if (right.status === 'ACTIVE') {
          right.status = 'CANCELED_BY_OCCUPATION';
          ctx.emit('RIGHT_CANCELED', PUBLIC, { harbor: h, holder: right.holder, tier: right.tier, refund: 0 });
        } else if (right.status === 'SCHEDULED') {
          right.status = 'REFUNDED';
          g.nations[right.holder].inventory.capital += right.pricePaid;
          g.nations[right.holder].ledger.excluded.refunds += right.pricePaid;
          ctx.emit('RIGHT_REFUNDED', PUBLIC, { harbor: h, holder: right.holder, tier: right.tier, amount: right.pricePaid, reason: 'occupation prevents activation' }, [
            { nation: right.holder, stock: { capital: right.pricePaid } },
          ]);
        }
      }
      headlines.push(`${name(challenger)} seizes ${hname(h)}${occupier ? ` from ${name(occupier)}` : ''}.`);
    } else {
      const lost = removeGroup(challenger, byNation[challenger]!);
      ctx.emit('ATTACK_REPELLED', PUBLIC, { harbor: h, by: challenger, strength, defense, defender: occupier ?? 'NEUTRAL', attackerLost: lost });
      headlines.push(`${hname(h)} repels ${name(challenger)}.`);
    }
  }

  // 4) Restoration: uncontested, fully maintained, still held by the same occupier (F§8, B9).
  for (const h of HARBOR_IDS) {
    const harbor = g.harbors[h];
    if (harbor.restorationOrderedRound !== r) continue;
    const by = harbor.atRoundStart.occupier;
    const ok =
      !g.contested.includes(h) &&
      harbor.control.kind === 'OCCUPIED' &&
      harbor.control.by === by &&
      harbor.maintainedRound === r &&
      harbor.occupationUnpaidRound !== r;
    if (ok) {
      harbor.condition = 'FUNCTIONAL';
      ctx.emit('HARBOR_RESTORED', PUBLIC, { harbor: h, by }, [], `${by ? name(by) : 'Occupier'} restores ${hname(h)}.`);
      headlines.push(`${by ? name(by) : 'Occupier'} restores ${hname(h)}.`);
    } else {
      ctx.emit('RESTORATION_FAILED', PUBLIC, { harbor: h, by, contested: g.contested.includes(h), refund: 0 });
    }
    harbor.restorationOrderedRound = null;
  }

  // 5) Reversions: no active occupying group, or unpaid occupation, and not captured this round (F§8, D5, B8).
  for (const h of HARBOR_IDS) {
    const harbor = g.harbors[h];
    if (harbor.control.kind !== 'OCCUPIED' || captured.includes(h)) continue;
    const occ = harbor.control.by;
    const stationed = g.nations[occ].groups.filter((x) => x.location === h);
    const unpaid = harbor.occupationUnpaidRound === r;
    if (stationed.length === 0 || unpaid) {
      for (const grp of stationed) grp.location = 'HOME';
      harbor.control = { kind: 'NEUTRAL' };
      harbor.restorationOrderedRound = null;
      ctx.emit('HARBOR_REVERTED', PUBLIC, { harbor: h, from: occ, reason: unpaid ? 'occupation unpaid' : 'no active group', condition: harbor.condition });
      headlines.push(`${hname(h)} returns to independence.`);
    }
  }

  // 6) Recovery: one uncontested neutral round heals a disrupted neutral harbor (F§8, B9).
  for (const h of HARBOR_IDS) {
    const harbor = g.harbors[h];
    if (harbor.atRoundStart.occupier === null && harbor.control.kind === 'NEUTRAL' && harbor.condition === 'DISRUPTED' && !g.contested.includes(h)) {
      harbor.condition = 'FUNCTIONAL';
      ctx.emit('HARBOR_RECOVERED', PUBLIC, { harbor: h });
    }
  }

  // 7b) v0.5: raids ordered this round strike the next round's deliveries (escorts are set then, in Negotiate). A raid needs its
  // nation to still hold the harbor, with a group there, after this round's fighting; it is announced to all.
  if (rulesOf(g).seaRaids) {
    const sea: SeaOrders = { round: r + 1, raids: [], escorts: {} };
    for (const n of NATION_IDS) {
      const o = g.militaryOrders[n];
      if (o?.raid) {
        const { harbor, target } = o.raid;
        const hc = g.harbors[harbor].control;
        const there = g.nations[n].groups.filter((x) => x.location === harbor).length;
        if (hc.kind === 'OCCUPIED' && hc.by === n && there > 0) {
          sea.raids.push({ nation: n, harbor, target });
          const line = `${name(n)} will raid ${name(target)}'s shipping past ${hname(harbor)} next round.`;
          headlines.push(line);
          ctx.emit('RAID_DECLARED', PUBLIC, { nation: n, harbor, target, round: r + 1, strength: there * S.military.strengthPerGroup }, [], line);
        }
      }
    }
    g.sea = sea;
  }

  // 8) Record score inputs.
  const record = buildRoundRecord(g, g.contested);
  if ((S.scoring.standingsRounds as readonly number[]).includes(r)) {
    record.standings = broadStandings(record);
    ctx.emit('BROAD_STANDINGS', PUBLIC, { round: r, standings: record.standings });
  }
  g.history.push(record);

  // 9) Digest: one summary, at most four headlines (F§4).
  const settled = g.trades.filter((t) => t.status === 'SETTLED').length;
  const concessions = g.events.filter((e) => e.round === r && e.type === 'CONCESSION_WON' && e.headline).map((e) => e.headline!);
  const digest = [...headlines, ...concessions, `${settled} trade(s) completed.`].slice(0, 4);
  ctx.emit('ROUND_DIGEST', PUBLIC, { round: r, headlines: digest });
}
