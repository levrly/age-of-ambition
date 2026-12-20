/** The story of the game (final reveal): built from the finished game only, never changing it. */
import { describe, expect, it } from 'vitest';
import { playCampaign } from '../../src/bots/campaign.js';
import { createGame } from '../../src/engine/engine.js';
import { projectFor } from '../../src/engine/projection.js';
import { buildStory } from '../../src/engine/story.js';
import { stateHash } from '../../src/engine/replay.js';
import { RULES_V0_1, RULES_V0_2 } from '../../src/scenario/rulesets.js';

describe('story of the game', () => {
  for (const v of [RULES_V0_1, RULES_V0_2]) {
    it(`tells a complete, readable story for every bot campaign under ${v.version}`, () => {
      for (let seed = 1; seed <= 12; seed++) {
        const { game } = playCampaign(v.version, seed);
        const before = stateHash(game);
        const s = buildStory(game);
        expect(stateHash(game)).toBe(before);

        expect(s.rounds.map((r) => r.round)).toEqual([1, 2, 3, 4, 5]);
        expect(s.partners.length + s.strangers.length).toBe(6);
        const settled = game.events.filter((e) => e.type === 'TRADE_SETTLED').length;
        expect(s.partners.reduce((a, p) => a + p.trades, 0)).toBe(settled);
        expect(s.highlights.length).toBeGreaterThan(1);
        expect(s.highlights[0]!.title).toMatch(/Dead heat|Photo finish|Clear winner/);

        const text = JSON.stringify(s);
        expect(text).not.toMatch(/undefined|NaN|\[object/);
      }
    });
  }

  it('is sent to every seat only at the final reveal', () => {
    const { game } = playCampaign(RULES_V0_2.version, 3);
    expect(projectFor(game, 'IRON').final!.story.rounds).toHaveLength(5);
    expect(projectFor(game, 'FACILITATOR').final!.story).toEqual(buildStory(game));
    expect(projectFor(createGame(RULES_V0_2.version), 'IRON').final).toBeNull();
  });
});
