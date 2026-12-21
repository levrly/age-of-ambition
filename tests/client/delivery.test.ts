/** Count changes come only from engine events, and the receipt states the player's net change and the fee. */
import { describe, expect, it } from 'vitest';
import { changeText, myDeltas, settlementReceipt } from '../../src/client/Delivery.js';
import type { GameEvent } from '../../src/engine/types.js';

const ev = (seq: number, type: string, deltas: GameEvent['deltas'], data: Record<string, unknown> = {}): GameEvent =>
  ({ seq, round: 1, phase: 'DIPLOMACY', type, visibility: { scope: 'PUBLIC' }, deltas, data }) as GameEvent;

describe('confirmed changes', () => {
  // The pack's example: Azhar buys 2 grain for 1 fuel + 75, pays the 25 fee to the carrier.
  const settled = ev(
    1,
    'TRADE_SETTLED',
    [
      { nation: 'AZHAR', stock: { capital: -300, grain: 2, fuel: -1 } },
      { nation: 'MERIDIAN', stock: { capital: 200 } },
    ],
    { parties: ['AZHAR', 'CONTINENTAL'], outbound: { AZHAR: { capital: 75, fuel: 1 }, CONTINENTAL: { grain: 2 } }, fee: 25, feePayer: 'AZHAR' },
  );

  it('adds up only my own deltas', () => {
    expect(myDeltas([settled, ev(2, 'MARKET_SOLD', [{ nation: 'AZHAR', stock: { capital: 100, fuel: -1 } }])], 'AZHAR')).toEqual({ capital: -200, grain: 2, iron: 0, fuel: -2 });
    expect(changeText(myDeltas([settled], 'AZHAR'))).toBe('capital −300, grain +2, fuel −1');
  });

  it('the receipt names the fee and who paid it, and skips trades that did not touch me', () => {
    const r = settlementReceipt([settled], 'AZHAR')!;
    expect(r.lines[0]!.text).toContain('Carrier fee 25, paid by you.');
    expect(changeText(r.total)).toBe('capital −300, grain +2, fuel −1');
    expect(settlementReceipt([settled], 'IRON')).toBeNull();
    expect(settlementReceipt([settled], 'MERIDIAN')!.lines[0]!.text).toContain('paid by Azhar');
  });
});
