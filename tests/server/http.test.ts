/**
 * Milestone 2 gate, server side: four seats complete both scripted campaigns over real HTTP.
 * After every command each seat's /api/state payload is checked for crossed private data,
 * and the room's exported log must replay to the live fingerprint and the engine's results.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Projection } from '../../src/engine/projection.js';
import { replay, type Fixture } from '../../src/engine/replay.js';
import type { NationId } from '../../src/engine/types.js';
import { createRoomServer } from '../../src/server/http.js';
import { Room, type RoomView } from '../../src/server/room.js';
import { MERIDIAN_STRAIT_V0_1 as S } from '../../src/scenario/meridian-strait.v0_1.js';
import { OBJECTIVES_V0_1 } from '../../src/scenario/meridian-strait.v0_1.objectives.js';

const NATIONS: NationId[] = ['IRON', 'MERIDIAN', 'CONTINENTAL', 'AZHAR'];
const load = (name: string) => JSON.parse(readFileSync(new URL(`../../fixtures/${name}.json`, import.meta.url), 'utf8')) as Fixture;

let clientDir: string;
beforeAll(() => {
  clientDir = mkdtempSync(join(tmpdir(), 'client-'));
  mkdirSync(join(clientDir, 'assets'));
  writeFileSync(join(clientDir, 'index.html'), '<!doctype html><title>room</title>');
  writeFileSync(join(clientDir, 'assets', 'app.js'), 'console.log(1)');
});
afterAll(() => rmSync(clientDir, { recursive: true, force: true }));

async function withServer<T>(room: Room, fn: (base: string) => Promise<T>): Promise<T> {
  const server = createRoomServer(room, { clientDir });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    return await fn(base);
  } finally {
    await new Promise((r) => server.close(r));
  }
}

async function call(base: string, path: string, token?: string | null, body?: unknown) {
  const res = await fetch(base + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, json: (await res.json().catch(() => null)) as Record<string, unknown> };
}

function checkSeatPayload(seat: NationId, raw: string, p: Projection, final: boolean) {
  expect(p.viewer).toBe(seat);
  expect(p.facilitator).toBeNull();
  expect(p.me!.id).toBe(seat);
  for (const other of NATIONS) if (other !== seat && !final) expect(raw.includes(OBJECTIVES_V0_1[other])).toBe(false);
  for (const e of p.events) {
    expect(e.visibility.scope).not.toBe('FACILITATOR');
    if (e.visibility.scope === 'PRIVATE') expect(e.visibility.to).toContain(seat);
  }
  for (const t of p.me!.trades) expect(t.requiredApprovers).toContain(seat);
  if (!final) expect(raw).not.toMatch(/"total":|"utilizedInfrastructure":|"stateHash":|"rejoinCodes":/);
  for (const v of Object.values(p.me!.inventory)) expect(Number.isInteger(v) && v >= 0).toBe(true);
}

async function playFixture(name: string) {
  const fixture = load(name);
  const expected = replay(fixture);
  const room = new Room();
  return withServer(room, async (base) => {
    const tokens = {} as Record<NationId, string>;
    for (const n of NATIONS) {
      const r = await call(base, '/api/join', null, { roomCode: room.roomCode, nation: n });
      expect(r.status).toBe(200);
      tokens[n] = r.json['token'] as string;
    }
    const F = room.facilitatorKey;
    let i = 0;
    for (const { command, expectReject } of fixture.commands) {
      const token = command.actor === 'FACILITATOR' ? F : tokens[command.actor];
      const r = await call(base, '/api/command', token, {
        requestId: `${name}-${String(++i).padStart(5, '0')}`,
        type: command.type,
        payload: 'payload' in command ? command.payload : undefined,
        expectedRound: command.expectedRound,
        expectedPhase: command.expectedPhase,
      });
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      expect(r.json['accepted'], `${command.id} ${String(r.json['code'])}`).toBe(!expectReject);
      if (expectReject) expect(r.json['code']).toBe(expectReject);
      for (const n of NATIONS) {
        const res = await fetch(`${base}/api/state`, { headers: { authorization: `Bearer ${tokens[n]}` } });
        const raw = await res.text();
        const v = (JSON.parse(raw) as { view: RoomView }).view;
        checkSeatPayload(n, raw, v.projection, v.projection.phase === 'FINAL');
      }
    }
    const ex = await call(base, '/api/facilitator/export', F);
    const exported = ex.json as unknown as { fixture: Fixture; stateHash: string };
    const rebuilt = replay(exported.fixture);
    return { room, expected, rebuilt, exported, tokens, base };
  });
}

describe('Four seats over HTTP', () => {
  for (const name of ['economic-5r', 'occupation-5r']) {
    it(`${name}: completes all five rounds with no crossed data; the export replays to the live state and engine results`, async () => {
      const { room, expected, rebuilt, exported } = await playFixture(name);
      expect(room.game.phase).toBe('FINAL');
      expect(rebuilt.hash).toBe(exported.stateHash);
      expect(room.game.result).toEqual(expected.game.result);
      expect(room.game.history).toEqual(expected.game.history);
      const phases = room.game.events.filter((e) => e.type === 'PHASE_STARTED').length;
      expect(phases).toBe(25);
    }, 60_000);
  }

  it('rejects requests without a seat, oversize bodies, bad JSON and path traversal', async () => {
    const room = new Room();
    await withServer(room, async (base) => {
      // Refusals are game answers (HTTP 200, ok:false, logical status in the body) so browsers log no console errors.
      expect((await call(base, '/api/state')).json).toMatchObject({ ok: false, status: 401, code: 'NOT_SEATED' });
      expect((await call(base, '/api/command', 'x', { requestId: 'abcdefgh', type: 'ADVANCE_PHASE', expectedRound: 1, expectedPhase: 'BRIEFING' })).json).toMatchObject({ ok: false, status: 401 });
      expect((await call(base, '/api/join', null, { roomCode: 'ZZZZ', nation: 'IRON' })).json).toMatchObject({ ok: false, status: 403, code: 'BAD_ROOM_CODE' });
      const big = await fetch(`${base}/api/join`, { method: 'POST', body: 'x'.repeat(70_000) });
      expect(big.status).toBe(413);
      const bad = await fetch(`${base}/api/join`, { method: 'POST', body: '{nope' });
      expect(bad.status).toBe(400);
      const trav = await fetch(`${base}/..%2f..%2fpackage.json`);
      expect([403, 404]).toContain(trav.status);
      expect(await trav.text()).not.toContain('"devDependencies"');
      expect((await fetch(`${base}/`)).headers.get('content-type')).toContain('text/html');
      expect((await fetch(`${base}/assets/app.js`)).status).toBe(200);
      const lobby = await call(base, '/api/lobby');
      expect(JSON.stringify(lobby.json)).not.toContain(room.roomCode);
      expect(JSON.stringify(lobby.json)).not.toContain(room.facilitatorKey);
      expect(room.game.phase).toBe('BRIEFING');
    });
  });

  it('returns a small "unchanged" answer when nothing has changed since the last poll', async () => {
    const room = new Room();
    const j = room.join(room.roomCode, 'IRON');
    if (!j.ok) throw new Error('join');
    await withServer(room, async (base) => {
      const first = await call(base, '/api/state', j.token);
      const rev = (first.json['view'] as RoomView).rev;
      const second = await call(base, '/api/state?since=' + rev, j.token);
      expect(second.json).toMatchObject({ unchanged: true, rev });
    });
  });
});
