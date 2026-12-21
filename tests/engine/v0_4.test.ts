/** Ruleset v0.4: v0.3 plus a split carrier fee. */
import { describe, expect, it } from 'vitest';
import { runCampaign } from '../../src/bots/campaign.js';
import { createGame } from '../../src/engine/engine.js';
import type { Trade } from '../../src/engine/types.js';
import { feePaid, feeTransfers } from '../../src/engine/util.js';
import { NATION_IDS } from '../../src/scenario/meridian-strait.v0_1.js';
import { RULES_V0_3, RULES_V0_4 } from '../../src/scenario/rulesets.js';
import { Sim } from './helpers.js';

const t = (o: Partial<Trade>): Trade => ({ fee: 0, feePayer: null, carrier: null, units: 0, parties: ['AZHAR', 'CONTINENTAL'], ...o }) as Trade;
const sim = (v: string) => {
  const s = new Sim(createGame(v));
  s.advanceTo('DIPLOMACY');
  for (const n of NATION_IDS) s.give(n, { grain: 4, iron: 4, fuel: 4 });
  return s;
};
const totalCapital = (s: Sim) => NATION_IDS.reduce((a, n) => a + s.inv(n).capital, 0);

describe('ruleset v0.4: split carrier fee', () => {
  it('splits half each, the proposer paying the odd 1', () => {
    const x = t({ fee: 75, feePayer: 'SPLIT', units: 3, carrier: 'MERIDIAN' });
    expect(feeTransfers(x)).toEqual([
      { from: 'AZHAR', to: 'MERIDIAN', amount: 38 },
      { from: 'CONTINENTAL', to: 'MERIDIAN', amount: 37 },
    ]);
    expect(feePaid(x, 'IRON')).toBe(0);
    expect(feePaid(t({ fee: 75, feePayer: 'SPLIT', units: 3 }), 'CONTINENTAL')).toBe(37); // before carriers are known
  });

  it('a half paid by the side that carries stays with it', () => {
    const x = t({ fee: 100, feePayer: 'SPLIT', units: 4, carriage: [{ nation: 'AZHAR', units: 4 }] });
    expect(feeTransfers(x)).toEqual([{ from: 'CONTINENTAL', to: 'AZHAR', amount: 50 }]);
  });

  it('v0.3 refuses a split', () => {
    sim(RULES_V0_3.version).reject('BAD_FEE_PAYER', 'AZHAR', 'PROPOSE_TRADE', { counterparty: 'MERIDIAN', give: { fuel: 1 }, receive: { grain: 2 }, fee: 75, feePayer: 'SPLIT' });
  });

  it('delivers a split fee to a third-party carrier, capital conserved', () => {
    const s = sim(RULES_V0_4.version);
    const before = { AZHAR: s.inv('AZHAR').capital, MERIDIAN: s.inv('MERIDIAN').capital, IRON: s.inv('IRON').capital };
    const total = totalCapital(s);
    s.trade('AZHAR', { counterparty: 'MERIDIAN', give: { fuel: 1 }, receive: { grain: 2 }, carrier: 'IRON', fee: 75, feePayer: 'SPLIT' });
    s.advance();
    expect(s.inv('AZHAR').capital - before.AZHAR).toBe(-38);
    expect(s.inv('MERIDIAN').capital - before.MERIDIAN).toBe(-37);
    expect(s.inv('IRON').capital - before.IRON).toBe(75);
    expect(totalCapital(s)).toBe(total);
  });

  it('computer players finish whole games', () => {
    for (const seed of [1, 2, 3]) {
      const r = runCampaign(RULES_V0_4.version, seed, {});
      expect(r.tradesSettled).toBeGreaterThan(0);
    }
  });
});
