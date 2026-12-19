/** G6 (asset activation and costs), G5 (merchant capacity), B13 (round-5 builds). */
import { describe, expect, it } from 'vitest';
import { Sim, stock } from './helpers.js';

describe('G6 Assets', () => {
  it('activates in round N+1, never produces in round N, and pays exact costs', () => {
    const s = new Sim();
    s.advanceTo('ORDERS');
    expect(s.inv('CONTINENTAL')).toEqual(stock(11, 3, 3, 1));
    s.do('CONTINENTAL', 'SUBMIT_INVESTMENT_ORDERS', { builds: { farm: 1, mine: 1 }, restorations: [] });
    s.advance();
    expect(s.inv('CONTINENTAL')).toEqual(stock(11 - 8, 3, 1, 1));
    expect(s.nation('CONTINENTAL').assets).toMatchObject({ farm: 2, mine: 1 });
    expect(s.record(1).nations.CONTINENTAL.utilization).toBeLessThanOrEqual(20);
    s.advance(); // round 2 briefing
    expect(s.nation('CONTINENTAL').assets).toMatchObject({ farm: 3, mine: 2 });
    expect(s.nation('CONTINENTAL').ledger.production).toEqual({ grain: 6, iron: 4, fuel: 0 });
  });

  it('charges each investment exactly per F§6', () => {
    const cases: [string, 'farm' | 'mine' | 'well' | 'factory' | 'merchant' | 'group', 'IRON' | 'AZHAR', number, number][] = [
      ['farm', 'farm', 'IRON', 4, 1],
      ['mine', 'mine', 'IRON', 4, 1],
      ['well', 'well', 'AZHAR', 5, 1],
      ['factory', 'factory', 'IRON', 5, 2],
      ['merchant', 'merchant', 'IRON', 3, 1],
      ['group', 'group', 'IRON', 5, 2],
    ];
    for (const [, kind, n, capital, iron] of cases) {
      const s = new Sim();
      s.advanceTo('ORDERS');
      s.give(n, { capital: 10, iron: 5 });
      const before = s.inv(n);
      s.do(n, 'SUBMIT_INVESTMENT_ORDERS', { builds: { [kind]: 1 }, restorations: [] });
      s.advance();
      expect(before.capital - s.inv(n).capital, kind).toBe(capital);
      expect(before.iron - s.inv(n).iron, kind).toBe(iron);
    }
  });

  it('enforces mine and well eligibility and affordability', () => {
    const s = new Sim();
    s.advanceTo('ORDERS');
    s.reject('NOT_ELIGIBLE', 'MERIDIAN', 'SUBMIT_INVESTMENT_ORDERS', { builds: { mine: 1 }, restorations: [] });
    s.reject('NOT_ELIGIBLE', 'IRON', 'SUBMIT_INVESTMENT_ORDERS', { builds: { well: 1 }, restorations: [] });
    s.reject('NOT_ELIGIBLE', 'CONTINENTAL', 'SUBMIT_INVESTMENT_ORDERS', { builds: { well: 1 }, restorations: [] });
    s.reject('INSUFFICIENT_IRON', 'AZHAR', 'SUBMIT_INVESTMENT_ORDERS', { builds: { factory: 1 }, restorations: [] });
    s.reject('INSUFFICIENT_CAPITAL', 'IRON', 'SUBMIT_INVESTMENT_ORDERS', { builds: { farm: 4 }, restorations: [] });
    s.reject('BAD_BUILD', 'IRON', 'SUBMIT_INVESTMENT_ORDERS', { builds: { castle: 1 } as never, restorations: [] });
    s.do('AZHAR', 'SUBMIT_INVESTMENT_ORDERS', { builds: { well: 1 }, restorations: [] });
  });

  it('G5: a merchant expansion adds 2 capacity from the next round', () => {
    const s = new Sim();
    s.advanceTo('ORDERS');
    s.do('IRON', 'SUBMIT_INVESTMENT_ORDERS', { builds: { merchant: 1 }, restorations: [] });
    s.advance();
    expect(s.nation('IRON').shipping.capacity).toBe(3);
    s.advance();
    expect(s.nation('IRON').shipping.capacity).toBe(5);
  });

  it('a purchased group appears at home next round and must pay upkeep before it can act', () => {
    const s = new Sim();
    s.advanceTo('ORDERS');
    s.do('IRON', 'SUBMIT_INVESTMENT_ORDERS', { builds: { group: 1 }, restorations: [] });
    s.advanceTo('BRIEFING', 2);
    const g2 = s.nation('IRON').groups.find((g) => g.id === 'IRON-G2')!;
    expect(g2.location).toBe('HOME');
    expect(g2.upkeepPaidRound).toBeNull();
    s.advanceTo('ORDERS', 2);
    expect(s.nation('IRON').groups.find((g) => g.id === 'IRON-G2')!.upkeepPaidRound).toBe(2);
  });

  it('B13: a round-5 build is paid, never activates and does not score', () => {
    const s = new Sim();
    s.advanceTo('ORDERS', 5);
    s.give('IRON', { capital: 20, iron: 4 });
    const before = s.inv('IRON');
    const ev = s.do('IRON', 'SUBMIT_INVESTMENT_ORDERS', { builds: { group: 1, farm: 1 }, restorations: [] });
    expect(ev[0]!.data['lastRound']).toBe(true);
    s.advance();
    expect(before.capital - s.inv('IRON').capital).toBe(9);
    s.advance(); // FINAL
    expect(s.game.phase).toBe('FINAL');
    expect(s.nation('IRON').groups).toHaveLength(1);
    expect(s.nation('IRON').assets.farm).toBe(0);
    expect(s.game.result!.scores.IRON.military).toBeLessThanOrEqual(5);
  });
});
