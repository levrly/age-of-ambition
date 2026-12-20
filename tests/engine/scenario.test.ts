/** G1: setup matches the F§2 tables exactly; config values pinned to the rulebook. */
import { describe, expect, it } from 'vitest';
import { createGame } from '../../src/engine/engine.js';
import { MERIDIAN_STRAIT_V0_1 as S } from '../../src/scenario/meridian-strait.v0_1.js';
import { OBJECTIVES_V0_1 } from '../../src/scenario/meridian-strait.v0_1.objectives.js';
import { stock } from './helpers.js';

describe('G1 Scenario setup', () => {
  it('pins every rulebook value (F§2, F§3, F§6, F§7, F§8, F§9)', () => {
    expect(S.version).toBe('meridian-strait/0.1+defaults/0.1');
    expect(S.rounds).toBe(5);
    const table = Object.fromEntries(
      Object.entries(S.nations).map(([k, v]) => [k, [v.capital, v.farms, v.mines, v.wells, v.factories, v.shipping]]),
    );
    expect(table).toEqual({
      IRON: [10, 0, 2, 0, 1, 3],
      MERIDIAN: [14, 1, 0, 0, 2, 6],
      CONTINENTAL: [10, 2, 1, 0, 0, 3],
      AZHAR: [10, 1, 0, 2, 0, 3],
    });
    expect(S.startingGoods).toEqual({ grain: 1, iron: 1, fuel: 1 });
    expect(S.neutralDefense).toBe(1);
    expect(S.output).toEqual({ farm: 2, mine: 2, well: 2 });
    expect(S.factory).toEqual({ iron: 1, fuel: 1, capital: 5 });
    expect(S.food).toEqual({ demand: 2, capitalPerGrain: 1 });
    expect(S.grainMarket).toEqual({ grainPerSale: 2, capitalPerSale: 1 });
    expect(S.investments).toEqual({
      farm: { capital: 4, iron: 1 },
      mine: { capital: 4, iron: 1 },
      well: { capital: 5, iron: 1 },
      factory: { capital: 5, iron: 2 },
      merchant: { capital: 3, iron: 1 },
      group: { capital: 5, iron: 2 },
    });
    expect(S.merchantCapacity).toBe(2);
    const t = S.tiers;
    expect([t.ORDINARY.price, t.ORDINARY.term, t.ORDINARY.capacity, t.ORDINARY.commerce, t.ORDINARY.score]).toEqual([1, 1, 1, 0, 5]);
    expect([t.SECURED.price, t.SECURED.term, t.SECURED.capacity, t.SECURED.commerce, t.SECURED.score]).toEqual([3, 2, 2, 0, 10]);
    expect([t.PREFERENTIAL.minBid, t.PREFERENTIAL.term, t.PREFERENTIAL.capacity, t.PREFERENTIAL.commerce, t.PREFERENTIAL.score]).toEqual([3, 2, 3, 1, 15]);
    expect([t.PRIMARY.minBid, t.PRIMARY.term, t.PRIMARY.capacity, t.PRIMARY.commerce, t.PRIMARY.score]).toEqual([6, 2, 4, 2, 20]);
    expect(S.military).toEqual({ homeUpkeep: 1, foreignUpkeep: 2, fuelPerAttackingGroup: 1, strengthPerGroup: 1 });
    expect(S.occupation).toEqual({
      upkeep: 2,
      disrupted: { capacity: 2, commerce: 0, score: 15 },
      restored: { capacity: 4, commerce: 2, score: 20 },
      restoration: { capital: 2, iron: 1 },
    });
    expect(S.scoring).toMatchObject({
      sustainedRounds: [4, 5], utilizedPointsPerFactory: 4, utilizedPointsPerUnit: 2, utilizedCap: 20,
      incomePointsPerCapital: 2, incomeCap: 20, reservesCapitalPerPoint: 2, reservesCap: 10, harborCap: 20,
      pointsPerGroup: 5, militaryCap: 10,
    });
    expect(Object.isFrozen(S.tiers.PRIMARY)).toBe(true);
  });

  it('creates the four nations, two neutral harbors and round-1 briefing exactly', () => {
    const g = createGame();
    expect(g.round).toBe(1);
    expect(g.phase).toBe('BRIEFING');
    for (const n of ['IRON', 'MERIDIAN', 'CONTINENTAL', 'AZHAR'] as const) {
      const nation = g.nations[n];
      expect(nation.ledger.start).toEqual(stock(S.nations[n].capital, 1, 1, 1));
      expect(nation.groups).toHaveLength(1);
      expect(nation.groups[0]!.location).toBe('HOME');
      expect(nation.shipping.capacity).toBe(S.nations[n].shipping);
      expect(nation.objective).toBe(OBJECTIVES_V0_1[n]);
    }
    expect(g.nations.IRON.canBuild).toEqual({ mine: true, well: false });
    expect(g.nations.CONTINENTAL.canBuild).toEqual({ mine: true, well: false });
    expect(g.nations.MERIDIAN.canBuild).toEqual({ mine: false, well: false });
    expect(g.nations.AZHAR.canBuild).toEqual({ mine: false, well: true });
    for (const h of ['MARAVIA', 'ESTORIA'] as const) {
      expect(g.harbors[h].control).toEqual({ kind: 'NEUTRAL' });
      expect(g.harbors[h].condition).toBe('FUNCTIONAL');
      expect(g.harbors[h].rights).toEqual([]);
    }
    // First-round world raw supply: grain 8, iron 6, fuel 4 (F§3).
    const total = { grain: 0, iron: 0, fuel: 0 };
    for (const n of Object.values(g.nations)) {
      total.grain += n.ledger.production.grain;
      total.iron += n.ledger.production.iron;
      total.fuel += n.ledger.production.fuel;
    }
    expect(total).toEqual({ grain: 8, iron: 6, fuel: 4 });
  });
});
