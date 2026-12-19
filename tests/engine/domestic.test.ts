/** G4 (domestic operations), B5 (automatic grain), B12 (missed-submission defaults). */
import { describe, expect, it } from 'vitest';
import { Sim, stock } from './helpers.js';

function domestic() {
  const s = new Sim();
  s.advanceTo('DOMESTIC');
  return s;
}

describe('G4 Domestic operations', () => {
  it('eats min(2, grain) automatically and sells only whole surplus pairs (B5)', () => {
    const s = domestic();
    expect(s.inv('CONTINENTAL')).toEqual(stock(10, 5, 3, 1));
    s.reject('GRAIN_SURPLUS', 'CONTINENTAL', 'SUBMIT_DOMESTIC_ORDERS', { factoriesToRun: 0, grainPairsToSell: 2 });
    s.do('CONTINENTAL', 'SUBMIT_DOMESTIC_ORDERS', { factoriesToRun: 0, grainPairsToSell: 1 });
    s.advance();
    // 10 + 2 food + 1 grain sale − 1 upkeep; G5 − 2 eaten − 2 sold = 1 odd grain left.
    expect(s.inv('CONTINENTAL')).toEqual(stock(12, 1, 3, 1));
    const L = s.nation('CONTINENTAL').ledger;
    expect([L.grainConsumed, L.foodRevenue, L.externalGrainSold, L.grainSaleRevenue]).toEqual([2, 2, 2, 1]);
    // Iron has 1 grain: eats 1, earns 1.
    expect(s.nation('IRON').ledger.grainConsumed).toBe(1);
  });

  it('runs a factory only with both inputs, deducting them once', () => {
    const s = domestic();
    s.reject('FACTORY_INPUTS', 'AZHAR', 'SUBMIT_DOMESTIC_ORDERS', { factoriesToRun: 1, grainPairsToSell: 0 }); // no factory
    s.reject('FACTORY_INPUTS', 'MERIDIAN', 'SUBMIT_DOMESTIC_ORDERS', { factoriesToRun: 2, grainPairsToSell: 0 }); // only I1/F1
    s.do('MERIDIAN', 'SUBMIT_DOMESTIC_ORDERS', { factoriesToRun: 1, grainPairsToSell: 0 });
    s.do('MERIDIAN', 'SUBMIT_DOMESTIC_ORDERS', { factoriesToRun: 1, grainPairsToSell: 0 }); // resubmission replaces
    s.advance();
    // 14 + 2 food + 5 factory − 1 upkeep; I1/F1 → I0/F0 exactly once.
    expect(s.inv('MERIDIAN')).toEqual(stock(20, 1, 0, 0));
    expect(s.nation('MERIDIAN').ledger.factoriesRun).toBe(1);
  });

  it('lets a factory stand idle voluntarily', () => {
    const s = domestic();
    s.do('IRON', 'SUBMIT_DOMESTIC_ORDERS', { factoriesToRun: 0, grainPairsToSell: 0 });
    s.advance();
    expect(s.inv('IRON')).toEqual(stock(10, 0, 5, 1));
  });

  it('B12: a missed phase-3 submission runs every factory inputs allow and sells no grain', () => {
    const s = domestic();
    s.advance();
    expect(s.inv('MERIDIAN')).toEqual(stock(20, 1, 0, 0));
    expect(s.inv('IRON')).toEqual(stock(10 + 1 + 5 - 1, 0, 4, 0));
    expect(s.inv('CONTINENTAL').grain).toBe(3);
    const ev = s.eventsOfType('DOMESTIC_INCOME').find((e) => e.data['nation'] === 'IRON')!;
    expect(ev.data['defaulted']).toBe(true);
  });
});
