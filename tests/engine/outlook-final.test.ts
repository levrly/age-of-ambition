/** "Your position" after round 5 shows the exact final score, so the on-screen number and the reveal agree. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { playCampaign } from '../../src/bots/campaign.js';
import { createGame } from '../../src/engine/engine.js';
import { projectFor } from '../../src/engine/projection.js';
import { replay, type Fixture } from '../../src/engine/replay.js';
import type { Game } from '../../src/engine/types.js';
import { RULES_V0_2 } from '../../src/scenario/rulesets.js';
import { NATION_IDS } from '../../src/scenario/meridian-strait.v0_1.js';

function expectFinalMatches(game: Game) {
  for (const n of NATION_IDS) {
    const f = projectFor(game, n).me!.outlook!.final!;
    const s = game.result!.scores[n];
    expect(f.total).toBeCloseTo(s.total, 9);
    expect(f.utilization + f.income + f.reserves).toBeCloseTo(s.economic, 9);
    expect(f.harbors).toBeCloseTo(s.strategic, 9);
    expect(f.military).toBe(s.military);
  }
}

describe('own final score in the outlook', () => {
  it('equals the revealed final score for every nation in bot campaigns', () => {
    for (let seed = 1; seed <= 12; seed++) expectFinalMatches(playCampaign(RULES_V0_2.version, seed).game);
  });

  it('equals the revealed final score in the simulated playtest games', () => {
    for (const s of ['A', 'B']) {
      const fx = JSON.parse(readFileSync(`docs/playtest/sim/session-${s}-log.json`, 'utf8')) as Fixture;
      expectFinalMatches(replay(fx).game);
    }
  });

  it('is absent until both sustained rounds are recorded', () => {
    const g = createGame(RULES_V0_2.version);
    for (const n of NATION_IDS) expect(projectFor(g, n).me!.outlook!.final).toBeNull();
  });
});
