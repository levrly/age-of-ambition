/** G10 (occupation, restoration, interrupted contracts), S3 (refund edge), D5, B9, B10, B11. */
import { describe, expect, it } from 'vitest';
import { Sim, stock } from './helpers.js';

/** Iron captures Maravia with two groups in round 1 (keeps a third at home). Returns at round 1 RESOLUTION. */
function ironTakesMaravia(setup?: (s: Sim) => void) {
  const s = new Sim();
  s.addGroups('IRON', 2);
  s.addGroups('MERIDIAN', 1);
  setup?.(s);
  s.advanceTo('ORDERS');
  for (const n of ['IRON', 'MERIDIAN', 'AZHAR'] as const) s.give(n, { fuel: 4, capital: 10 });
  s.military('IRON', { 'IRON-G1': { attack: 'MARAVIA' }, 'IRON-G2': { attack: 'MARAVIA' } });
  s.advance();
  expect(s.harbor('MARAVIA').control).toMatchObject({ by: 'IRON', capturedRound: 1 });
  return s;
}

describe('G10 Occupation and restoration', () => {
  it('a maintained disrupted harbor gives +2 capacity, +0 commerce and 15 points from the next round', () => {
    const s = ironTakesMaravia();
    s.advance(); // round 2
    expect(s.nation('IRON').shipping.capacity).toBe(3 + 2);
    s.advanceTo('ORDERS', 2);
    const L = s.nation('IRON').ledger;
    expect(L.upkeepPaid).toBe(2 + 2 + 1);
    expect(L.occupationPaid).toBe(2);
    expect(L.harborCommercialIncome).toBe(0);
    s.advance();
    expect(s.record(1).nations.IRON.harborPoints.MARAVIA).toBe(0);
    expect(s.record(2).nations.IRON.harborPoints.MARAVIA).toBe(15);
    expect(s.record(2).nations.IRON.netOperatingIncome).toBe(L.foodRevenue + L.factoryRevenue + L.tradeNetCapital - 5 - 2);
  });

  it('restoration (2 capital + 1 iron) the round after capture makes it functional the round after: +4, +2 commerce, 20 points', () => {
    const s = ironTakesMaravia();
    s.advanceTo('ORDERS', 2);
    const before = s.inv('IRON');
    s.do('IRON', 'SUBMIT_INVESTMENT_ORDERS', { builds: {}, restorations: ['MARAVIA'] });
    s.advance();
    expect(before.capital - s.inv('IRON').capital).toBe(2);
    expect(before.iron - s.inv('IRON').iron).toBe(1);
    expect(s.harbor('MARAVIA').condition).toBe('FUNCTIONAL');
    expect(s.record(2).nations.IRON.harborPoints.MARAVIA).toBe(15); // still disrupted during round 2
    expect(s.record(2).nations.IRON.ledger.excluded.restoration).toBe(2);
    s.advance(); // round 3
    expect(s.nation('IRON').shipping.capacity).toBe(3 + 4);
    s.advanceTo('ORDERS', 3);
    expect(s.nation('IRON').ledger.harborCommercialIncome).toBe(2);
    s.advance();
    expect(s.record(3).nations.IRON.harborPoints.MARAVIA).toBe(20);
  });

  it('rejects restoration by a non-occupier or of a functional harbor', () => {
    const s = ironTakesMaravia();
    s.advanceTo('ORDERS', 2);
    s.reject('NOT_OCCUPIER', 'MERIDIAN', 'SUBMIT_INVESTMENT_ORDERS', { builds: {}, restorations: ['MARAVIA'] });
    s.reject('NOT_OCCUPIER', 'IRON', 'SUBMIT_INVESTMENT_ORDERS', { builds: {}, restorations: ['ESTORIA'] });
    s.do('IRON', 'SUBMIT_INVESTMENT_ORDERS', { builds: {}, restorations: ['MARAVIA'] });
    s.advanceTo('ORDERS', 3);
    s.reject('ALREADY_FUNCTIONAL', 'IRON', 'SUBMIT_INVESTMENT_ORDERS', { builds: {}, restorations: ['MARAVIA'] });
  });

  it('B9: restoration fails without refund if the harbor is contested in that round, even by a failed attack', () => {
    const s = ironTakesMaravia();
    s.advanceTo('ORDERS', 2);
    s.do('IRON', 'SUBMIT_INVESTMENT_ORDERS', { builds: {}, restorations: ['MARAVIA'] });
    s.military('MERIDIAN', { 'MERIDIAN-G1': { attack: 'MARAVIA' } });
    const capital = s.inv('IRON').capital;
    s.advance();
    expect(s.eventsOfType('ATTACK_REPELLED')).toHaveLength(1);
    expect(s.eventsOfType('RESTORATION_FAILED')).toHaveLength(1);
    expect(s.harbor('MARAVIA').condition).toBe('DISRUPTED');
    expect(s.inv('IRON').capital).toBe(capital - 2);
  });

  it('a recapture creates fresh disruption for the new occupier', () => {
    const s = ironTakesMaravia((x) => x.addGroups('MERIDIAN', 2));
    s.advanceTo('ORDERS', 2);
    s.do('IRON', 'SUBMIT_INVESTMENT_ORDERS', { builds: {}, restorations: ['MARAVIA'] });
    s.advanceTo('ORDERS', 3);
    expect(s.harbor('MARAVIA').condition).toBe('FUNCTIONAL');
    s.military('MERIDIAN', { 'MERIDIAN-G1': { attack: 'MARAVIA' }, 'MERIDIAN-G2': { attack: 'MARAVIA' }, 'MERIDIAN-G3': { attack: 'MARAVIA' } });
    s.advance();
    expect(s.harbor('MARAVIA').control).toMatchObject({ by: 'MERIDIAN', capturedRound: 3 });
    expect(s.harbor('MARAVIA').condition).toBe('DISRUPTED');
    expect(s.record(3).nations.IRON.harborPoints.MARAVIA).toBe(0); // displaced this round (B11)
    expect(s.nation('IRON').groups).toHaveLength(2);
  });

  it('D5: unpaid occupation makes the harbor worthless that round and returns it to neutral, without undoing settled trades', () => {
    const s = ironTakesMaravia();
    s.advanceTo('DIPLOMACY', 2);
    // Iron's capacity is 5 only because of Maravia; it carries 4 iron to Meridian.
    s.trade('IRON', { counterparty: 'MERIDIAN', give: { iron: 4 }, receive: { capital: 4 }, carrier: 'IRON' });
    s.advance();
    expect(s.nation('IRON').shipping.used).toBe(4);
    s.patch((g) => {
      g.nations.IRON.inventory = stock(4, 0, 0, 0);
    });
    s.advance(); // domestic: harbor groups 4 paid, occupation unpaid
    expect(s.harbor('MARAVIA').occupationUnpaidRound).toBe(2);
    s.advanceTo('RESOLUTION', 2);
    expect(s.harbor('MARAVIA').control).toEqual({ kind: 'NEUTRAL' });
    expect(s.groupIds('IRON', 'HOME')).toHaveLength(3);
    expect(s.record(2).nations.IRON.harborPoints.MARAVIA).toBe(0);
    expect(s.record(2).nations.IRON.ledger.exports.iron).toBe(4); // trade stands
    expect(s.record(2).nations.MERIDIAN.ledger.imports.iron).toBe(4);
  });

  it('capture cancels existing rights without refund; canceled rights do not return when the harbor is neutral again', () => {
    const s = new Sim();
    s.addGroups('IRON', 2);
    s.advance();
    s.do('AZHAR', 'SUBMIT_HARBOR_REQUEST', { harbor: 'MARAVIA', tier: 'SECURED', amount: 3 });
    s.advanceTo('ORDERS', 2);
    s.give('IRON', { fuel: 2 });
    expect(s.harbor('MARAVIA').rights[0]!.status).toBe('ACTIVE');
    const azharCapital = s.inv('AZHAR').capital;
    s.military('IRON', { 'IRON-G1': { attack: 'MARAVIA' }, 'IRON-G2': { attack: 'MARAVIA' } });
    s.advance();
    expect(s.harbor('MARAVIA').rights[0]!.status).toBe('CANCELED_BY_OCCUPATION');
    expect(s.inv('AZHAR').capital).toBe(azharCapital);
    expect(s.record(2).nations.AZHAR.harborPoints.MARAVIA).toBe(0); // suspended during the round
    s.advanceTo('ORDERS', 3);
    s.military('IRON', { 'IRON-G1': 'WITHDRAW', 'IRON-G2': 'WITHDRAW' });
    s.advanceTo('BRIEFING', 4);
    expect(s.harbor('MARAVIA').control).toEqual({ kind: 'NEUTRAL' });
    expect(s.nation('AZHAR').shipping.capacity).toBe(3);
  });
});

describe('I1 Restored-harbor commerce follows the paid fee', () => {
  it('credits +2 only after the occupation fee is paid, so it cannot fund that fee', () => {
    const paid = new Sim();
    paid.occupy('MARAVIA', 'IRON', 1, 'FUNCTIONAL');
    paid.advanceTo('DOMESTIC');
    paid.patch((g) => {
      g.nations.IRON.inventory = stock(4, 0, 0, 0);
    });
    paid.advance();
    // 4 − 2 (harbor group) − 2 (fee) + 2 (commerce) − 1 (home group) = 1
    expect(paid.inv('IRON').capital).toBe(1);
    expect(paid.nation('IRON').ledger.harborCommercialIncome).toBe(2);

    const short = new Sim();
    short.occupy('MARAVIA', 'IRON', 1, 'FUNCTIONAL');
    short.advanceTo('DOMESTIC');
    short.patch((g) => {
      g.nations.IRON.inventory = stock(3, 0, 0, 0);
    });
    short.advance();
    expect(short.harbor('MARAVIA').occupationUnpaidRound).toBe(1);
    expect(short.nation('IRON').ledger.harborCommercialIncome).toBe(0);
    expect(short.inv('IRON').capital).toBe(1);
  });
});

describe('S3 Occupation refund edge', () => {
  it('refunds a renewal scheduled for next round, never activates it, keeps the interrupted term unrefunded and settled trades intact', () => {
    const s = new Sim();
    s.addGroups('IRON', 1);
    s.advance();
    s.do('MERIDIAN', 'SUBMIT_HARBOR_REQUEST', { harbor: 'MARAVIA', tier: 'PRIMARY', amount: 6 }); // rounds 2–3
    s.advanceTo('DIPLOMACY', 3);
    s.do('MERIDIAN', 'SUBMIT_HARBOR_REQUEST', { harbor: 'MARAVIA', tier: 'PRIMARY', amount: 6 }); // renewal: rounds 4–5
    s.trade('MERIDIAN', { counterparty: 'AZHAR', give: { capital: 2 }, receive: { fuel: 2 }, carrier: 'MERIDIAN' });
    s.advance();
    s.advance(); // domestic close: Meridian gets +2 commerce this round
    expect(s.nation('MERIDIAN').ledger.harborCommercialIncome).toBe(2);
    s.give('IRON', { fuel: 2 });
    s.military('IRON', { 'IRON-G1': { attack: 'MARAVIA' }, 'IRON-G2': { attack: 'MARAVIA' } });
    const capital = s.inv('MERIDIAN').capital;
    s.advance(); // resolution: Iron captures
    const rights = s.harbor('MARAVIA').rights;
    const current = rights.find((r) => r.startRound === 2)!;
    const renewal = rights.find((r) => r.startRound === 4)!;
    expect(current.status).toBe('CANCELED_BY_OCCUPATION');
    expect(renewal.status).toBe('REFUNDED');
    expect(s.inv('MERIDIAN').capital).toBe(capital + 6); // renewal only
    expect(s.record(3).nations.MERIDIAN.harborPoints.MARAVIA).toBe(0);
    expect(s.record(3).nations.MERIDIAN.ledger.harborCommercialIncome).toBe(2); // no retroactive reversal
    expect(s.record(3).nations.MERIDIAN.ledger.imports.fuel).toBe(2);
    expect(s.record(3).nations.MERIDIAN.ledger.excluded.refunds).toBe(6);
    s.advance(); // round 4
    expect(renewal.status).toBe('REFUNDED');
    expect(s.harbor('MARAVIA').rights.some((r) => r.status === 'ACTIVE')).toBe(false);
  });
});

describe('B10 Recovery of a disrupted neutral harbor', () => {
  function revertedDisrupted() {
    const s = ironTakesMaravia();
    s.advanceTo('ORDERS', 2);
    s.military('IRON', { 'IRON-G1': 'WITHDRAW', 'IRON-G2': 'WITHDRAW' });
    s.advance();
    expect(s.harbor('MARAVIA').control).toEqual({ kind: 'NEUTRAL' });
    expect(s.harbor('MARAVIA').condition).toBe('DISRUPTED');
    expect(s.record(2).nations.IRON.harborPoints.MARAVIA).toBe(15); // B11: maintained, withdrew voluntarily
    s.advanceTo('DIPLOMACY', 3);
    s.do('MERIDIAN', 'SUBMIT_HARBOR_REQUEST', { harbor: 'MARAVIA', tier: 'SECURED', amount: 3 });
    return s;
  }

  it('recovers after one uncontested neutral round; rights bid during recovery then activate', () => {
    const s = revertedDisrupted();
    s.advanceTo('RESOLUTION', 3);
    expect(s.harbor('MARAVIA').condition).toBe('FUNCTIONAL');
    s.advance();
    expect(s.harbor('MARAVIA').rights.find((r) => r.holder === 'MERIDIAN')!.status).toBe('ACTIVE');
    expect(s.nation('MERIDIAN').shipping.capacity).toBe(6 + 2);
  });

  it('stays disrupted if contested; a scheduled right is then refunded in full and never activates', () => {
    const s = revertedDisrupted();
    s.advanceTo('ORDERS', 3);
    s.give('AZHAR', { fuel: 1 });
    s.military('AZHAR', { 'AZHAR-G1': { attack: 'MARAVIA' } });
    s.advance();
    expect(s.harbor('MARAVIA').condition).toBe('DISRUPTED');
    const capital = s.inv('MERIDIAN').capital;
    s.advance(); // round 4 briefing
    const right = s.harbor('MARAVIA').rights.find((r) => r.holder === 'MERIDIAN')!;
    expect(right.status).toBe('REFUNDED');
    expect(s.inv('MERIDIAN').capital).toBe(capital + 3);
  });
});
