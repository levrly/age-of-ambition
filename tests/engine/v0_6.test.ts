/** Ruleset v0.6: the open market. */
import { describe, expect, it } from 'vitest';
import { runCampaign } from '../../src/bots/campaign.js';
import { createGame } from '../../src/engine/engine.js';
import { projectFor } from '../../src/engine/projection.js';
import { NATION_IDS } from '../../src/scenario/meridian-strait.v0_1.js';
import { RULES_V0_5, RULES_V0_6 } from '../../src/scenario/rulesets.js';
import { Sim } from './helpers.js';

const market = () => {
  const s = new Sim(createGame(RULES_V0_6.version));
  s.advanceTo('DIPLOMACY');
  for (const n of NATION_IDS) s.give(n, { grain: 4, iron: 4, fuel: 4 });
  return s;
};

describe('v0.6 open market', () => {
  it('everyone sees a posted offer; the first taker gets a locked trade, fee split', () => {
    const s = market();
    s.do('AZHAR', 'POST_OFFER', { give: { fuel: 2 }, want: { capital: 500 } });
    const o = s.game.offers![0]!;
    for (const n of NATION_IDS) expect(projectFor(s.game, n).me!.offers.map((x) => x.id)).toEqual([o.id]);
    s.do('IRON', 'TAKE_OFFER', { offerId: o.id });
    const t = s.game.trades.find((x) => x.id === s.game.offers![0]!.tradeId)!;
    expect(t.status).toBe('LOCKED');
    expect(t.parties).toEqual(['AZHAR', 'IRON']);
    expect(t.feePayer).toBe('SPLIT');
    s.reject('OFFER_CLOSED', 'MERIDIAN', 'TAKE_OFFER', { offerId: o.id });
    const fuel = s.inv('IRON').fuel;
    s.advance();
    expect(s.inv('IRON').fuel - fuel).toBe(2);
  });

  it('refuses your own offer, offers you cannot fill, and takers who cannot pay', () => {
    const s = market();
    s.reject('INSUFFICIENT_AVAILABLE', 'AZHAR', 'POST_OFFER', { give: { fuel: 99 }, want: { capital: 100 } });
    s.reject('EMPTY_OFFER', 'AZHAR', 'POST_OFFER', { give: { capital: 100 }, want: { capital: 200 } });
    s.do('AZHAR', 'POST_OFFER', { give: { fuel: 1 }, want: { capital: 99999 } });
    const id = s.game.offers![0]!.id;
    s.reject('OWN_OFFER', 'AZHAR', 'TAKE_OFFER', { offerId: id });
    s.reject('INSUFFICIENT_AVAILABLE', 'IRON', 'TAKE_OFFER', { offerId: id });
    expect(s.game.offers![0]!.status).toBe('OPEN');
  });

  it('the poster can withdraw; untaken offers lapse at the end of Negotiate', () => {
    const s = market();
    s.do('AZHAR', 'POST_OFFER', { give: { fuel: 1 }, want: { capital: 200 } });
    s.do('AZHAR', 'POST_OFFER', { give: { fuel: 1 }, want: { capital: 300 } });
    const [a, b] = s.game.offers!;
    s.reject('NOT_PROPOSER', 'IRON', 'WITHDRAW_OFFER', { offerId: a!.id });
    s.do('AZHAR', 'WITHDRAW_OFFER', { offerId: a!.id });
    s.advance();
    expect(s.game.offers!.map((o) => o.status)).toEqual(['WITHDRAWN', 'LAPSED']);
    expect(b!.id).not.toBe(a!.id);
  });

  it('v0.5 has no market', () => {
    const s = new Sim(createGame(RULES_V0_5.version));
    s.advanceTo('DIPLOMACY');
    s.reject('NO_MARKET', 'AZHAR', 'POST_OFFER', { give: { fuel: 1 }, want: { capital: 200 } });
  });

  it('computer players post and take offers and finish whole games', () => {
    let taken = 0;
    for (const seed of [1, 2, 3]) {
      const r = runCampaign(RULES_V0_6.version, seed, Object.fromEntries(NATION_IDS.map((n) => [n, 'steady'])));
      expect(r.tradesSettled).toBeGreaterThan(0);
      taken += r.tradesSettled;
    }
    expect(taken).toBeGreaterThan(0);
  });
});
