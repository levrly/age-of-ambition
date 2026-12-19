/** G8 (harbor rights), B1 (bid ranking), B2 (renewal), B3 (tiers in force), B15 (withdraw/replace). */
import { describe, expect, it } from 'vitest';
import { Sim } from './helpers.js';

function diplomacy() {
  const s = new Sim();
  s.advance();
  return s;
}

describe('G8 Harbor rights', () => {
  it('ordinary access: 1 capital, active next round only, +1 capacity, 5 points', () => {
    const s = diplomacy();
    s.do('IRON', 'SUBMIT_HARBOR_REQUEST', { harbor: 'MARAVIA', tier: 'ORDINARY', amount: 1 });
    s.advance();
    expect(s.inv('IRON').capital).toBe(9);
    expect(s.harbor('MARAVIA').rights[0]).toMatchObject({ holder: 'IRON', tier: 'ORDINARY', startRound: 2, endRound: 2, status: 'SCHEDULED' });
    s.advanceTo('RESOLUTION');
    expect(s.record(1).nations.IRON.harborPoints.MARAVIA).toBe(0); // not active yet
    s.advance(); // round 2
    expect(s.nation('IRON').shipping.capacity).toBe(4);
    s.advanceTo('RESOLUTION', 2);
    expect(s.record(2).nations.IRON.harborPoints.MARAVIA).toBe(5);
    s.advance(); // round 3
    expect(s.harbor('MARAVIA').rights[0]!.status).toBe('EXPIRED');
    expect(s.nation('IRON').shipping.capacity).toBe(3);
  });

  it('secured access: 3 capital, two rounds, +2 capacity, 10 points; access coexists among nations', () => {
    const s = diplomacy();
    s.do('IRON', 'SUBMIT_HARBOR_REQUEST', { harbor: 'ESTORIA', tier: 'SECURED', amount: 3 });
    s.do('AZHAR', 'SUBMIT_HARBOR_REQUEST', { harbor: 'ESTORIA', tier: 'SECURED', amount: 3 });
    s.do('AZHAR', 'SUBMIT_HARBOR_REQUEST', { harbor: 'MARAVIA', tier: 'ORDINARY', amount: 1 });
    s.advanceTo('BRIEFING', 2);
    expect(s.nation('IRON').shipping.capacity).toBe(5);
    expect(s.nation('AZHAR').shipping.capacity).toBe(3 + 2 + 1); // two harbors stack
    s.advanceTo('BRIEFING', 3);
    expect(s.nation('IRON').shipping.capacity).toBe(5);
    s.advanceTo('RESOLUTION', 3);
    expect(s.record(3).nations.IRON.harborPoints.ESTORIA).toBe(10);
    s.advance();
    expect(s.nation('IRON').shipping.capacity).toBe(3);
  });

  it('enforces prices and bid minimums', () => {
    const s = diplomacy();
    s.reject('WRONG_PRICE', 'IRON', 'SUBMIT_HARBOR_REQUEST', { harbor: 'MARAVIA', tier: 'ORDINARY', amount: 2 });
    s.reject('WRONG_PRICE', 'IRON', 'SUBMIT_HARBOR_REQUEST', { harbor: 'MARAVIA', tier: 'SECURED', amount: 2 });
    s.reject('BID_BELOW_MINIMUM', 'IRON', 'SUBMIT_HARBOR_REQUEST', { harbor: 'MARAVIA', tier: 'PREFERENTIAL', amount: 2 });
    s.reject('BID_BELOW_MINIMUM', 'IRON', 'SUBMIT_HARBOR_REQUEST', { harbor: 'MARAVIA', tier: 'PRIMARY', amount: 5 });
    s.reject('INSUFFICIENT_AVAILABLE', 'IRON', 'SUBMIT_HARBOR_REQUEST', { harbor: 'MARAVIA', tier: 'PRIMARY', amount: 11 });
  });

  it('B1: exclusive bids rank by amount only; the winner gets the tier it declared; losers pay nothing', () => {
    const s = diplomacy();
    s.do('MERIDIAN', 'SUBMIT_HARBOR_REQUEST', { harbor: 'MARAVIA', tier: 'PRIMARY', amount: 6 });
    s.do('IRON', 'SUBMIT_HARBOR_REQUEST', { harbor: 'MARAVIA', tier: 'PREFERENTIAL', amount: 7 });
    s.advance();
    expect(s.inv('MERIDIAN').capital).toBe(14);
    expect(s.inv('IRON').capital).toBe(10 - 7);
    const rights = s.harbor('MARAVIA').rights;
    expect(rights).toHaveLength(1);
    expect(rights[0]).toMatchObject({ holder: 'IRON', tier: 'PREFERENTIAL', startRound: 2, endRound: 3 });
  });

  it('B1: equal bids go to the earlier lock; B15: replacing a request takes a new lock time', () => {
    const s = diplomacy();
    s.do('MERIDIAN', 'SUBMIT_HARBOR_REQUEST', { harbor: 'MARAVIA', tier: 'PRIMARY', amount: 6 });
    s.do('AZHAR', 'SUBMIT_HARBOR_REQUEST', { harbor: 'MARAVIA', tier: 'PRIMARY', amount: 6 });
    s.do('MERIDIAN', 'SUBMIT_HARBOR_REQUEST', { harbor: 'MARAVIA', tier: 'PRIMARY', amount: 6 }); // replace → now later
    expect(s.game.harborRequests.filter((q) => q.status === 'STANDING')).toHaveLength(2);
    s.advance();
    expect(s.harbor('MARAVIA').rights[0]!.holder).toBe('AZHAR');
    expect(s.inv('MERIDIAN').capital).toBe(14);
  });

  it('B15: a withdrawn request releases its reservation and is not adjudicated', () => {
    const s = diplomacy();
    s.do('IRON', 'SUBMIT_HARBOR_REQUEST', { harbor: 'MARAVIA', tier: 'PRIMARY', amount: 8 });
    s.reject('INSUFFICIENT_AVAILABLE', 'IRON', 'SUBMIT_HARBOR_REQUEST', { harbor: 'ESTORIA', tier: 'SECURED', amount: 3 });
    s.do('IRON', 'WITHDRAW_HARBOR_REQUEST', { harbor: 'MARAVIA' });
    s.reject('NO_REQUEST', 'IRON', 'WITHDRAW_HARBOR_REQUEST', { harbor: 'MARAVIA' });
    s.do('IRON', 'SUBMIT_HARBOR_REQUEST', { harbor: 'ESTORIA', tier: 'SECURED', amount: 3 });
    s.advance();
    expect(s.harbor('MARAVIA').rights).toHaveLength(0);
    expect(s.inv('IRON').capital).toBe(7);
  });

  it('opens the exclusive slot only when empty or expiring; B2: renewal is a fresh 2-round term with no incumbent priority', () => {
    const s = diplomacy();
    s.do('MERIDIAN', 'SUBMIT_HARBOR_REQUEST', { harbor: 'MARAVIA', tier: 'PRIMARY', amount: 6 });
    s.advanceTo('DIPLOMACY', 2);
    s.reject('SLOT_TAKEN', 'IRON', 'SUBMIT_HARBOR_REQUEST', { harbor: 'MARAVIA', tier: 'PRIMARY', amount: 9 });
    s.reject('LOWER_TIER_IN_FORCE', 'MERIDIAN', 'SUBMIT_HARBOR_REQUEST', { harbor: 'MARAVIA', tier: 'SECURED', amount: 3 });
    s.advanceTo('DIPLOMACY', 3); // Meridian's term ends this round → expiring
    s.do('MERIDIAN', 'SUBMIT_HARBOR_REQUEST', { harbor: 'MARAVIA', tier: 'PRIMARY', amount: 6 });
    s.do('IRON', 'SUBMIT_HARBOR_REQUEST', { harbor: 'MARAVIA', tier: 'PRIMARY', amount: 7 });
    s.advance();
    const scheduled = s.harbor('MARAVIA').rights.find((r) => r.status === 'SCHEDULED')!;
    expect(scheduled).toMatchObject({ holder: 'IRON', startRound: 4, endRound: 5 });
  });

  it('a renewal by the incumbent runs rounds N+1 and N+2', () => {
    const s = diplomacy();
    s.do('MERIDIAN', 'SUBMIT_HARBOR_REQUEST', { harbor: 'MARAVIA', tier: 'PRIMARY', amount: 6 });
    s.advanceTo('DIPLOMACY', 3);
    s.do('MERIDIAN', 'SUBMIT_HARBOR_REQUEST', { harbor: 'MARAVIA', tier: 'PRIMARY', amount: 6 });
    s.advanceTo('BRIEFING', 4);
    const active = s.harbor('MARAVIA').rights.filter((r) => r.status === 'ACTIVE');
    expect(active).toHaveLength(1);
    expect(active[0]).toMatchObject({ holder: 'MERIDIAN', startRound: 4, endRound: 5 });
  });

  it('B3: a higher tier may be bought over a lower one; only the highest counts for capacity, commerce and score', () => {
    const s = diplomacy();
    s.do('IRON', 'SUBMIT_HARBOR_REQUEST', { harbor: 'MARAVIA', tier: 'SECURED', amount: 3 });
    s.advanceTo('DIPLOMACY', 2);
    s.reject('LOWER_TIER_IN_FORCE', 'IRON', 'SUBMIT_HARBOR_REQUEST', { harbor: 'MARAVIA', tier: 'ORDINARY', amount: 1 });
    s.reject('LOWER_TIER_IN_FORCE', 'IRON', 'SUBMIT_HARBOR_REQUEST', { harbor: 'MARAVIA', tier: 'SECURED', amount: 3 });
    s.do('IRON', 'SUBMIT_HARBOR_REQUEST', { harbor: 'MARAVIA', tier: 'PREFERENTIAL', amount: 3 });
    s.advanceTo('BRIEFING', 3);
    expect(s.harbor('MARAVIA').rights.filter((r) => r.status === 'ACTIVE').map((r) => r.tier).sort()).toEqual(['PREFERENTIAL', 'SECURED']);
    expect(s.nation('IRON').shipping.capacity).toBe(3 + 3); // not 3 + 2 + 3
    s.advanceTo('ORDERS', 3);
    expect(s.nation('IRON').ledger.harborCommercialIncome).toBe(1);
    s.advance();
    expect(s.record(3).nations.IRON.harborPoints.MARAVIA).toBe(15);
  });

  it('B3: renewing an access right that expires this round is allowed', () => {
    const s = diplomacy();
    s.do('IRON', 'SUBMIT_HARBOR_REQUEST', { harbor: 'MARAVIA', tier: 'ORDINARY', amount: 1 });
    s.advanceTo('DIPLOMACY', 2);
    s.do('IRON', 'SUBMIT_HARBOR_REQUEST', { harbor: 'MARAVIA', tier: 'ORDINARY', amount: 1 });
  });

  it('pays commercial income only for active functional exclusive concessions: +1 preferential, +2 primary', () => {
    const s = diplomacy();
    s.do('IRON', 'SUBMIT_HARBOR_REQUEST', { harbor: 'MARAVIA', tier: 'PREFERENTIAL', amount: 3 });
    s.do('MERIDIAN', 'SUBMIT_HARBOR_REQUEST', { harbor: 'ESTORIA', tier: 'PRIMARY', amount: 6 });
    s.do('AZHAR', 'SUBMIT_HARBOR_REQUEST', { harbor: 'MARAVIA', tier: 'SECURED', amount: 3 });
    s.advanceTo('ORDERS', 1);
    expect(s.nation('MERIDIAN').ledger.harborCommercialIncome).toBe(0);
    s.advanceTo('ORDERS', 2);
    expect(s.nation('IRON').ledger.harborCommercialIncome).toBe(1);
    expect(s.nation('MERIDIAN').ledger.harborCommercialIncome).toBe(2);
    expect(s.nation('AZHAR').ledger.harborCommercialIncome).toBe(0);
    expect(s.nation('MERIDIAN').shipping.capacity).toBe(6 + 4);
  });

  it('refuses new agreements at an occupied harbor', () => {
    const s = new Sim();
    s.occupy('MARAVIA', 'IRON', 1);
    s.advance();
    s.reject('HARBOR_OCCUPIED', 'MERIDIAN', 'SUBMIT_HARBOR_REQUEST', { harbor: 'MARAVIA', tier: 'ORDINARY', amount: 1 });
  });
});
