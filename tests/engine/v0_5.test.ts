/** Ruleset v0.5: raids at sea, escorts, public buildings. */
import { describe, expect, it } from 'vitest';
import { runCampaign } from '../../src/bots/campaign.js';
import { createGame } from '../../src/engine/engine.js';
import { projectFor } from '../../src/engine/projection.js';
import { lanesFor } from '../../src/engine/util.js';
import { NATION_IDS } from '../../src/scenario/meridian-strait.v0_1.js';
import { RULES_V0_4, RULES_V0_5 } from '../../src/scenario/rulesets.js';
import { Sim } from './helpers.js';

const V5 = RULES_V0_5.version;
const goodsTotal = (s: Sim) => NATION_IDS.reduce((a, n) => a + s.inv(n).grain + s.inv(n).iron + s.inv(n).fuel, 0);

/** Round 1 Negotiate with Iron raiding Continental's shipping from Maravia with `raiders` groups. */
const raided = (raiders: number, escortGroups = 0) => {
  const s = new Sim(createGame(V5));
  s.advanceTo('DIPLOMACY');
  for (const n of NATION_IDS) s.give(n, { grain: 4, iron: 4, fuel: 4 });
  s.occupy('MARAVIA', 'IRON', raiders);
  if (escortGroups) s.addGroups('CONTINENTAL', escortGroups);
  s.patch((g) => {
    g.sea = { round: g.round, raids: [{ nation: 'IRON', harbor: 'MARAVIA', target: 'CONTINENTAL' }], escorts: {} };
  });
  return s;
};

describe('v0.5 lanes', () => {
  it('Maravia guards the west, Estoria the east, both across the strait', () => {
    expect(lanesFor('IRON', 'CONTINENTAL')).toEqual(['MARAVIA']);
    expect(lanesFor('MERIDIAN', 'AZHAR')).toEqual(['ESTORIA']);
    expect(lanesFor('CONTINENTAL', 'AZHAR')).toEqual(['MARAVIA', 'ESTORIA']);
  });
});

describe('v0.5 raids', () => {
  it('a raid stronger than the escort captures the goods; the buyer still pays', () => {
    const s = raided(1);
    const before = { c: s.inv('CONTINENTAL'), a: s.inv('AZHAR'), i: s.inv('IRON') };
    const goods = goodsTotal(s);
    s.trade('CONTINENTAL', { counterparty: 'AZHAR', give: { grain: 2 }, receive: { capital: 300 }, fee: 50, feePayer: 'CONTINENTAL' });
    s.advance();
    expect(s.inv('CONTINENTAL').grain - before.c.grain).toBe(-2);
    expect(s.inv('AZHAR').grain - before.a.grain).toBe(0);
    expect(s.inv('IRON').grain - before.i.grain).toBe(2);
    expect(s.inv('AZHAR').capital).toBeLessThan(before.a.capital);
    expect(goodsTotal(s)).toBe(goods);
    expect(s.eventsOfType('SHIPMENT_CAPTURED')).toHaveLength(1);
  });

  it('an equal escort means the cargo sinks', () => {
    const s = raided(1, 1);
    s.do('CONTINENTAL', 'SET_ESCORTS', { groups: 1 });
    const goods = goodsTotal(s);
    const fuel = s.inv('CONTINENTAL').fuel;
    s.trade('CONTINENTAL', { counterparty: 'AZHAR', give: { grain: 2 }, receive: { capital: 300 }, fee: 50, feePayer: 'CONTINENTAL' });
    s.advance();
    expect(goodsTotal(s)).toBe(goods - 2 - 1); // 2 grain sunk, 1 fuel burned by the escort
    expect(s.inv('CONTINENTAL').fuel).toBe(fuel - 1);
    expect(s.eventsOfType('SHIPMENT_SUNK')).toHaveLength(1);
  });

  it('a stronger escort drives the raiders off and the goods arrive', () => {
    const s = raided(1, 2);
    s.do('CONTINENTAL', 'SET_ESCORTS', { groups: 2 });
    const a = s.inv('AZHAR').grain;
    s.trade('CONTINENTAL', { counterparty: 'AZHAR', give: { grain: 2 }, receive: { capital: 300 }, fee: 50, feePayer: 'CONTINENTAL' });
    s.advance();
    expect(s.inv('AZHAR').grain - a).toBe(2);
    expect(s.eventsOfType('RAID_REPELLED')).toHaveLength(1);
  });

  it('only the target, only on lanes past the harbor, never a trade with the raider itself', () => {
    const s = raided(1);
    const m = s.inv('MERIDIAN').fuel;
    const i = s.inv('IRON').grain;
    s.trade('AZHAR', { counterparty: 'MERIDIAN', give: { fuel: 1 }, receive: { capital: 300 }, fee: 25, feePayer: 'AZHAR' }); // east lane, not the target
    s.trade('CONTINENTAL', { counterparty: 'IRON', give: { grain: 1 }, receive: { capital: 200 }, fee: 25, feePayer: 'CONTINENTAL' }); // the raider is the buyer
    s.advance();
    expect(s.inv('MERIDIAN').fuel - m).toBe(1);
    expect(s.inv('IRON').grain - i).toBe(1);
    expect(s.eventsOfType('SHIPMENT_CAPTURED')).toHaveLength(0);
  });

  it('a raid is declared in Orders, announced to everyone, and needs a group at the harbor', () => {
    const s = new Sim(createGame(V5));
    s.advanceTo('ORDERS');
    s.occupy('MARAVIA', 'IRON', 1);
    s.patch((g) => {
      g.harbors.MARAVIA.occupationPaidRound = g.round;
      g.harbors.MARAVIA.maintainedRound = g.round;
    });
    s.reject('NOT_OCCUPIER', 'MERIDIAN', 'SUBMIT_MILITARY_ORDERS', { assignments: {}, raid: { harbor: 'MARAVIA', target: 'AZHAR' } });
    s.reject('NO_RAIDERS', 'IRON', 'SUBMIT_MILITARY_ORDERS', { assignments: { [s.groupIds('IRON', 'MARAVIA')[0]!]: 'WITHDRAW' }, raid: { harbor: 'MARAVIA', target: 'AZHAR' } });
    s.do('IRON', 'SUBMIT_MILITARY_ORDERS', { assignments: {}, raid: { harbor: 'MARAVIA', target: 'AZHAR' } });
    s.advanceTo('DIPLOMACY', 2);
    const d = s.eventsOfType('RAID_DECLARED');
    expect(d).toHaveLength(1);
    expect(d[0]!.visibility.scope).toBe('PUBLIC');
    expect(s.game.sea).toMatchObject({ round: 2, raids: [{ nation: 'IRON', harbor: 'MARAVIA', target: 'AZHAR' }] });
  });

  it('v0.4 has no raids or escorts', () => {
    const s = new Sim(createGame(RULES_V0_4.version));
    s.advanceTo('DIPLOMACY');
    s.reject('NO_RAIDS', 'AZHAR', 'SET_ESCORTS', { groups: 1 });
  });
});

describe('v0.5 public buildings', () => {
  it('every nation sees every nation\'s buildings; v0.4 does not', () => {
    expect(projectFor(createGame(V5), 'AZHAR').nations.IRON.assets).toMatchObject({ mine: 2, factory: 1 });
    expect(projectFor(createGame(RULES_V0_4.version), 'AZHAR').nations.IRON.assets).toBeUndefined();
  });
});

describe('v0.5 with computer players', () => {
  it('plays whole games to the end at both levels', () => {
    for (const seed of [1, 2, 3]) {
      for (const level of ['steady', 'competitive'] as const) {
        const r = runCampaign(V5, seed, Object.fromEntries(NATION_IDS.map((n) => [n, level])));
        expect(r.tradesSettled).toBeGreaterThan(0);
      }
    }
  });
});
