/** Ruleset v0.3: capital counted in hundreds, and a standard carrier fee on every shipment of goods. */
import { describe, expect, it } from 'vitest';
import { runCampaign } from '../../src/bots/campaign.js';
import { createGame } from '../../src/engine/engine.js';
import { incomePoints, reservesPoints } from '../../src/engine/scoring.js';
import type { NationId } from '../../src/engine/types.js';
import { S, withScenario } from '../../src/scenario/active.js';
import { NATION_IDS } from '../../src/scenario/meridian-strait.v0_1.js';
import { RULES_V0_2, RULES_V0_3 } from '../../src/scenario/rulesets.js';
import { Sim } from './helpers.js';

const V3 = RULES_V0_3.version;
const v03 = () => new Sim(createGame(V3));
const totalCapital = (s: Sim) => NATION_IDS.reduce((a, n) => a + s.inv(n).capital, 0);

describe('v0.3 capital in hundreds', () => {
  it('starts every nation with 100 times the capital, and the same goods', () => {
    const a = createGame(RULES_V0_2.version);
    const b = createGame(V3);
    for (const n of NATION_IDS) {
      expect(b.nations[n].inventory.capital).toBe(a.nations[n].inventory.capital * 100);
      expect({ ...b.nations[n].inventory, capital: 0 }).toEqual({ ...a.nations[n].inventory, capital: 0 });
    }
  });

  it('multiplies prices and costs by 100 and leaves the shared table untouched', () => {
    withScenario(V3, () => {
      expect(S.investments.factory).toEqual({ capital: 500, iron: 2 });
      expect(S.tiers.SECURED.price).toBe(300);
      expect(S.tiers.PRIMARY.minBid).toBe(600);
      expect(S.military.foreignUpkeep).toBe(200);
    });
    expect(S.investments.factory.capital).toBe(5); // outside any game: v0.1 numbers
  });

  it('scores the same points for the same wealth', () => {
    for (const old of [0, 3, 10, 17, 40]) {
      const p2 = withScenario(RULES_V0_2.version, () => [reservesPoints(old), incomePoints(old / 2)]);
      const p3 = withScenario(V3, () => [reservesPoints(old * 100), incomePoints((old / 2) * 100)]);
      expect(p3).toEqual(p2);
    }
  });

  it('sells market lots for 100 capital', () => {
    const s = v03();
    s.advanceTo('DOMESTIC');
    const before = s.inv('IRON').capital;
    s.do('IRON', 'SUBMIT_DOMESTIC_ORDERS', { factoriesToRun: 1, grainPairsToSell: 0, marketSellLots: { iron: 1 } });
    s.advance();
    expect(s.nation('IRON').ledger.market!.saleRevenue).toBe(100);
    expect(s.inv('IRON').capital).toBeGreaterThan(before);
  });
});

describe('v0.3 carrier fee', () => {
  const ready = () => {
    const s = v03();
    s.advanceTo('DIPLOMACY');
    for (const n of NATION_IDS) s.give(n, { grain: 4, iron: 4, fuel: 4 });
    return s;
  };

  it('needs at least 25 a unit of goods, paid by one of the two parties', () => {
    const s = ready();
    const base = { counterparty: 'MERIDIAN' as NationId, give: { fuel: 1, capital: 200 }, receive: { grain: 2 } };
    s.reject('FEE_TOO_LOW', 'AZHAR', 'PROPOSE_TRADE', { ...base, fee: 50, feePayer: 'AZHAR' });
    s.reject('BAD_FEE_PAYER', 'AZHAR', 'PROPOSE_TRADE', { ...base, fee: 75 });
    s.reject('BAD_FEE_PAYER', 'AZHAR', 'PROPOSE_TRADE', { ...base, carrier: 'IRON', fee: 75, feePayer: 'IRON' });
    s.reject('FEE_WITHOUT_GOODS', 'AZHAR', 'PROPOSE_TRADE', { counterparty: 'MERIDIAN', give: { capital: 200 }, receive: {}, fee: 25, feePayer: 'AZHAR' });
    s.do('AZHAR', 'PROPOSE_TRADE', { counterparty: 'MERIDIAN', give: { capital: 200 }, receive: {} }); // capital alone ships free
  });

  it('pays a third-party carrier once, with a surcharge above the standard fee (the UI pack example)', () => {
    const s = ready();
    const before = { AZHAR: s.inv('AZHAR'), MERIDIAN: s.inv('MERIDIAN'), IRON: s.inv('IRON') };
    const total = totalCapital(s);
    s.trade('AZHAR', { counterparty: 'MERIDIAN', give: { capital: 200, fuel: 1 }, receive: { grain: 2 }, carrier: 'IRON', fee: 100, feePayer: 'AZHAR' });
    s.advance(); // Negotiate ends: delivered
    expect(s.inv('AZHAR').capital - before.AZHAR.capital).toBe(-300);
    expect(s.inv('AZHAR').grain - before.AZHAR.grain).toBe(2);
    expect(s.inv('AZHAR').fuel - before.AZHAR.fuel).toBe(-1);
    expect(s.inv('MERIDIAN').capital - before.MERIDIAN.capital).toBe(200);
    expect(s.inv('IRON').capital - before.IRON.capital).toBe(100);
    expect(totalCapital(s)).toBe(total);
  });

  it('a payer that carries the goods itself pays nobody', () => {
    const s = ready();
    const iron = s.inv('IRON').capital;
    const meridian = s.inv('MERIDIAN').capital;
    // Iron sends 2 iron and carries both units on its own ships (automatic shipping: the sender first).
    s.trade('IRON', { counterparty: 'MERIDIAN', give: { iron: 2 }, receive: { capital: 300 }, fee: 50, feePayer: 'IRON' });
    s.advance();
    expect(s.inv('IRON').capital - iron).toBe(300);
    expect(s.inv('MERIDIAN').capital - meridian).toBe(-300);
  });

  it('the other party pays the carrying sender', () => {
    const s = ready();
    const iron = s.inv('IRON').capital;
    const meridian = s.inv('MERIDIAN').capital;
    s.trade('IRON', { counterparty: 'MERIDIAN', give: { iron: 2 }, receive: { capital: 300 }, fee: 50, feePayer: 'MERIDIAN' });
    s.advance();
    expect(s.inv('IRON').capital - iron).toBe(350);
    expect(s.inv('MERIDIAN').capital - meridian).toBe(-350);
  });

  it('splits the fee by units when both sides carry, and the payer keeps its own share', () => {
    const s = ready();
    const iron = s.inv('IRON').capital;
    const meridian = s.inv('MERIDIAN').capital;
    const total = totalCapital(s);
    // 5 units; Iron (sender) has 3 shipping, so Meridian carries 2. Meridian pays 125: Iron's 3 units earn 75.
    s.trade('IRON', { counterparty: 'MERIDIAN', give: { iron: 4, fuel: 1 }, receive: { capital: 500 }, fee: 125, feePayer: 'MERIDIAN' });
    const t = s.game.trades.find((x) => x.status === 'LOCKED')!;
    expect(t.carriage).toEqual([
      { nation: 'IRON', units: 3 },
      { nation: 'MERIDIAN', units: 2 },
    ]);
    s.advance();
    expect(s.inv('IRON').capital - iron).toBe(575);
    expect(s.inv('MERIDIAN').capital - meridian).toBe(-575);
    expect(totalCapital(s)).toBe(total);
  });
});

describe('v0.3 with computer players', () => {
  it('plays whole games to the end at both levels', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      for (const level of ['steady', 'competitive'] as const) {
        const r = runCampaign(V3, seed, Object.fromEntries(NATION_IDS.map((n) => [n, level])));
        expect(r.version).toBe(V3);
        expect(r.tradesSettled).toBeGreaterThan(0);
        for (const n of NATION_IDS) expect(r.scores[n]).toBeGreaterThan(0);
      }
    }
  });
});
