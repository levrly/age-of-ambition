/** G11 (scoring), B4 (utilization), D6 (precision, ties), N1 (broad standings). */
import { describe, expect, it } from 'vitest';
import { netOperatingIncome, rankScores, scoreFromInputs, utilizationPoints } from '../../src/engine/scoring.js';
import { emptyLedger, zeroStock } from '../../src/engine/util.js';
import { Sim } from './helpers.js';

const inputs = (over: Partial<Parameters<typeof scoreFromInputs>[1]> = {}) => ({
  utilization: [12, 16] as [number, number],
  income: [5, 7] as [number, number],
  finalCapital: 14,
  harbors: { MARAVIA: [15, 20] as [number, number], ESTORIA: [5, 5] as [number, number] },
  paidGroupsAtEnd: 2,
  ...over,
});

describe('G11 Scoring', () => {
  it('reproduces the F§9 worked example: 33 + 22.5 + 10 = 65.5', () => {
    const s = scoreFromInputs('IRON', inputs());
    expect(s.utilizedInfrastructure).toBe(14);
    expect(s.netIncomePoints).toBe(12);
    expect(s.reserves).toBe(7);
    expect(s.economic).toBe(33);
    expect(s.harbors).toEqual({ MARAVIA: 17.5, ESTORIA: 5 });
    expect(s.strategic).toBe(22.5);
    expect(s.military).toBe(10);
    expect(s.total).toBe(65.5);
  });

  it('applies the 20/20/10/20/20/10 caps and the income floor', () => {
    const s = scoreFromInputs('IRON', inputs({ income: [15, 20], finalCapital: 31, paidGroupsAtEnd: 3 }));
    expect(s.netIncomePoints).toBe(20);
    expect(s.reserves).toBe(10);
    expect(s.military).toBe(10);
    expect(scoreFromInputs('IRON', inputs({ income: [-4, 1] })).netIncomePoints).toBe(0);
    expect(scoreFromInputs('IRON', inputs({ finalCapital: 15 })).reserves).toBe(7); // round down
    expect(scoreFromInputs('IRON', inputs({ income: [3, 4] })).netIncomePoints).toBe(7); // precision kept
  });

  it('B4: credits utilization per unit, capped by own production, with no credit for imports', () => {
    const L = emptyLedger(zeroStock());
    L.production = { grain: 4, iron: 4, fuel: 0 };
    L.domesticUse = { grain: 2, iron: 1, fuel: 2 }; // the fuel was imported: no fuel production, so no credit
    L.exports = { grain: 1, iron: 0, fuel: 0 };
    L.imports = { grain: 0, iron: 0, fuel: 2 };
    L.factoriesRun = 1;
    // 4 (factory) + grain min(4, 3)·2 = 6 + iron min(4, 1)·2 = 2 + fuel 0
    expect(utilizationPoints(L)).toBe(12);
    L.externalGrainSold = 2; // grain now fully used: min(4, 5)
    expect(utilizationPoints(L)).toBe(14);
    L.factoriesRun = 5;
    expect(utilizationPoints(L)).toBe(20); // capped at 20 per round
  });

  it('net operating income counts signed trade transfers and fees, excluding investments, concessions, restoration and refunds', () => {
    const L = emptyLedger(zeroStock());
    Object.assign(L, { foodRevenue: 2, factoryRevenue: 5, harborCommercialIncome: 2, tradeNetCapital: -3, grainSaleRevenue: 1, upkeepPaid: 3, occupationPaid: 2 });
    L.excluded = { investments: 9, concessionPayments: 6, restoration: 2, refunds: 6 };
    expect(netOperatingIncome(L)).toBe(2 + 5 + 2 - 3 + 1 - 3 - 2);
  });

  it('D6: ties break on economic, then strategic, then share the win', () => {
    const a = scoreFromInputs('IRON', inputs());
    const b = { ...scoreFromInputs('MERIDIAN', inputs()), economic: 34, strategic: 21.5 };
    const c = { ...scoreFromInputs('AZHAR', inputs()), economic: 33, strategic: 22.5 };
    const d = { ...scoreFromInputs('CONTINENTAL', inputs()), total: 60 };
    const ranked = Object.fromEntries(rankScores([a, b, c, d]).map((x) => [x.nation, x.rank]));
    expect(ranked).toEqual({ MERIDIAN: 1, IRON: 2, AZHAR: 2, CONTINENTAL: 4 });
  });

  it('scores only rounds 4 and 5 and excludes nonoperational assets and groups', () => {
    const s = new Sim();
    s.advanceTo('ORDERS', 4);
    s.give('IRON', { capital: 20, iron: 10 });
    s.do('IRON', 'SUBMIT_INVESTMENT_ORDERS', { builds: { group: 1 }, restorations: [] }); // active round 5
    s.advanceTo('ORDERS', 5);
    s.do('IRON', 'SUBMIT_INVESTMENT_ORDERS', { builds: { group: 1 }, restorations: [] }); // never active
    s.advanceTo('FINAL', 5);
    const r = s.game.result!;
    expect(r.scores.IRON.military).toBe(10);
    const rec4 = s.record(4).nations.IRON;
    const rec5 = s.record(5).nations.IRON;
    expect(r.scores.IRON.utilizedInfrastructure).toBe((rec4.utilization + rec5.utilization) / 2);
    expect(r.scores.IRON.netIncomeAverage).toBe((rec4.netOperatingIncome + rec5.netOperatingIncome) / 2);
  });

  it('N1: publishes broad standings (High/Middle/Low labels only) after rounds 2 and 3', () => {
    const s = new Sim();
    s.advanceTo('RESOLUTION', 3);
    const ev = s.eventsOfType('BROAD_STANDINGS');
    expect(ev.map((e) => e.round)).toEqual([2, 3]);
    for (const e of ev) {
      const labels = Object.values(e.data['standings'] as Record<string, string>);
      expect(labels.every((l) => ['HIGH', 'MIDDLE', 'LOW'].includes(l))).toBe(true);
      expect(JSON.stringify(e.data)).not.toMatch(/\d+\.\d|total/);
    }
  });
});
