/** Bots (design note 4) and the v0.2 own-nation outlook (design note 6): same rules, same information. */
import { describe, expect, it } from 'vitest';
import { botDecide, personalityFor } from '../../src/bots/simple-bot.js';
import { runCampaign } from '../../src/bots/campaign.js';
import { createGame } from '../../src/engine/engine.js';
import { projectFor } from '../../src/engine/projection.js';
import type { Game, NationId } from '../../src/engine/types.js';
import { RULES_V0_1, RULES_V0_2 } from '../../src/scenario/rulesets.js';
import { Sim } from '../engine/helpers.js';

const NATIONS: NationId[] = ['IRON', 'MERIDIAN', 'CONTINENTAL', 'AZHAR'];

/** Change everything about the other nations that a seat must not see. */
function scramble(g: Game, seat: NationId): Game {
  const x = structuredClone(g);
  for (const n of NATIONS) {
    if (n === seat) continue;
    const inv = x.nations[n].inventory;
    inv.capital += 17;
    inv.grain += 5;
    inv.iron += 3;
    inv.fuel += 9;
    x.nations[n].objective = 'scrambled';
    x.nations[n].assets.factory += 2;
    x.nations[n].ledger.factoryRevenue += 11;
  }
  return x;
}

function midGame(version: string): Sim {
  const s = new Sim(createGame(version));
  s.advanceTo('DIPLOMACY', 2);
  return s;
}

describe('bot campaigns', () => {
  for (const v of [RULES_V0_1, RULES_V0_2]) {
    it(`finish five rounds and repeat exactly under ${v.version}`, () => {
      for (const seed of [1, 2, 3]) {
        const a = runCampaign(v.version, seed);
        const b = runCampaign(v.version, seed);
        expect(a).toEqual(b);
        expect(a.rounds).toHaveLength(20);
        expect(Object.keys(a.scores)).toHaveLength(4);
      }
    });
  }

  it('never has a bot command refused for breaking a rule other than a race for shipping or stock', () => {
    for (const v of [RULES_V0_1, RULES_V0_2]) {
      for (let seed = 1; seed <= 20; seed++) {
        const r = runCampaign(v.version, seed);
        for (const k of Object.keys(r.rejected)) expect(k).toMatch(/^ACCEPT_TRADE:INSUFFICIENT_(CAPACITY|AVAILABLE)$/);
      }
    }
  }, 30_000); // many full campaigns: allow for a busy machine
});

describe('bots see only their own seat', () => {
  for (const [v, level] of [[RULES_V0_1, 'steady'], [RULES_V0_2, 'steady'], [RULES_V0_2, 'competitive']] as const) {
    it(`decide the same whatever rivals privately hold (${v.version}, ${level})`, () => {
      const s = midGame(v.version);
      for (const seat of NATIONS) {
        const pers = personalityFor(5, seat, level);
        for (const step of ['propose', 'respond', 'domestic', 'orders'] as const) {
          const a = botDecide(projectFor(s.game, seat), step, pers, 5);
          const b = botDecide(projectFor(scramble(s.game, seat), seat), step, pers, 5);
          expect(b).toEqual(a);
        }
      }
    });
  }
});

describe('v0.2 outlook privacy', () => {
  it('depends only on the seat itself and public facts', () => {
    const s = midGame(RULES_V0_2.version);
    for (const seat of NATIONS) {
      const a = projectFor(s.game, seat).me!.outlook;
      const b = projectFor(scramble(s.game, seat), seat).me!.outlook;
      expect(a).not.toBeNull();
      expect(b).toEqual(a);
    }
  });

  it('shows a provisional score once a round has finished, and none under v0.1', () => {
    const s = midGame(RULES_V0_2.version);
    const o = projectFor(s.game, 'MERIDIAN').me!.outlook!;
    expect(o.provisional?.round).toBe(1);
    expect(o.provisional!.total).toBe(o.provisional!.utilization + o.provisional!.income + o.provisional!.reserves + o.provisional!.harbors + o.provisional!.military);
    expect(projectFor(midGame(RULES_V0_1.version).game, 'MERIDIAN').me!.outlook).toBeNull();
  });
});

describe('v0.2 own-nation outlook hints', () => {
  it('never suggests a nation as a buyer of a good it produces itself', () => {
    const g = createGame(RULES_V0_2.version);
    const o = projectFor(g, 'CONTINENTAL').me!.outlook!;
    const iron = o.opportunities.find((x) => x.text.includes('spare iron'));
    expect(iron?.text).toContain('Meridian Commonwealth may want iron');
    expect(iron?.text).not.toContain('Iron Republic');
    const grain = o.opportunities.find((x) => x.text.includes('spare grain'));
    expect(grain?.text).toContain('Iron Republic');
    expect(grain?.text).not.toMatch(/Meridian|Azhar/);
  });
});

describe('Competitive computer players (decision S1)', () => {
  const all = (level: 'steady' | 'competitive') => Object.fromEntries(NATIONS.map((n) => [n, level]));
  it('use the army and harbors more than Steady, under the same rules, and repeat exactly', () => {
    let attacks = { steady: 0, competitive: 0 };
    let concessions = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const st = runCampaign(RULES_V0_2.version, seed, all('steady'));
      const co = runCampaign(RULES_V0_2.version, seed, all('competitive'));
      expect(runCampaign(RULES_V0_2.version, seed, all('competitive'))).toEqual(co);
      attacks.steady += st.attacks;
      attacks.competitive += co.attacks;
      concessions += co.harborRights;
      for (const k of Object.keys(co.rejected)) expect(k).toMatch(/^ACCEPT_TRADE:INSUFFICIENT_(CAPACITY|AVAILABLE)$/);
    }
    expect(attacks.competitive).toBeGreaterThan(attacks.steady);
    expect(concessions).toBeGreaterThan(0);
  }, 30_000);

  it('leave Steady unchanged: the default level is Steady', () => {
    for (let seed = 1; seed <= 5; seed++) expect(runCampaign(RULES_V0_2.version, seed, all('steady'))).toEqual(runCampaign(RULES_V0_2.version, seed));
  });
});
