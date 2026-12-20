/** First-turn prompts: three per nation, from the seat's own view, public table and rules only. */
import { describe, expect, it } from 'vitest';
import { createGame } from '../../src/engine/engine.js';
import { firstMoves } from '../../src/engine/firstMoves.js';
import { projectFor } from '../../src/engine/projection.js';
import { NATION_IDS } from '../../src/scenario/meridian-strait.v0_1.js';
import { RULES_V0_2 } from '../../src/scenario/rulesets.js';

describe('first-turn prompts', () => {
  for (const n of NATION_IDS) {
    it(`gives ${n} three prompts, each with a cost, timing and sources`, () => {
      const g = createGame(RULES_V0_2.version);
      const moves = firstMoves(projectFor(g, n));
      expect(moves).toHaveLength(3);
      for (const m of moves) {
        expect(m.title.length).toBeGreaterThan(5);
        expect(m.cost.length).toBeGreaterThan(3);
        expect(m.when.length).toBeGreaterThan(5);
        expect(m.sources.length).toBeGreaterThan(0);
      }
      expect(moves).toMatchSnapshot();
    });
  }

  it('does not change when a rival\'s hidden stock changes', () => {
    const g = createGame(RULES_V0_2.version);
    const before = firstMoves(projectFor(g, 'IRON'));
    const h = structuredClone(g);
    h.nations.AZHAR.inventory.fuel += 9;
    h.nations.MERIDIAN.inventory.capital = 0;
    expect(firstMoves(projectFor(h, 'IRON'))).toEqual(before);
  });
});
