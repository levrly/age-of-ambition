/** World Analyst tier 0: scripted answers from the seat's own view, exact round explanations, and learning mode. */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { explainRound, SCRIPTED_QUESTIONS, scriptedAnswer } from '../../src/engine/analyst.js';
import { projectFor } from '../../src/engine/projection.js';
import type { Game, NationId } from '../../src/engine/types.js';
import { NATION_IDS } from '../../src/scenario/meridian-strait.v0_1.js';
import { SoloHost } from '../../src/server/solo.js';

const dirs: string[] = [];
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

/** Snapshots of a whole solo game (Competitive, so there is trading, harbor rights and fighting), at every phase. */
function playedGame(nation: NationId): Game[] {
  const d = mkdtempSync(join(tmpdir(), 'analyst-'));
  dirs.push(d);
  const host = new SoloHost(d);
  const s = host.start(nation, 'competitive');
  if (!s.ok) throw new Error(s.code);
  const r = host.room!;
  const snaps: Game[] = [structuredClone(r.game)];
  while (r.game.phase !== 'FINAL') {
    r.setReady(s.token, true, r.game.round, r.game.phase);
    snaps.push(structuredClone(r.game));
  }
  return snaps;
}

const answers = (g: Game, n: NationId, learning: boolean) => SCRIPTED_QUESTIONS.map((q) => scriptedAnswer(projectFor(g, n), q.id, learning));

describe('World Analyst scripted answers', () => {
  for (const n of NATION_IDS) {
    it(`answers ${n}'s questions the same whatever rivals privately hold, at every phase`, () => {
      for (const g of playedGame(n)) {
        if (g.phase === 'FINAL') continue;
        const h = structuredClone(g);
        for (const r of NATION_IDS.filter((x) => x !== n)) {
          h.nations[r].inventory.fuel += 5;
          h.nations[r].inventory.iron += 4;
          h.nations[r].inventory.capital = Math.max(0, h.nations[r].inventory.capital - 3);
        }
        for (const learning of [true, false]) expect(answers(h, n, learning)).toEqual(answers(g, n, learning));
      }
    });

    it(`explains every finished round for ${n}, adding up exactly to the ledger`, () => {
      const end = playedGame(n).at(-1)!;
      const p = projectFor(end, n);
      expect(p.me!.history.length).toBe(5);
      for (const rec of p.me!.history) {
        const x = explainRound(p, rec.round)!;
        for (const k of ['capital', 'grain', 'iron', 'fuel'] as const) {
          const sum = x.items.reduce((a, i) => a + (i.change[k] ?? 0), 0);
          expect(sum, `round ${rec.round} ${k}`).toBe(x.net[k]);
        }
      }
    });
  }

  it('gives facts only, with no suggestions, when learning mode is off', () => {
    for (const g of playedGame('MERIDIAN')) for (const a of answers(g, 'MERIDIAN', false)) expect(a.suggestion).toBeNull();
  });

  it('suggests moves in learning mode, and every answer names its sources', () => {
    const all = playedGame('IRON').flatMap((g) => (g.phase === 'FINAL' ? [] : answers(g, 'IRON', true)));
    expect(all.filter((a) => a.suggestion).length).toBeGreaterThan(5);
    for (const a of all) {
      expect(a.lines.length).toBeGreaterThan(0);
      expect(a.sources.length).toBeGreaterThan(0);
    }
  });

  it('round-one answers for each nation (snapshot for review)', () => {
    const out: Record<string, unknown> = {};
    for (const n of NATION_IDS) {
      const p = projectFor(playedGame(n)[0]!, n); // round 1 Negotiate, as a solo game starts
      out[n] = SCRIPTED_QUESTIONS.map((q) => {
        const a = scriptedAnswer(p, q.id, true);
        return { q: a.question, lines: a.lines, suggestion: a.suggestion };
      });
    }
    expect(out).toMatchSnapshot();
  });
});
