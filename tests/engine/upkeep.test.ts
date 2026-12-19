/** G7 (group upkeep and operation fuel), B6 (shortfall order), D8 (foreign upkeep). */
import { describe, expect, it } from 'vitest';
import { Sim, stock } from './helpers.js';

describe('G7 Upkeep', () => {
  it('charges 1 at home and 2 per group stationed at a harbor, plus 2 occupation (D8, F§8)', () => {
    const s = new Sim();
    s.occupy('MARAVIA', 'IRON', 1);
    s.advanceTo('DOMESTIC');
    s.do('IRON', 'SUBMIT_DOMESTIC_ORDERS', { factoriesToRun: 0, grainPairsToSell: 0 });
    s.advance();
    const L = s.nation('IRON').ledger;
    expect(L.upkeepPaid).toBe(1 + 2);
    expect(L.occupationPaid).toBe(2);
    expect(s.inv('IRON').capital).toBe(10 + 1 - 5);
    expect(s.harbor('MARAVIA').maintainedRound).toBe(1);
  });

  it('makes an unpaid group inactive at home; it cannot act, then reactivates by paying next round', () => {
    const s = new Sim();
    s.advanceTo('DOMESTIC');
    s.patch((g) => {
      g.nations.IRON.inventory = stock(0, 0, 0, 0);
    });
    s.advance(); // domestic close: Iron earns nothing, cannot pay 1
    const grp = s.nation('IRON').groups[0]!;
    expect(grp.upkeepPaidRound).toBeNull();
    expect(grp.location).toBe('HOME');
    expect(s.inv('IRON').capital).toBe(0); // never negative
    expect(s.eventsOfType('GROUPS_INACTIVE')).toHaveLength(1);
    s.reject('GROUP_INACTIVE', 'IRON', 'SUBMIT_MILITARY_ORDERS', { assignments: { 'IRON-G1': { attack: 'MARAVIA' } } });
    s.advanceTo('DOMESTIC', 2); // round 2: 4 iron produced; default runs no factory (no fuel)
    s.give('IRON', { capital: 1 });
    s.advance();
    expect(s.nation('IRON').groups[0]!.upkeepPaidRound).toBe(2);
  });

  it('B6: pays harbor groups, then occupation, then home groups, stopping at the first item it cannot pay', () => {
    const s = new Sim();
    s.occupy('MARAVIA', 'IRON', 1);
    s.advanceTo('DOMESTIC');
    s.patch((g) => {
      g.nations.IRON.inventory = stock(3, 0, 0, 0);
    });
    s.advance();
    const iron = s.nation('IRON');
    const atHarbor = iron.groups.find((g) => g.id === 'IRON-G2')!;
    const home = iron.groups.find((g) => g.id === 'IRON-G1')!;
    expect(atHarbor.upkeepPaidRound).toBe(1); // paid 2
    expect(s.harbor('MARAVIA').occupationUnpaidRound).toBe(1); // 1 left, fee is 2
    expect(home.upkeepPaidRound).toBeNull(); // stops at first unpaid item even though 1 capital remains
    expect(iron.inventory.capital).toBe(1);
    s.advanceTo('RESOLUTION');
    expect(s.harbor('MARAVIA').control).toEqual({ kind: 'NEUTRAL' }); // D5: reverts at resolution
    expect(s.record(1).nations.IRON.harborPoints.MARAVIA).toBe(0);
  });

  it('B6: a player may reorder payments', () => {
    const s = new Sim();
    s.occupy('MARAVIA', 'IRON', 1);
    s.advanceTo('DOMESTIC');
    s.patch((g) => {
      g.nations.IRON.inventory = stock(3, 0, 0, 0);
    });
    s.do('IRON', 'SUBMIT_DOMESTIC_ORDERS', {
      factoriesToRun: 0,
      grainPairsToSell: 0,
      paymentPriority: [
        { kind: 'HOME_GROUPS' },
        { kind: 'HARBOR_GROUPS', harbor: 'MARAVIA' },
        { kind: 'OCCUPATION', harbor: 'MARAVIA' },
        { kind: 'HARBOR_GROUPS', harbor: 'ESTORIA' },
        { kind: 'OCCUPATION', harbor: 'ESTORIA' },
      ],
    });
    s.advance();
    const iron = s.nation('IRON');
    expect(iron.groups.map((g) => g.upkeepPaidRound)).toEqual([1, 1]);
    expect(iron.inventory.capital).toBe(0);
    expect(s.harbor('MARAVIA').occupationUnpaidRound).toBe(1);
  });

  it('rejects an incomplete or duplicated payment priority', () => {
    const s = new Sim();
    s.advanceTo('DOMESTIC');
    s.reject('BAD_PRIORITY', 'IRON', 'SUBMIT_DOMESTIC_ORDERS', { factoriesToRun: 0, grainPairsToSell: 0, paymentPriority: [{ kind: 'HOME_GROUPS' }] });
  });

  it('spends 1 fuel per attacking group; withdrawal is free', () => {
    const s = new Sim();
    s.addGroups('IRON', 1);
    s.occupy('ESTORIA', 'IRON', 1);
    s.give('IRON', { fuel: 3, capital: 10 });
    s.advanceTo('ORDERS');
    const fuel = s.inv('IRON').fuel;
    s.military('IRON', { 'IRON-G1': { attack: 'MARAVIA' }, 'IRON-G2': { attack: 'MARAVIA' }, 'IRON-G3': 'WITHDRAW' });
    s.military('IRON', { 'IRON-G1': { attack: 'MARAVIA' }, 'IRON-G2': { attack: 'MARAVIA' }, 'IRON-G3': 'WITHDRAW' }); // replaces, not doubles
    s.advance();
    expect(s.inv('IRON').fuel).toBe(fuel - 2);
    expect(s.nation('IRON').ledger.domesticUse.fuel).toBeGreaterThanOrEqual(2);
  });

  it('rejects an operation the nation cannot fuel', () => {
    const s = new Sim();
    s.advanceTo('ORDERS');
    expect(s.inv('IRON').fuel).toBe(0);
    s.reject('INSUFFICIENT_FUEL', 'IRON', 'SUBMIT_MILITARY_ORDERS', { assignments: { 'IRON-G1': { attack: 'MARAVIA' } } });
  });
});
