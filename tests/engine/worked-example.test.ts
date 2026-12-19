/** G12 / S1: the F§11 first-round worked example, played through real commands. */
import { describe, expect, it } from 'vitest';
import { netOperatingIncome } from '../../src/engine/scoring.js';
import { Sim, stock } from './helpers.js';

describe('G12/S1 First-round worked example (F§11)', () => {
  it('Iron Republic reaches 17 capital G0/I2/F0, net income +7, then 12 capital G0/I0/F0 after ordering a factory', () => {
    const s = new Sim();
    // Start: 10 capital, G1/I1/F1; raw production +4 iron → I5.
    expect(s.nation('IRON').ledger.start).toEqual(stock(10, 1, 1, 1));
    expect(s.inv('IRON')).toEqual(stock(10, 1, 5, 1));

    s.advance(); // → DIPLOMACY
    // Sells 2 iron for 3 capital (Meridian buys and carries).
    s.trade('IRON', { counterparty: 'MERIDIAN', give: { iron: 2 }, receive: { capital: 3 }, carrier: 'MERIDIAN' });
    // Buys 1 grain for 1 capital (from Continental); Meridian carries for 1 capital paid by Iron.
    s.trade('IRON', { counterparty: 'CONTINENTAL', give: { capital: 1 }, receive: { grain: 1 }, carrier: 'MERIDIAN', fee: 1, feePayer: 'IRON' });

    s.advance(); // settle → DOMESTIC
    expect(s.inv('IRON')).toEqual(stock(11, 2, 3, 1));
    expect(s.nation('MERIDIAN').shipping.used).toBe(3); // all three goods use Meridian's capacity

    s.do('IRON', 'SUBMIT_DOMESTIC_ORDERS', { factoriesToRun: 1, grainPairsToSell: 0 });
    s.advance(); // consume, factory, upkeep → ORDERS
    expect(s.inv('IRON')).toEqual(stock(17, 0, 2, 0));
    expect(netOperatingIncome(s.nation('IRON').ledger)).toBe(7);

    s.do('IRON', 'SUBMIT_INVESTMENT_ORDERS', { builds: { factory: 1 }, restorations: [] });
    s.advance(); // pay → RESOLUTION
    expect(s.inv('IRON')).toEqual(stock(12, 0, 0, 0));
    expect(s.nation('IRON').assets.factory).toBe(1); // pending until round 2
    expect(s.record(1).nations.IRON.netOperatingIncome).toBe(7);

    s.advance(); // round 2 briefing
    expect(s.nation('IRON').assets.factory).toBe(2);
  });
});
