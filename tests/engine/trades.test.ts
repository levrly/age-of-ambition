/** G2, G3, G5 (shipping), S2 (timing guard), B14 (trade structure). */
import { describe, expect, it } from 'vitest';
import { available } from '../../src/engine/reservations.js';
import { Sim, stock } from './helpers.js';

function diplomacy() {
  const s = new Sim();
  s.advance(); // round 1 DIPLOMACY
  return s;
}

describe('G3 Trade lifecycle', () => {
  it('settles goods, cash and carrier fee exactly once: the F§5 example', () => {
    const s = diplomacy();
    s.give('AZHAR', {}); // Azhar has F1 + 4 produced = 5 fuel
    const before = { az: s.inv('AZHAR'), ir: s.inv('IRON'), me: s.inv('MERIDIAN') };
    s.trade('AZHAR', { counterparty: 'IRON', give: { fuel: 2 }, receive: { capital: 4 }, carrier: 'MERIDIAN', fee: 1, feePayer: 'IRON' });
    // Nothing moves until phase close.
    expect(s.inv('AZHAR')).toEqual(before.az);
    s.advance();
    expect(s.inv('AZHAR').capital - before.az.capital).toBe(4);
    expect(s.inv('AZHAR').fuel - before.az.fuel).toBe(-2);
    expect(s.inv('MERIDIAN').capital - before.me.capital).toBe(1);
    expect(s.inv('IRON').capital - before.ir.capital).toBe(-5);
    expect(s.inv('IRON').fuel - before.ir.fuel).toBe(2);
    expect(s.nation('MERIDIAN').shipping.used).toBe(2);
    expect(s.nation('AZHAR').shipping.used).toBe(0);
    expect(s.nation('IRON').shipping.used).toBe(0);
    expect(s.eventsOfType('TRADE_SETTLED')).toHaveLength(1);
    // Ledger: signed net capital, fee included; exports/imports recorded.
    expect(s.nation('IRON').ledger.tradeNetCapital).toBe(-5);
    expect(s.nation('AZHAR').ledger.tradeNetCapital).toBe(4);
    expect(s.nation('MERIDIAN').ledger.tradeNetCapital).toBe(1);
    expect(s.nation('AZHAR').ledger.exports.fuel).toBe(2);
    expect(s.nation('IRON').ledger.imports.fuel).toBe(2);
  });

  it('counts both directions of a barter against one carrier', () => {
    const s = diplomacy();
    // 1 iron out + 2 grain in = 3 units, exactly Iron's capacity; a fourth unit would not fit.
    s.do('IRON', 'PROPOSE_TRADE', { counterparty: 'CONTINENTAL', give: { iron: 2 }, receive: { grain: 2 }, carrier: 'IRON' });
    s.reject('INSUFFICIENT_CAPACITY', 'CONTINENTAL', 'ACCEPT_TRADE', { tradeId: 'T1-1' });
    s.trade('IRON', { counterparty: 'CONTINENTAL', give: { iron: 1 }, receive: { grain: 2 }, carrier: 'IRON' });
    s.advance();
    expect(s.nation('IRON').shipping.used).toBe(3);
  });

  it('lets unlocked proposals lapse at phase close with nothing moved', () => {
    const s = diplomacy();
    const before = s.inv('IRON');
    s.do('IRON', 'PROPOSE_TRADE', { counterparty: 'MERIDIAN', give: { iron: 1 }, receive: { capital: 2 }, carrier: 'IRON' });
    s.advance();
    expect(s.game.trades[0]!.status).toBe('EXPIRED');
    expect(s.inv('IRON')).toEqual(before);
  });

  it('releases every reservation on mutual cancellation, which needs the third-party carrier too (B14)', () => {
    const s = diplomacy();
    const id = s.trade('AZHAR', { counterparty: 'IRON', give: { fuel: 2 }, receive: { capital: 4 }, carrier: 'MERIDIAN', fee: 1, feePayer: 'IRON' });
    expect(available(s.game, 'IRON').capital).toBe(s.inv('IRON').capital - 5);
    s.do('AZHAR', 'VOTE_CANCEL_TRADE', { tradeId: id });
    s.do('IRON', 'VOTE_CANCEL_TRADE', { tradeId: id });
    expect(s.game.trades[0]!.status).toBe('LOCKED'); // carrier has not agreed
    s.do('MERIDIAN', 'VOTE_CANCEL_TRADE', { tradeId: id });
    expect(s.game.trades[0]!.status).toBe('CANCELED');
    expect(available(s.game, 'IRON')).toEqual(s.inv('IRON'));
    expect(available(s.game, 'AZHAR')).toEqual(s.inv('AZHAR'));
    s.advance();
    expect(s.nation('MERIDIAN').shipping.used).toBe(0);
  });

  it('has no unilateral cancellation and no interdiction', () => {
    const s = diplomacy();
    const id = s.trade('IRON', { counterparty: 'MERIDIAN', give: { iron: 2 }, receive: { capital: 3 }, carrier: 'MERIDIAN' });
    s.do('IRON', 'VOTE_CANCEL_TRADE', { tradeId: id });
    s.reject('ALREADY_VOTED', 'IRON', 'VOTE_CANCEL_TRADE', { tradeId: id });
    s.reject('TRADE_NOT_OPEN', 'IRON', 'WITHDRAW_TRADE_PROPOSAL', { tradeId: id });
    s.reject('NOT_A_PARTY', 'AZHAR', 'VOTE_CANCEL_TRADE', { tradeId: id });
    s.advance();
    expect(s.game.trades[0]!.status).toBe('SETTLED');
  });

  it('supports withdraw and decline of proposals, and approval by each party once', () => {
    const s = diplomacy();
    s.do('IRON', 'PROPOSE_TRADE', { counterparty: 'MERIDIAN', give: { iron: 1 }, receive: { capital: 2 }, carrier: 'IRON' });
    s.reject('ALREADY_APPROVED', 'IRON', 'ACCEPT_TRADE', { tradeId: 'T1-1' });
    s.reject('NOT_A_PARTY', 'AZHAR', 'ACCEPT_TRADE', { tradeId: 'T1-1' });
    s.reject('NOT_PROPOSER', 'MERIDIAN', 'WITHDRAW_TRADE_PROPOSAL', { tradeId: 'T1-1' });
    s.do('IRON', 'WITHDRAW_TRADE_PROPOSAL', { tradeId: 'T1-1' });
    s.reject('TRADE_NOT_OPEN', 'MERIDIAN', 'ACCEPT_TRADE', { tradeId: 'T1-1' });
    s.do('IRON', 'PROPOSE_TRADE', { counterparty: 'MERIDIAN', give: { iron: 1 }, receive: { capital: 2 }, carrier: 'IRON' });
    s.do('MERIDIAN', 'DECLINE_TRADE', { tradeId: 'T1-2' });
    expect(s.game.trades[1]!.status).toBe('DECLINED');
  });

  it('validates trade structure (B14)', () => {
    const s = diplomacy();
    s.reject('SELF_TRADE', 'IRON', 'PROPOSE_TRADE', { counterparty: 'IRON', give: { iron: 1 }, receive: {}, carrier: 'IRON' });
    s.reject('EMPTY_TRADE', 'IRON', 'PROPOSE_TRADE', { counterparty: 'AZHAR', give: {}, receive: {} });
    s.reject('NO_CARRIER', 'IRON', 'PROPOSE_TRADE', { counterparty: 'AZHAR', give: { iron: 1 }, receive: { fuel: 1 } });
    s.reject('BAD_QUANTITY', 'IRON', 'PROPOSE_TRADE', { counterparty: 'AZHAR', give: { iron: -1 }, receive: {}, carrier: 'IRON' });
    s.reject('BAD_QUANTITY', 'IRON', 'PROPOSE_TRADE', { counterparty: 'AZHAR', give: { iron: 1.5 }, receive: {}, carrier: 'IRON' });
    s.reject('BAD_FEE_PAYER', 'IRON', 'PROPOSE_TRADE', { counterparty: 'AZHAR', give: { iron: 1 }, receive: {}, carrier: 'MERIDIAN', fee: 1, feePayer: 'MERIDIAN' });
    s.reject('BAD_FEE_PAYER', 'IRON', 'PROPOSE_TRADE', { counterparty: 'AZHAR', give: { iron: 1 }, receive: {}, carrier: 'MERIDIAN', fee: 1 });
    // Capital-only transfer: allowed, no carrier, no capacity.
    s.trade('IRON', { counterparty: 'AZHAR', give: { capital: 2 }, receive: {} });
    s.advance();
    expect(s.inv('AZHAR').capital).toBe(12);
    for (const n of ['IRON', 'MERIDIAN', 'CONTINENTAL', 'AZHAR'] as const) expect(s.nation(n).shipping.used).toBe(0);
  });
});

describe('G2 No negative inventory, no double commitment', () => {
  it('rejects a second trade that needs the same iron, and a bid that needs capital locked in a trade', () => {
    const s = diplomacy();
    // Iron has I5.
    s.trade('IRON', { counterparty: 'MERIDIAN', give: { iron: 4 }, receive: { capital: 6 }, carrier: 'MERIDIAN' });
    s.do('IRON', 'PROPOSE_TRADE', { counterparty: 'CONTINENTAL', give: { iron: 2 }, receive: { grain: 2 }, carrier: 'CONTINENTAL' });
    s.reject('INSUFFICIENT_AVAILABLE', 'CONTINENTAL', 'ACCEPT_TRADE', { tradeId: 'T1-2' });
    expect(s.game.trades[1]!.status).toBe('PROPOSED');
    // Iron's 10 capital: lock 9 in a trade; a bid of 3 must then fail.
    s.trade('IRON', { counterparty: 'AZHAR', give: { capital: 9 }, receive: { fuel: 1 }, carrier: 'AZHAR' });
    s.reject('INSUFFICIENT_AVAILABLE', 'IRON', 'SUBMIT_HARBOR_REQUEST', { harbor: 'MARAVIA', tier: 'SECURED', amount: 3 });
    s.do('IRON', 'SUBMIT_HARBOR_REQUEST', { harbor: 'MARAVIA', tier: 'ORDINARY', amount: 1 });
    expect(available(s.game, 'IRON').capital).toBe(0);
    s.advance();
    expect(s.inv('IRON').capital).toBe(10 - 9 + 6 - 1);
  });

  it('rejects over-reserving a carrier’s capacity', () => {
    const s = diplomacy();
    // Iron capacity 3.
    s.trade('IRON', { counterparty: 'MERIDIAN', give: { iron: 2 }, receive: { capital: 2 }, carrier: 'IRON' });
    s.do('IRON', 'PROPOSE_TRADE', { counterparty: 'CONTINENTAL', give: { iron: 2 }, receive: {}, carrier: 'IRON' });
    s.reject('INSUFFICIENT_CAPACITY', 'CONTINENTAL', 'ACCEPT_TRADE', { tradeId: 'T1-2' });
  });

  it('S2/D2: goods incoming in a locked trade cannot be pledged in the same phase', () => {
    const s = diplomacy();
    // Iron buys 2 fuel from Azhar (Iron then holds F1 + 2 incoming).
    s.trade('IRON', { counterparty: 'AZHAR', give: { capital: 4 }, receive: { fuel: 2 }, carrier: 'AZHAR' });
    expect(available(s.game, 'IRON').fuel).toBe(1);
    s.do('IRON', 'PROPOSE_TRADE', { counterparty: 'MERIDIAN', give: { fuel: 2 }, receive: { capital: 5 }, carrier: 'MERIDIAN' });
    s.reject('INSUFFICIENT_AVAILABLE', 'MERIDIAN', 'ACCEPT_TRADE', { tradeId: 'T1-2' });
    // Factory inputs and military fuel cannot be allocated in DIPLOMACY at all.
    s.reject('WRONG_PHASE', 'IRON', 'SUBMIT_DOMESTIC_ORDERS', { factoriesToRun: 1, grainPairsToSell: 0 });
    s.reject('WRONG_PHASE', 'IRON', 'SUBMIT_MILITARY_ORDERS', { assignments: {} });
    s.advance();
    expect(s.inv('IRON').fuel).toBe(3); // available only after settlement
  });
});

describe('G5 Shipping capacity', () => {
  it('resets used capacity every round and drops last phase’s reservations', () => {
    const s = diplomacy();
    s.trade('IRON', { counterparty: 'MERIDIAN', give: { iron: 2 }, receive: { capital: 3 }, carrier: 'MERIDIAN' });
    s.advanceTo('BRIEFING', 2);
    expect(s.nation('MERIDIAN').shipping.used).toBe(0);
    expect(s.nation('MERIDIAN').shipping.capacity).toBe(6);
    expect(s.game.trades).toEqual([]);
  });
});

describe('Phase guards', () => {
  it('rejects stale and duplicate commands without changing state', () => {
    const s = diplomacy();
    const cmd = s.command('IRON', 'PROPOSE_TRADE', { counterparty: 'AZHAR', give: { capital: 1 }, receive: {} });
    s.do('FACILITATOR', 'ADVANCE_PHASE');
    s.reject('WRONG_PHASE', 'IRON', 'PROPOSE_TRADE', { counterparty: 'AZHAR', give: { capital: 1 }, receive: {} });
    s.reject('NOT_FACILITATOR', 'IRON', 'ADVANCE_PHASE');
    s.reject('NOT_A_NATION', 'FACILITATOR', 'SUBMIT_DOMESTIC_ORDERS', { factoriesToRun: 0, grainPairsToSell: 0 });
    expect(cmd.expectedPhase).toBe('DIPLOMACY');
    expect(stock(1, 1, 1, 1)).toEqual({ capital: 1, grain: 1, iron: 1, fuel: 1 });
  });
});
