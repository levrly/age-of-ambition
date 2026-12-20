/** Milestone 2 room: seats, tokens, idempotency, pause, conflicts, persistence, export. */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { replay, stateHash } from '../../src/engine/replay.js';
import type { Phase } from '../../src/engine/types.js';
import { Room, SUGGESTED_SECONDS, type CommandRequest } from '../../src/server/room.js';
import { MERIDIAN_STRAIT_V0_1 as S } from '../../src/scenario/meridian-strait.v0_1.js';
import { OBJECTIVES_V0_1 } from '../../src/scenario/meridian-strait.v0_1.objectives.js';

let reqN = 0;
const rid = () => `req-${String(++reqN).padStart(6, '0')}`;

function seatAll(room: Room) {
  const t = {} as Record<'IRON' | 'MERIDIAN' | 'CONTINENTAL' | 'AZHAR', string>;
  for (const n of ['IRON', 'MERIDIAN', 'CONTINENTAL', 'AZHAR'] as const) {
    const r = room.join(room.roomCode, n);
    if (!r.ok) throw new Error(r.code);
    t[n] = r.token;
  }
  return t;
}

function cmd(room: Room, token: string, type: CommandRequest['type'], payload?: unknown, requestId = rid()) {
  return room.command(token, { requestId, type, payload, expectedRound: room.game.round, expectedPhase: room.game.phase });
}

const F = (room: Room) => room.facilitatorKey;
const advance = (room: Room) => {
  const r = cmd(room, F(room), 'ADVANCE_PHASE');
  if (!r.ok || !r.accepted) throw new Error(`advance failed`);
};

describe('Seats and session tokens', () => {
  it('requires the room code, gives each seat to one tab, and reattaches with the rejoin code', () => {
    const room = new Room({ roomCode: 'ABCD' });
    expect(room.join('WXYZ', 'IRON')).toMatchObject({ ok: false, code: 'BAD_ROOM_CODE' });
    const first = room.join('abcd', 'IRON');
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(room.viewerFor(first.token)).toBe('IRON');
    // A second tab cannot take a claimed seat (no duplicate seat control).
    expect(room.join('ABCD', 'IRON')).toMatchObject({ ok: false, code: 'SEAT_TAKEN', status: 409 });
    expect(room.rejoin('ABCD', 'IRON', 'WRONG1')).toMatchObject({ ok: false, code: 'BAD_REJOIN_CODE' });
    // The code alone finds its seat; a nation that does not match the code is refused.
    expect(room.rejoin('ABCD', 'AZHAR', first.rejoinCode)).toMatchObject({ ok: false, code: 'BAD_REJOIN_CODE' });
    expect(room.rejoin('ABCD', '', first.rejoinCode)).toMatchObject({ ok: true, nation: 'IRON' });
    // Reattaching moves control: the old tab's token stops working.
    const moved = room.rejoin('ABCD', 'IRON', first.rejoinCode);
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;
    expect(room.viewerFor(first.token)).toBeNull();
    expect(room.viewerFor(moved.token)).toBe('IRON');
    expect(room.view(first.token)).toMatchObject({ ok: false, code: 'NOT_SEATED' });
  });

  it('takes the acting nation from the token only; payload fields cannot impersonate another seat', () => {
    const room = new Room();
    const t = seatAll(room);
    advance(room); // DIPLOMACY
    const r = room.command(t.IRON, {
      requestId: rid(),
      type: 'SUBMIT_HARBOR_REQUEST',
      payload: { harbor: 'MARAVIA', tier: 'ORDINARY', amount: 1, actor: 'AZHAR', nation: 'AZHAR' },
      expectedRound: 1,
      expectedPhase: 'DIPLOMACY',
      ...({ actor: 'AZHAR' } as object),
    } as CommandRequest);
    expect(r).toMatchObject({ ok: true, accepted: true });
    expect(room.game.harborRequests[0]!.nation).toBe('IRON');
    expect(room.commands.at(-1)!.command.actor).toBe('IRON');
  });

  it('lets only the facilitator advance, pause, run the clock, release seats and export', () => {
    const room = new Room();
    const t = seatAll(room);
    expect(cmd(room, t.IRON, 'ADVANCE_PHASE')).toMatchObject({ ok: false, code: 'NOT_FACILITATOR' });
    expect(room.setPaused(t.IRON, true)).toMatchObject({ ok: false, code: 'NOT_FACILITATOR' });
    expect(room.clockAction(t.IRON, 'start')).toMatchObject({ ok: false });
    expect(room.releaseSeat(t.IRON, 'AZHAR')).toMatchObject({ ok: false });
    expect(room.export(t.IRON)).toMatchObject({ ok: false });
    expect(room.view('nonsense')).toMatchObject({ ok: false, status: 401 });
    expect(room.game.phase).toBe('BRIEFING');
    expect(room.releaseSeat(F(room), 'AZHAR')).toEqual({ ok: true });
    expect(room.viewerFor(t.AZHAR)).toBeNull();
    expect(room.join(room.roomCode, 'AZHAR').ok).toBe(true);
  });

  it('gives the facilitator admin data and seats none of it', () => {
    const room = new Room();
    const t = seatAll(room);
    const fv = room.view(F(room));
    const sv = room.view(t.MERIDIAN);
    expect(fv.ok && fv.view.admin?.stateHash).toBe(stateHash(room.game));
    expect(sv.ok && sv.view.admin).toBeNull();
    const json = JSON.stringify(sv.ok && sv.view);
    expect(json).not.toContain(room.facilitatorKey);
    expect(json).not.toContain(t.IRON);
    expect(json).not.toContain(OBJECTIVES_V0_1.IRON);
  });
});

describe('Commands through the room', () => {
  it('never applies a retried request twice (double-click / network retry)', () => {
    const room = new Room();
    const t = seatAll(room);
    advance(room);
    const id = rid();
    const a = cmd(room, t.IRON, 'PROPOSE_TRADE', { counterparty: 'MERIDIAN', give: { iron: 1 }, receive: { capital: 2 }, carrier: 'MERIDIAN' }, id);
    const b = cmd(room, t.IRON, 'PROPOSE_TRADE', { counterparty: 'MERIDIAN', give: { iron: 1 }, receive: { capital: 2 }, carrier: 'MERIDIAN' }, id);
    expect(a).toEqual(b);
    expect(room.game.trades).toHaveLength(1);
    expect(room.commands).toHaveLength(2); // advance + one proposal
  });

  it('blocks player actions while paused without touching the game', () => {
    const room = new Room();
    const t = seatAll(room);
    advance(room);
    room.setPaused(F(room), true);
    const before = stateHash(room.game);
    expect(cmd(room, t.IRON, 'SUBMIT_HARBOR_REQUEST', { harbor: 'MARAVIA', tier: 'ORDINARY', amount: 1 })).toMatchObject({ ok: false, code: 'ROOM_PAUSED' });
    expect(stateHash(room.game)).toBe(before);
    room.setPaused(F(room), false);
    expect(cmd(room, t.IRON, 'SUBMIT_HARBOR_REQUEST', { harbor: 'MARAVIA', tier: 'ORDINARY', amount: 1 })).toMatchObject({ accepted: true });
  });

  it('rejects an action sent for a phase that has already closed (stale screen)', () => {
    const room = new Room();
    const t = seatAll(room);
    advance(room); // DIPLOMACY
    const stale = { requestId: rid(), type: 'SUBMIT_HARBOR_REQUEST' as const, payload: { harbor: 'MARAVIA', tier: 'ORDINARY', amount: 1 }, expectedRound: 1, expectedPhase: 'DIPLOMACY' as Phase };
    advance(room); // facilitator closes DIPLOMACY first
    expect(room.command(t.IRON, stale)).toMatchObject({ ok: true, accepted: false, code: 'STALE_COMMAND' });
    expect(room.game.harborRequests).toHaveLength(0);
  });

  it('resolves conflicting actions in arrival order: withdraw vs accept, and the same iron pledged twice', () => {
    const room = new Room();
    const t = seatAll(room);
    advance(room);
    cmd(room, t.IRON, 'PROPOSE_TRADE', { counterparty: 'MERIDIAN', give: { iron: 1 }, receive: { capital: 2 }, carrier: 'MERIDIAN' });
    const t1 = room.game.trades[0]!.id;
    expect(cmd(room, t.IRON, 'WITHDRAW_TRADE_PROPOSAL', { tradeId: t1 })).toMatchObject({ accepted: true });
    expect(cmd(room, t.MERIDIAN, 'ACCEPT_TRADE', { tradeId: t1 })).toMatchObject({ accepted: false });

    // Iron holds 5 iron after round-1 production; two buyers race for 3 each.
    expect(room.game.nations.IRON.inventory.iron).toBe(5);
    cmd(room, t.IRON, 'PROPOSE_TRADE', { counterparty: 'MERIDIAN', give: { iron: 3 }, receive: { capital: 2 }, carrier: 'MERIDIAN' });
    cmd(room, t.IRON, 'PROPOSE_TRADE', { counterparty: 'AZHAR', give: { iron: 3 }, receive: { capital: 2 }, carrier: 'IRON' });
    const [a, b] = room.game.trades.slice(-2).map((x) => x.id);
    expect(cmd(room, t.MERIDIAN, 'ACCEPT_TRADE', { tradeId: a })).toMatchObject({ accepted: true });
    expect(cmd(room, t.AZHAR, 'ACCEPT_TRADE', { tradeId: b })).toMatchObject({ accepted: false, code: 'INSUFFICIENT_AVAILABLE' });
    for (const n of Object.values(room.game.nations)) for (const v of Object.values(n.inventory)) expect(v).toBeGreaterThanOrEqual(0);
  });

  it('runs a display-only clock that never advances the phase by itself (D11)', () => {
    let now = 1_000_000;
    const room = new Room({ now: () => now });
    expect(room.clock.remaining).toBe(SUGGESTED_SECONDS.BRIEFING);
    advance(room);
    expect(room.clock).toEqual({ running: false, endsAt: null, remaining: 180 });
    room.clockAction(F(room), 'start');
    now += 200_000; // past the deadline
    expect(room.game.phase).toBe('DIPLOMACY');
    room.clockAction(F(room), 'stop');
    expect(room.clock.remaining).toBe(0);
    room.clockAction(F(room), 'add', 30);
    expect(room.clock.remaining).toBe(30);
    room.setPaused(F(room), true);
    expect(room.clock.running).toBe(false);
  });
});

describe('Persistence and export', () => {
  const dirs: string[] = [];
  afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

  it('restarts from the save file to the identical state, seats and tokens', () => {
    const dir = mkdtempSync(join(tmpdir(), 'room-'));
    dirs.push(dir);
    const file = join(dir, 'room.json');
    const room = new Room({ saveFile: file });
    const t = seatAll(room);
    advance(room);
    const id = rid();
    cmd(room, t.IRON, 'PROPOSE_TRADE', { counterparty: 'MERIDIAN', give: { iron: 1 }, receive: { capital: 2 }, carrier: 'MERIDIAN' }, id);
    cmd(room, t.MERIDIAN, 'ACCEPT_TRADE', { tradeId: room.game.trades[0]!.id });
    cmd(room, t.AZHAR, 'ACCEPT_TRADE', { tradeId: 'T1-99' }); // rejected, still logged
    const hash = stateHash(room.game);

    const again = new Room({ saveFile: file });
    expect(stateHash(again.game)).toBe(hash);
    expect(again.roomCode).toBe(room.roomCode);
    expect(again.viewerFor(t.IRON)).toBe('IRON');
    expect(again.viewerFor(room.facilitatorKey)).toBe('FACILITATOR');
    // A retry that arrives after the restart is still recognised.
    expect(cmd(again, t.IRON, 'PROPOSE_TRADE', {}, id)).toMatchObject({ accepted: true });
    expect(again.game.trades).toHaveLength(1);
  });

  it('exports a command log that replays to the live fingerprint, rejections included', () => {
    const room = new Room();
    const t = seatAll(room);
    advance(room);
    cmd(room, t.IRON, 'SUBMIT_HARBOR_REQUEST', { harbor: 'MARAVIA', tier: 'PRIMARY', amount: 2 }); // below minimum
    cmd(room, t.IRON, 'SUBMIT_HARBOR_REQUEST', { harbor: 'MARAVIA', tier: 'ORDINARY', amount: 1 });
    advance(room);
    const ex = room.export(F(room));
    expect(ex.ok).toBe(true);
    if (!ex.ok) return;
    expect(ex.fixture.commands.filter((c) => c.expectReject)).toHaveLength(1);
    expect(replay(ex.fixture).hash).toBe(ex.stateHash);
  });
});
