/**
 * S5 Client projection test (D, "test payloads, not just hidden UI"; N2, N3, clarification 3).
 * Replays both fixtures and, after every command, checks every seat's serialized payload.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { apply, createGame } from '../../src/engine/engine.js';
import { previewDomestic, projectFor } from '../../src/engine/projection.js';
import type { Fixture } from '../../src/engine/replay.js';
import type { Game, NationId } from '../../src/engine/types.js';
import { MERIDIAN_STRAIT_V0_1 as S } from '../../src/scenario/meridian-strait.v0_1.js';
import { OBJECTIVES_V0_1 } from '../../src/scenario/meridian-strait.v0_1.objectives.js';
import { Sim } from './helpers.js';

const NATIONS: NationId[] = ['IRON', 'MERIDIAN', 'CONTINENTAL', 'AZHAR'];
const SCORE_KEYS = ['utilization', 'harborPoints', 'utilizedInfrastructure', 'netIncomePoints', 'economic', 'strategic', 'total', 'scores', 'groupsPaid'];

function keysDeep(x: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(x)) x.forEach((v) => keysDeep(v, out));
  else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) {
    out.add(k);
    keysDeep(v, out);
  }
  return out;
}

function checkSeat(g: Game, seat: NationId) {
  const p = projectFor(g, seat);
  const json = JSON.stringify(p);
  // Objectives: own visible throughout; others' hidden until FINAL (clarification 3).
  expect(p.me!.objective).toBe(OBJECTIVES_V0_1[seat]);
  for (const other of NATIONS) {
    if (other === seat) continue;
    if (g.phase !== 'FINAL') expect(json.includes(OBJECTIVES_V0_1[other]), `${seat} sees ${other}'s objective`).toBe(false);
  }
  // Only own private state.
  expect(p.facilitator).toBeNull();
  for (const n of NATIONS) expect(Object.keys(p.nations[n]).sort()).toEqual(['groups', 'id', 'name']);
  for (const t of p.me!.trades) expect(t.requiredApprovers).toContain(seat);
  for (const q of p.me!.harborRequests) expect(q.nation).toBe(seat);
  for (const e of p.events) {
    if (e.visibility.scope === 'FACILITATOR') throw new Error(`${seat} received facilitator event ${e.type}`);
    if (e.visibility.scope === 'PRIVATE') expect(e.visibility.to).toContain(seat);
  }
  // Outside the seat's own private journal entries, exactly one 'inventory' and 'orders' holder: the seat itself.
  const shared = JSON.stringify({ ...p, events: p.events.filter((e) => e.visibility.scope === 'PUBLIC') });
  expect(shared.match(/"inventory":/g)?.length ?? 0).toBe(1);
  expect(shared.match(/"orders":/g)?.length ?? 0).toBe(1);
  // No exact scores before the final reveal; broad standing labels only.
  if (g.phase !== 'FINAL') {
    const keys = keysDeep(p);
    for (const k of SCORE_KEYS) expect(keys.has(k), `${seat} payload has score key ${k} in ${g.round}/${g.phase}`).toBe(false);
    expect(p.final).toBeNull();
  } else {
    expect(p.final!.result.objectives[seat]).toBe(OBJECTIVES_V0_1[seat]);
  }
}

describe('S5 Client projection privacy', () => {
  for (const name of ['economic-5r', 'occupation-5r']) {
    it(`${name}: after every command, each seat payload holds only public facts and its own private state`, () => {
      const f = JSON.parse(readFileSync(new URL(`../../fixtures/${name}.json`, import.meta.url), 'utf8')) as Fixture;
      let g = createGame();
      for (const n of NATIONS) checkSeat(g, n);
      let checks = 0;
      for (const { command } of f.commands) {
        g = apply(g, command).game;
        for (const n of NATIONS) checkSeat(g, n);
        checks++;
      }
      expect(g.phase).toBe('FINAL');
      expect(checks).toBe(f.commands.length);
    });
  }

  it('hides a pending proposal and a standing bid from uninvolved nations', () => {
    const s = new Sim();
    s.advance();
    s.do('IRON', 'PROPOSE_TRADE', { counterparty: 'MERIDIAN', give: { iron: 2 }, receive: { capital: 3 }, carrier: 'MERIDIAN' });
    s.do('AZHAR', 'SUBMIT_HARBOR_REQUEST', { harbor: 'MARAVIA', tier: 'PRIMARY', amount: 8 });
    const cont = JSON.stringify(projectFor(s.game, 'CONTINENTAL'));
    expect(cont).not.toContain('T1-1');
    expect(cont).not.toContain('"amount":8');
    expect(JSON.stringify(projectFor(s.game, 'MERIDIAN'))).toContain('T1-1');
    expect(JSON.stringify(projectFor(s.game, 'IRON'))).not.toContain('"amount":8');
    expect(projectFor(s.game, 'AZHAR').me!.harborRequests).toHaveLength(1);
  });

  it('gives the facilitator the full state and submission status', () => {
    const s = new Sim();
    s.advanceTo('DOMESTIC');
    s.do('IRON', 'SUBMIT_DOMESTIC_ORDERS', { factoriesToRun: 1, grainPairsToSell: 0 });
    const p = projectFor(s.game, 'FACILITATOR');
    expect(p.me).toBeNull();
    expect(p.facilitator!.submissions.domestic).toEqual(['IRON']);
    expect(p.facilitator!.game.nations.AZHAR.objective).toBe(OBJECTIVES_V0_1.AZHAR);
  });
});

describe('Domestic preview', () => {
  it('matches the real phase-3 outcome exactly and leaves the game untouched', () => {
    const s = new Sim();
    s.advance();
    s.trade('IRON', { counterparty: 'MERIDIAN', give: { iron: 2 }, receive: { capital: 3 }, carrier: 'MERIDIAN' });
    s.trade('IRON', { counterparty: 'CONTINENTAL', give: { capital: 1 }, receive: { grain: 1 }, carrier: 'MERIDIAN', fee: 1, feePayer: 'IRON' });
    s.advance();
    const before = structuredClone(s.game);
    const pv = previewDomestic(s.game, 'IRON', { factoriesToRun: 1, grainPairsToSell: 0 });
    expect(s.game).toEqual(before);
    expect(pv.ok).toBe(true);
    expect(pv.after).toEqual({ capital: 17, grain: 0, iron: 2, fuel: 0 });
    expect(JSON.stringify(pv)).not.toContain('MERIDIAN-G1');
    expect(previewDomestic(s.game, 'IRON', { factoriesToRun: 3, grainPairsToSell: 0 }).code).toBe('FACTORY_INPUTS');
  });
});

describe('S5 Objectives never ship to the browser', () => {
  it('pins the rulebook objectives and keeps them out of the public scenario config', () => {
    expect(OBJECTIVES_V0_1).toEqual({
      IRON: 'Operate two factories in one round.',
      MERIDIAN: 'Hold preferential or primary rights at both harbors.',
      CONTINENTAL: 'Export the most grain across the campaign.',
      AZHAR: 'Supply fuel to every other nation at least once.',
    });
    const publicConfig = JSON.stringify(S);
    for (const text of Object.values(OBJECTIVES_V0_1)) expect(publicConfig).not.toContain(text);
  });

  it('the built client bundle contains no objective text (run after `npm run build:client`)', () => {
    const dir = new URL('../../dist/client/assets/', import.meta.url);
    if (!existsSync(dir)) return; // not built in this checkout
    const bundle = readdirSync(dir)
      .filter((f) => f.endsWith('.js'))
      .map((f) => readFileSync(new URL(f, dir), 'utf8'))
      .join('\n');
    expect(bundle.length).toBeGreaterThan(1000);
    for (const text of Object.values(OBJECTIVES_V0_1)) expect(bundle).not.toContain(text);
  });
});
