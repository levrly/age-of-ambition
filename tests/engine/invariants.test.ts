/**
 * G2 / S4 property test: random streams of valid and invalid commands, seeded for reproducibility.
 * `apply` runs assertInvariants after every accepted command, so any negative inventory,
 * over-commitment or double-assigned group throws here.
 */
import { describe, expect, it } from 'vitest';
import { apply, createGame } from '../../src/engine/engine.js';
import { assertInvariants } from '../../src/engine/invariants.js';
import type { Command, Game, HarborId, NationId } from '../../src/engine/types.js';

function rng(seed: number) {
  let x = seed >>> 0 || 1;
  return () => {
    x ^= x << 13;
    x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5;
    x >>>= 0;
    return x / 0x100000000;
  };
}

const NATIONS: NationId[] = ['IRON', 'MERIDIAN', 'CONTINENTAL', 'AZHAR'];
const HARBORS: HarborId[] = ['MARAVIA', 'ESTORIA'];
const TIERS = ['ORDINARY', 'SECURED', 'PREFERENTIAL', 'PRIMARY'] as const;

function randomCommand(g: Game, r: () => number, id: number): Command {
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)]!;
  const q = () => Math.floor(r() * 5) - (r() < 0.05 ? 1 : 0); // occasionally negative
  const base = { id: `p${id}`, expectedRound: g.round, expectedPhase: g.phase };
  const actor = pick(NATIONS);
  if (r() < 0.12) return { ...base, actor: 'FACILITATOR', type: 'ADVANCE_PHASE' };
  switch (g.phase) {
    case 'DIPLOMACY': {
      const roll = r();
      const open = g.trades.filter((t) => t.status === 'PROPOSED' || t.status === 'LOCKED');
      if (roll < 0.35 || open.length === 0) {
        return {
          ...base, actor, type: 'PROPOSE_TRADE',
          payload: {
            counterparty: pick(NATIONS),
            give: { capital: q(), grain: q(), iron: q(), fuel: q() },
            receive: { capital: q(), fuel: q() },
            carrier: pick([...NATIONS, null]),
            fee: r() < 0.3 ? 1 : 0,
            feePayer: r() < 0.5 ? actor : null,
          },
        };
      }
      const t = pick(open);
      if (roll < 0.7) return { ...base, actor: pick(t.requiredApprovers), type: 'ACCEPT_TRADE', payload: { tradeId: t.id } };
      if (roll < 0.8) return { ...base, actor: pick(t.requiredApprovers), type: 'VOTE_CANCEL_TRADE', payload: { tradeId: t.id } };
      const tier = pick(TIERS);
      return { ...base, actor, type: 'SUBMIT_HARBOR_REQUEST', payload: { harbor: pick(HARBORS), tier, amount: Math.floor(r() * 10) } };
    }
    case 'DOMESTIC':
      return { ...base, actor, type: 'SUBMIT_DOMESTIC_ORDERS', payload: { factoriesToRun: Math.floor(r() * 3), grainPairsToSell: Math.floor(r() * 3) } };
    case 'ORDERS': {
      if (r() < 0.5) {
        const assignments: Record<string, 'HOLD' | 'WITHDRAW' | { attack: HarborId }> = {};
        for (const grp of g.nations[actor].groups) assignments[grp.id] = r() < 0.6 ? { attack: pick(HARBORS) } : r() < 0.5 ? 'WITHDRAW' : 'HOLD';
        return { ...base, actor, type: 'SUBMIT_MILITARY_ORDERS', payload: { assignments } };
      }
      return {
        ...base, actor, type: 'SUBMIT_INVESTMENT_ORDERS',
        payload: { builds: { [pick(['farm', 'mine', 'well', 'factory', 'merchant', 'group'] as const)]: Math.floor(r() * 2) }, restorations: r() < 0.2 ? [pick(HARBORS)] : [] },
      };
    }
    default:
      return { ...base, actor: 'FACILITATOR', type: 'ADVANCE_PHASE' };
  }
}

describe('G2/S4 Invariants under random command streams', () => {
  it('never produces negative quantities or double commitments across 40 seeded campaigns', () => {
    let accepted = 0;
    let rejected = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const r = rng(seed * 7919);
      let g = createGame();
      // Give some nations extra groups and fuel so military paths are exercised.
      g.nations.IRON.groups.push({ id: 'IRON-G9', location: 'HOME', upkeepPaidRound: null, createdRound: 0 });
      g.nations.MERIDIAN.groups.push({ id: 'MERIDIAN-G9', location: 'HOME', upkeepPaidRound: null, createdRound: 0 });
      g.nations.AZHAR.inventory.fuel += 6;
      g.nations.IRON.inventory.fuel += 3;
      let i = 0;
      while (g.phase !== 'FINAL' && i < 5000) {
        const res = apply(g, randomCommand(g, r, i++));
        if (res.ok) accepted++;
        else rejected++;
        g = res.game;
      }
      expect(g.phase, `seed ${seed}`).toBe('FINAL');
      assertInvariants(g);
    }
    expect(accepted).toBeGreaterThan(500);
    expect(rejected).toBeGreaterThan(100);
  }, 30_000); // many full campaigns: allow for a busy machine
});
