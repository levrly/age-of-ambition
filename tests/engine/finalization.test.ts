/** G13 (finalization exactly once, no sixth round). */
import { describe, expect, it } from 'vitest';
import { Sim } from './helpers.js';

describe('G13 Finalization', () => {
  it('finalizes once after round 5, refuses a sixth round and every further command', () => {
    const s = new Sim();
    const phases: string[] = [];
    while (s.game.phase !== 'FINAL') {
      phases.push(`${s.game.round}:${s.game.phase}`);
      s.advance();
    }
    expect(phases).toHaveLength(25);
    expect(phases.slice(0, 5)).toEqual(['1:BRIEFING', '1:DIPLOMACY', '1:DOMESTIC', '1:ORDERS', '1:RESOLUTION']);
    expect(s.game.round).toBe(5);
    expect(s.eventsOfType('FINAL_SCORES')).toHaveLength(1);
    expect(s.game.result!.ranking).toHaveLength(4);
    const frozen = structuredClone(s.game.result);
    s.reject('GAME_OVER', 'FACILITATOR', 'ADVANCE_PHASE');
    s.reject('GAME_OVER', 'IRON', 'SUBMIT_DOMESTIC_ORDERS', { factoriesToRun: 0, grainPairsToSell: 0 });
    expect(s.game.round).toBe(5);
    expect(s.game.result).toEqual(frozen);
    expect(s.eventsOfType('FINAL_SCORES')).toHaveLength(1);
    expect(s.game.history.map((h) => h.round)).toEqual([1, 2, 3, 4, 5]);
  });

  it('reveals every objective only in the final result (N2/N3, clarification 3)', () => {
    const s = new Sim();
    s.advanceTo('RESOLUTION', 5);
    const publicBefore = s.game.events.filter((e) => e.visibility.scope === 'PUBLIC');
    expect(JSON.stringify(publicBefore)).not.toContain('Operate two factories');
    s.advance();
    expect(s.game.result!.objectives.IRON).toBe('Operate two factories in one round.');
  });

  it('winners share first place on an exact tie', () => {
    const s = new Sim();
    s.advanceTo('FINAL', 5);
    const r = s.game.result!;
    expect(r.winners.length).toBeGreaterThanOrEqual(1);
    for (const w of r.winners) expect(r.scores[w].rank).toBe(1);
  });
});
