/** Ruleset v0.2 (playtest 2): outside market and automatic shipping. v0.1 behaviour is pinned elsewhere. */
import { describe, expect, it } from 'vitest';
import { createGame } from '../../src/engine/engine.js';
import { netOperatingIncome, utilizationPoints } from '../../src/engine/scoring.js';
import { RULES_V0_1, RULES_V0_2 } from '../../src/scenario/rulesets.js';
import { Sim } from './helpers.js';

const v02 = () => new Sim(createGame(RULES_V0_2.version));

describe('v0.2 rulesets', () => {
  it('keeps v0.1 as the default and leaves its start untouched', () => {
    expect(createGame().scenarioVersion).toBe(RULES_V0_1.version);
    const a = createGame(RULES_V0_1.version);
    const b = createGame(RULES_V0_2.version);
    for (const n of ['IRON', 'MERIDIAN', 'CONTINENTAL', 'AZHAR'] as const) {
      expect(b.nations[n].inventory).toEqual(a.nations[n].inventory);
      expect(b.nations[n].assets).toEqual(a.nations[n].assets); // no nation gains a factory
    }
  });

  it('refuses market orders in a v0.1 game', () => {
    const s = new Sim();
    s.advanceTo('DOMESTIC');
    s.reject('NO_MARKET', 'MERIDIAN', 'SUBMIT_DOMESTIC_ORDERS', { factoriesToRun: 1, grainPairsToSell: 0, marketBuy: { iron: 1 } });
  });
});

describe('v0.2 outside market', () => {
  it("lets Meridian run its second factory in round 1 by buying the missing inputs", () => {
    const s = v02();
    s.advanceTo('DOMESTIC');
    const before = s.inv('MERIDIAN'); // 14 capital, 3 grain, 1 iron, 1 fuel
    s.reject('FACTORY_INPUTS', 'MERIDIAN', 'SUBMIT_DOMESTIC_ORDERS', { factoriesToRun: 2, grainPairsToSell: 0 });
    s.do('MERIDIAN', 'SUBMIT_DOMESTIC_ORDERS', { factoriesToRun: 2, grainPairsToSell: 0, marketBuy: { iron: 1, fuel: 1 } });
    s.advance();
    const L = s.nation('MERIDIAN').ledger;
    expect(L.market).toEqual({ bought: { grain: 0, iron: 1, fuel: 1 }, buyCost: 6, sold: { grain: 0, iron: 0, fuel: 0 }, saleRevenue: 0 });
    expect(L.factoriesRun).toBe(2);
    // -6 market, +2 food, +10 factories, -1 home upkeep
    expect(s.inv('MERIDIAN').capital - before.capital).toBe(-6 + 2 + 10 - 1);
    expect(netOperatingIncome(L)).toBe(5);
  });

  it('sells iron and fuel in lots of 3 for 1 capital, after factories', () => {
    const s = v02();
    s.advanceTo('DOMESTIC');
    // Iron Republic: 5 iron, 1 fuel. Runs its factory (1 iron), 4 left: one lot of 3.
    s.reject('MARKET_GOODS', 'IRON', 'SUBMIT_DOMESTIC_ORDERS', { factoriesToRun: 1, grainPairsToSell: 0, marketSellLots: { iron: 2 } });
    s.do('IRON', 'SUBMIT_DOMESTIC_ORDERS', { factoriesToRun: 1, grainPairsToSell: 0, marketSellLots: { iron: 1 } });
    s.advance();
    const L = s.nation('IRON').ledger;
    expect(s.inv('IRON').iron).toBe(1);
    expect(L.market!.sold.iron).toBe(3);
    expect(L.market!.saleRevenue).toBe(1);
    // Sold goods count as used production, like exports and grain sales.
    expect(utilizationPoints(L)).toBe(4 + 2 * Math.min(4, 1 + 3));
  });

  it('refuses purchases the nation cannot pay for', () => {
    const s = v02();
    s.advanceTo('DOMESTIC');
    s.reject('MARKET_FUNDS', 'AZHAR', 'SUBMIT_DOMESTIC_ORDERS', { factoriesToRun: 0, grainPairsToSell: 0, marketBuy: { iron: 4 } }); // 12 > 10
  });

  it('keeps trade cheaper than the market for a factory input', () => {
    const m = RULES_V0_2.market!;
    // Buying one input and running a factory still pays (5 - 3), buying both barely does not (5 - 6):
    expect(5 - m.buyPrice.fuel).toBeGreaterThan(0);
    expect(5 - m.buyPrice.iron - m.buyPrice.fuel).toBeLessThan(0);
    // Selling to the market returns a third of a capital per unit; any trade above that beats it.
    expect(1 / m.sellLot.fuel).toBeLessThan(1);
  });
});

describe('v0.2 automatic shipping', () => {
  it('ships with the sender first, then the receiver, when no carrier is named', () => {
    const s = v02();
    s.advance(); // DIPLOMACY
    // Azhar sends 5 fuel to Iron for 5 capital. Azhar has 3 capacity, Iron 3.
    s.trade('AZHAR', { counterparty: 'IRON', give: { fuel: 5 }, receive: { capital: 5 } });
    const t = s.game.trades[0]!;
    expect(t.carrier).toBeNull();
    expect(t.carriage).toEqual([
      { nation: 'AZHAR', units: 3 },
      { nation: 'IRON', units: 2 },
    ]);
    s.advance();
    expect(s.nation('AZHAR').shipping.used).toBe(3);
    expect(s.nation('IRON').shipping.used).toBe(2);
  });

  it('asks for a third carrier when both parties are full', () => {
    const s = v02();
    s.advance();
    s.give('AZHAR', { fuel: 3 }); // 8 fuel
    s.do('AZHAR', 'PROPOSE_TRADE', { counterparty: 'IRON', give: { fuel: 7 }, receive: { capital: 7 } });
    s.reject('INSUFFICIENT_CAPACITY', 'IRON', 'ACCEPT_TRADE', { tradeId: s.game.trades[0]!.id });
    // A named third-party carrier with a fee still works exactly as in v0.1.
    s.trade('AZHAR', { counterparty: 'IRON', give: { fuel: 6 }, receive: { capital: 6 }, carrier: 'MERIDIAN', fee: 1, feePayer: 'IRON' });
    s.advance();
    expect(s.nation('MERIDIAN').shipping.used).toBe(6);
    expect(s.nation('MERIDIAN').ledger.tradeNetCapital).toBe(1);
  });

  it('counts auto-shipped capacity as committed until the trade settles', () => {
    const s = v02();
    s.advance();
    s.trade('IRON', { counterparty: 'AZHAR', give: { iron: 3 }, receive: { fuel: 3 } }); // 6 units: Iron 3, Azhar 3
    s.do('IRON', 'PROPOSE_TRADE', { counterparty: 'CONTINENTAL', give: { iron: 1 }, receive: { capital: 2 } });
    // Iron and Continental: Iron is full, Continental carries.
    s.do('CONTINENTAL', 'ACCEPT_TRADE', { tradeId: s.game.trades[1]!.id });
    expect(s.game.trades[1]!.carriage).toEqual([{ nation: 'CONTINENTAL', units: 1 }]);
  });
});
