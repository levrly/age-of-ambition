/** Playtest reliability: clock pause and reset, Ready and order guards, forecasts, HTTP robustness, small engine fixes. */
import { connect, type AddressInfo } from 'node:net';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { playCampaign } from '../../src/bots/campaign.js';
import { createGame } from '../../src/engine/engine.js';
import { nationOutlook } from '../../src/engine/outlook.js';
import { buildStory } from '../../src/engine/story.js';
import type { NationId } from '../../src/engine/types.js';
import { createRoomServer } from '../../src/server/http.js';
import { Room, STAGE_SECONDS, stageOf, type CommandRequest } from '../../src/server/room.js';
import { RULES_V0_2 } from '../../src/scenario/rulesets.js';
import { Sim } from '../engine/helpers.js';

const NATIONS: NationId[] = ['IRON', 'MERIDIAN', 'CONTINENTAL', 'AZHAR'];
let reqN = 0;
const rid = () => `rel-${String(++reqN).padStart(6, '0')}`;
let clock = 1_900_000_000_000;
const now = () => clock;
const room = (bots = true) => new Room({ rules: RULES_V0_2.version, roomCode: 'PLAY', now, bots });
const seat = (r: Room, n: NationId) => {
  const j = r.join('PLAY', n);
  if (!j.ok) throw new Error(j.code);
  return j.token;
};
const cmd = (r: Room, token: string, type: CommandRequest['type'], payload?: unknown) =>
  r.command(token, { requestId: rid(), type, payload, expectedRound: r.game.round, expectedPhase: r.game.phase });
const start = (r: Room) => cmd(r, r.facilitatorKey, 'ADVANCE_PHASE');

describe('Clock: pause and reset', () => {
  it('resumes a running clock after a pause, with the time that was left', () => {
    const r = room();
    seat(r, 'AZHAR');
    start(r);
    clock += 10_000;
    r.setPaused(r.facilitatorKey, true);
    expect(r.clock).toMatchObject({ running: false, remaining: STAGE_SECONDS.NEGOTIATE - 10 });
    clock += 60_000; // a long pause uses none of the players' time
    r.setPaused(r.facilitatorKey, false);
    expect(r.clock).toMatchObject({ running: true, endsAt: clock + (STAGE_SECONDS.NEGOTIATE - 10) * 1000 });
  });

  it('leaves a clock the facilitator had stopped stopped', () => {
    const r = room();
    seat(r, 'AZHAR');
    start(r);
    r.clockAction(r.facilitatorKey, 'stop');
    r.setPaused(r.facilitatorKey, true);
    r.setPaused(r.facilitatorKey, false);
    expect(r.clock.running).toBe(false);
  });

  it('starts the next phase clock on resume when the facilitator closed a phase during the pause', () => {
    const r = room();
    seat(r, 'AZHAR');
    start(r);
    r.setPaused(r.facilitatorKey, true);
    cmd(r, r.facilitatorKey, 'ADVANCE_PHASE'); // Negotiate → Orders while paused
    expect(stageOf(r.game.phase, r.game.round)).toBe('ORDERS');
    expect(r.clock.running).toBe(false);
    r.setPaused(r.facilitatorKey, false);
    expect(r.clock).toMatchObject({ running: true, endsAt: clock + STAGE_SECONDS.ORDERS * 1000 });
  });

  it('resets to the length of the current player phase (Negotiate 4 minutes, Orders 3)', () => {
    const r = room();
    seat(r, 'AZHAR');
    start(r);
    r.clockAction(r.facilitatorKey, 'reset');
    expect(r.clock.remaining).toBe(STAGE_SECONDS.NEGOTIATE);
    cmd(r, r.facilitatorKey, 'ADVANCE_PHASE');
    r.clockAction(r.facilitatorKey, 'reset');
    expect(r.clock.remaining).toBe(STAGE_SECONDS.ORDERS);
  });
});

describe('Guards', () => {
  it('does not let Ready start the game from the lobby', () => {
    const r = room();
    const az = seat(r, 'AZHAR');
    expect(r.setReady(az, true, r.game.round, r.game.phase)).toMatchObject({ ok: false, code: 'NOT_STARTED' });
    expect(stageOf(r.game.phase, r.game.round)).toBe('LOBBY');
  });

  it('refuses army or build orders meant for another phase', () => {
    const r = room();
    const az = seat(r, 'AZHAR');
    start(r);
    cmd(r, r.facilitatorKey, 'ADVANCE_PHASE'); // → Orders (engine DOMESTIC)
    const res = r.command(az, { requestId: rid(), type: 'SUBMIT_INVESTMENT_ORDERS', payload: { builds: {}, restorations: [] }, expectedRound: r.game.round, expectedPhase: 'DIPLOMACY' });
    expect(res).toMatchObject({ ok: true, accepted: false, code: 'STALE_COMMAND' });
    expect(r.view(az).ok && r.view(az).ok).toBe(true);
  });

  it('requires the round and phase on every command, but still answers a retry of an earlier request', () => {
    const r = room();
    const az = seat(r, 'AZHAR');
    start(r);
    const id = rid();
    const first = r.command(az, { requestId: id, type: 'WITHDRAW_TRADE_PROPOSAL', payload: { tradeId: 'none' }, expectedRound: r.game.round, expectedPhase: r.game.phase });
    expect(r.command(az, { requestId: id } as CommandRequest)).toEqual(first);
    expect(r.command(az, { requestId: rid(), type: 'WITHDRAW_TRADE_PROPOSAL', payload: { tradeId: 'none' } } as unknown as CommandRequest)).toMatchObject({ ok: false, code: 'BAD_COMMAND' });
  });
});

describe('Income forecast', () => {
  it('in the Orders phase, equals the income the round then records, for every nation in bot-played rooms', () => {
    for (let attempt = 0; attempt < 3; attempt++) {
      const r = room(true); // every seat played by the computer
      start(r);
      let checked = 0;
      while (r.game.phase !== 'FINAL') {
        if (r.game.phase === 'DOMESTIC') {
          const forecast = Object.fromEntries(NATIONS.map((n) => [n, nationOutlook(r.game, n).projectedIncome]));
          const round = r.game.round;
          cmd(r, r.facilitatorKey, 'ADVANCE_PHASE');
          const rec = r.game.history.find((h) => h.round === round)!;
          for (const n of NATIONS) {
            expect(forecast[n]!.basis).toBe('saved');
            expect(forecast[n]!.total, `${n} round ${round}`).toBe(rec.nations[n].netOperatingIncome);
            checked++;
          }
        } else cmd(r, r.facilitatorKey, 'ADVANCE_PHASE');
      }
      expect(checked).toBe(20);
    }
  });

  it('before trades settle, counts agreed trade capital and shipping fees, including a third-party carrier fee', () => {
    const s = new Sim(createGame(RULES_V0_2.version));
    s.advanceTo('DIPLOMACY');
    s.trade('AZHAR', { counterparty: 'IRON', give: { fuel: 1 }, receive: { capital: 4 }, carrier: 'MERIDIAN', fee: 1, feePayer: 'IRON' });
    const line = (n: NationId) => nationOutlook(s.game, n).projectedIncome.lines.find((l) => l.label.includes('trades'))?.amount ?? 0;
    const est = { IRON: line('IRON'), AZHAR: line('AZHAR'), MERIDIAN: line('MERIDIAN') };
    s.advance(); // settle
    expect(est.IRON).toBe(s.nation('IRON').ledger.tradeNetCapital);
    expect(est.AZHAR).toBe(s.nation('AZHAR').ledger.tradeNetCapital);
    expect(est.MERIDIAN).toBe(s.nation('MERIDIAN').ledger.tradeNetCapital);
    expect(est).toEqual({ IRON: -5, AZHAR: 4, MERIDIAN: 1 });
  });
});

describe('Small fixes', () => {
  it('does not call a game with tied attacks peaceful', () => {
    const { game } = playCampaign(RULES_V0_2.version, 3);
    const g = structuredClone(game);
    g.events = g.events.filter((e) => e.type !== 'HARBOR_CAPTURED' && e.type !== 'ATTACK_REPELLED');
    expect(buildStory(g).highlights.some((h) => h.title === 'Peace held')).toBe(true);
    g.events.push({ ...g.events[0]!, type: 'ATTACK_NOT_SELECTED', round: 3, data: { harbor: 'MARAVIA', nation: 'IRON', groups: [], reason: 'tied attackers; defender holds (D4)' } } as (typeof g.events)[number]);
    const story = buildStory(g);
    expect(story.highlights.some((h) => h.title === 'Peace held')).toBe(false);
    expect(story.highlights.find((h) => h.title === 'First shot')?.text).toContain('round 3');
  });

  it('lists a task group sent home unpaid only once', () => {
    const s = new Sim(createGame(RULES_V0_2.version));
    s.advanceTo('DIPLOMACY');
    // Iron's only group stands at Maravia with no capital to pay for it; it is sent home unpaid, and the home-groups
    // step must not list it again.
    const iron = s.game.nations.IRON;
    iron.groups[0]!.location = 'MARAVIA';
    s.game.harbors.MARAVIA.control = { kind: 'OCCUPIED', by: 'IRON', capturedRound: 0 };
    s.game.harbors.MARAVIA.atRoundStart = { ...s.game.harbors.MARAVIA.atRoundStart, occupier: 'IRON' };
    iron.inventory.capital = 0;
    s.advance(); // → DOMESTIC
    s.do('IRON', 'SUBMIT_DOMESTIC_ORDERS', { factoriesToRun: 0, grainPairsToSell: 0 });
    s.advance(); // run domestic operations
    const settled = s.game.events.filter((e) => e.type === 'UPKEEP_SETTLED' && e.data['nation'] === 'IRON').at(-1)!;
    const unpaid = settled.data['unpaidGroups'] as string[];
    expect(unpaid.length).toBe(new Set(unpaid).size);
  });
});

describe('HTTP', () => {
  let clientDir: string;
  beforeAll(() => {
    clientDir = mkdtempSync(join(tmpdir(), 'client-'));
    mkdirSync(join(clientDir, 'assets'));
    writeFileSync(join(clientDir, 'index.html'), '<!doctype html><title>room</title>');
  });
  afterAll(() => rmSync(clientDir, { recursive: true, force: true }));

  const raw = (port: number, line: string) =>
    new Promise<string>((resolve, reject) => {
      const sock = connect(port, '127.0.0.1', () => sock.write(`${line}\r\nHost: x\r\nConnection: close\r\n\r\n`));
      let data = '';
      sock.on('data', (d) => (data += d));
      sock.on('end', () => resolve(data));
      sock.on('error', reject);
    });

  it('answers a malformed address with 400 and keeps serving', async () => {
    const r = new Room();
    const server = createRoomServer(r, { clientDir });
    await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
    const port = (server.address() as AddressInfo).port;
    try {
      expect(await raw(port, 'GET //% HTTP/1.1')).toMatch(/^HTTP\/1\.1 400/);
      expect(await raw(port, 'GET /%E0%A4%A HTTP/1.1')).toMatch(/^HTTP\/1\.1 400/);
      const lobby = await fetch(`http://127.0.0.1:${port}/api/lobby`);
      expect(lobby.status).toBe(200);
    } finally {
      await new Promise((ok) => server.close(ok));
    }
  });

  it('sends the small room metadata with an "unchanged" poll, so time-up and connection lights stay current', async () => {
    const r = room();
    const az = seat(r, 'AZHAR');
    start(r);
    const server = createRoomServer(r, { clientDir });
    await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const get = async (path: string) => (await fetch(base + path, { headers: { authorization: `Bearer ${az}` } })).json() as Promise<Record<string, any>>;
    try {
      const first = await get('/api/state');
      expect(first['view'].flow.closable).toBe(false);
      clock += (STAGE_SECONDS.NEGOTIATE + 1) * 1000; // time runs out; nothing else changes
      const second = await get(`/api/state?since=${first['view'].rev}`);
      expect(second).toMatchObject({ unchanged: true, rev: first['view'].rev });
      expect(second['flow'].closable).toBe(true);
      expect(second['seats']).toHaveLength(4);
      expect(second['projection']).toBeUndefined();
    } finally {
      await new Promise((ok) => server.close(ok));
    }
  });
});
