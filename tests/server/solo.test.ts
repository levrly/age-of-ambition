/** Solo games (Milestone 2): start, play to the end, continue after a restart, play again, recover, flag a moment. */
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { replay, stateHash } from '../../src/engine/replay.js';
import type { NationId } from '../../src/engine/types.js';
import { createRoomServer } from '../../src/server/http.js';
import { Room } from '../../src/server/room.js';
import { SoloHost } from '../../src/server/solo.js';
import { RULES_V0_2 } from '../../src/scenario/rulesets.js';

let clock = 1_800_000_000_000;
const now = () => (clock += 1000);
const dirs: string[] = [];
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), 'solo-'));
  dirs.push(d);
  return d;
};
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function playToEnd(r: Room, token: string) {
  let guard = 0;
  while (r.game.phase !== 'FINAL' && guard++ < 40) {
    const ok = r.setReady(token, true, r.game.round, r.game.phase);
    if (!ok.ok) throw new Error(ok.code);
  }
}

describe('solo games', () => {
  for (const nation of ['IRON', 'MERIDIAN', 'CONTINENTAL', 'AZHAR'] as NationId[]) {
    it(`plays a whole game as ${nation} against three computer players, with no clock and no facilitator`, () => {
      const host = new SoloHost(tmp(), { now });
      const s = host.start(nation);
      if (!s.ok) throw new Error(s.code);
      const r = host.room!;
      expect(r.game.phase).toBe('DIPLOMACY'); // started straight away
      expect(r.meta().seats.filter((x) => x.bot).map((x) => x.nation)).toEqual(['IRON', 'MERIDIAN', 'CONTINENTAL', 'AZHAR'].filter((n) => n !== nation));
      expect(r.meta().flow?.solo).toEqual({ level: 'steady' });
      expect(r.clock.running).toBe(false);
      // The computer players have already made their opening moves.
      expect(r.commands.some((c) => c.command.actor !== nation && c.command.actor !== 'FACILITATOR')).toBe(true);
      playToEnd(r, s.token);
      expect(r.game.phase).toBe('FINAL');
      expect(r.clock.running).toBe(false);
      const exp = r.export(r.facilitatorKey);
      if (!exp.ok) throw new Error(exp.code);
      expect(replay(exp.fixture).hash).toBe(stateHash(r.game));
      expect(host.status().current).toMatchObject({ nation, over: true });
    });
  }

  it('continues after a restart, and the old tab lets go', () => {
    const dir = tmp();
    const host = new SoloHost(dir, { now });
    const first = host.start('AZHAR');
    if (!first.ok) throw new Error(first.code);
    host.room!.setReady(first.token, true, 1, 'DIPLOMACY');
    const hash = stateHash(host.room!.game);
    const again = new SoloHost(dir, { now }); // the launcher restarted
    expect(stateHash(again.room!.game)).toBe(hash);
    const c = again.continue();
    if (!c.ok) throw new Error(c.code);
    expect(c.nation).toBe('AZHAR');
    expect(again.room!.viewerFor(c.token)).toBe('AZHAR');
    expect(again.room!.viewerFor(first.token)).toBeNull();
  });

  it('archives the old game on Play Again, and the archive can be reopened and replays exactly', () => {
    const dir = tmp();
    const host = new SoloHost(dir, { now });
    const a = host.start('IRON');
    if (!a.ok) throw new Error(a.code);
    playToEnd(host.room!, a.token);
    const finished = stateHash(host.room!.game);
    const b = host.start('MERIDIAN', 'steady');
    if (!b.ok) throw new Error(b.code);
    expect(host.room!.game.round).toBe(1);
    const st = host.status();
    expect(st.current).toMatchObject({ nation: 'MERIDIAN', over: false });
    expect(st.archive).toHaveLength(1);
    expect(st.archive[0]).toMatchObject({ nation: 'IRON', over: true });
    // Reopen the finished game: the Meridian game goes to the archive, nothing is lost.
    const back = host.restore(st.archive[0]!.file);
    if (!back.ok) throw new Error(back.code);
    expect(back.nation).toBe('IRON');
    expect(stateHash(host.room!.game)).toBe(finished);
    expect(readdirSync(join(dir, 'archive'))).toHaveLength(1);
    expect(host.status().archive[0]).toMatchObject({ nation: 'MERIDIAN' });
  });

  it('rewinds to the start of a round, exactly as it was, and keeps the other timeline', () => {
    const host = new SoloHost(tmp(), { now });
    const s = host.start('CONTINENTAL', 'competitive');
    if (!s.ok) throw new Error(s.code);
    const r = host.room!;
    const atStart: Record<number, string> = { 1: stateHash(r.game) };
    let guard = 0;
    while (r.game.phase !== 'FINAL' && guard++ < 40) {
      r.setReady(s.token, true, r.game.round, r.game.phase);
      if (r.game.phase === 'DIPLOMACY' && !atStart[r.game.round]) atStart[r.game.round] = stateHash(r.game);
    }
    expect(Object.keys(atStart)).toEqual(['1', '2', '3', '4', '5']);
    const finalHash = stateHash(r.game);
    expect(host.status().current!.rewindTo).toEqual([1, 2, 3, 4, 5]);

    for (const round of [3, 1]) {
      const res = host.rewind(s.token, round);
      if (!res.ok) throw new Error(res.code);
      // Same state as when the round began, computer players' opening offers included.
      expect(r.game.round).toBe(round);
      expect(r.game.phase).toBe('DIPLOMACY');
      expect(stateHash(r.game)).toBe(atStart[round]);
      expect(replay({ name: 'x', scenarioVersion: r.game.scenarioVersion, description: '', commands: r.commands }).hash).toBe(stateHash(r.game));
      expect(r.setReady(s.token, true, r.game.round, r.game.phase).ok).toBe(true); // the seat still works
      expect(host.status().archive.some((a) => a.file === res.archived && a.rewound)).toBe(true);
    }
    expect(host.status().current!.rewindTo).toEqual([1]);

    // The first abandoned timeline is still there and replays to its finished state.
    const first = host.status().archive.find((a) => a.rewound && a.over)!;
    const reopened = host.restore(first.file);
    if (!reopened.ok) throw new Error(reopened.code);
    expect(stateHash(host.room!.game)).toBe(finalHash);
  });

  it('refuses rewinds to rounds not reached, by others, and in group rooms', () => {
    const host = new SoloHost(tmp(), { now });
    const s = host.start('AZHAR');
    if (!s.ok) throw new Error(s.code);
    expect(host.rewind(s.token, 2)).toMatchObject({ ok: false, code: 'BAD_ROUND' });
    expect(host.rewind(s.token, 0)).toMatchObject({ ok: false, code: 'BAD_ROUND' });
    expect(host.rewind('nope', 1)).toMatchObject({ ok: false, code: 'NOT_SEATED' });
    expect(new Room({ rules: RULES_V0_2.version }).rewindToRound(1)).toMatchObject({ ok: false });
  });

  it('refuses unknown nations, levels and archive names', () => {
    const host = new SoloHost(tmp(), { now });
    expect(host.start('ATLANTIS')).toMatchObject({ ok: false, code: 'BAD_NATION' });
    expect(host.start('IRON', 'godlike')).toMatchObject({ ok: false, code: 'BAD_LEVEL' });
    expect(host.restore('../current.json')).toMatchObject({ ok: false, code: 'NO_ARCHIVE' });
    expect(host.continue()).toMatchObject({ ok: false, code: 'NO_GAME' });
  });

  it('saves a flagged moment locally with the game position, for the seated player only', () => {
    const host = new SoloHost(tmp(), { now });
    const s = host.start('CONTINENTAL');
    if (!s.ok) throw new Error(s.code);
    expect(host.flag(null, 'hello')).toMatchObject({ ok: false, code: 'NOT_SEATED' });
    expect(host.flag(host.room!.facilitatorKey, 'hello')).toMatchObject({ ok: false, code: 'NOT_SEATED' });
    expect(host.flag(s.token, '   ')).toMatchObject({ ok: false, code: 'EMPTY' });
    expect(host.flag(s.token, 'Not sure what to do with my grain.')).toMatchObject({ ok: true });
    const [f] = host.flags() as Record<string, unknown>[];
    expect(f).toMatchObject({
      note: 'Not sure what to do with my grain.',
      nation: 'CONTINENTAL',
      round: 1,
      phase: 'DIPLOMACY',
      rules: host.room!.game.scenarioVersion,
      commandIndex: host.room!.commands.length,
      stateHash: stateHash(host.room!.game),
    });
  });

  it('serves the solo controls only from a solo server', async () => {
    const clientDir = tmp();
    const host = new SoloHost(tmp(), { now });
    const soloServer = createRoomServer(null, { clientDir, solo: host });
    const group = new Room({ roomCode: 'PLAY', now });
    const groupServer = createRoomServer(group, { clientDir });
    await Promise.all([soloServer, groupServer].map((s) => new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok))));
    const url = (s: typeof soloServer, p: string) => `http://127.0.0.1:${(s.address() as { port: number }).port}${p}`;
    try {
      // Before any game, the state endpoint sends the browser home.
      expect((await fetch(url(soloServer, '/api/state'))).status).toBe(401);
      const started = await fetch(url(soloServer, '/api/solo/start'), { method: 'POST', body: JSON.stringify({ nation: 'AZHAR' }) });
      const seat = (await started.json()) as { token: string; nation: string };
      expect(seat.nation).toBe('AZHAR');
      const state = (await (await fetch(url(soloServer, '/api/state'), { headers: { authorization: `Bearer ${seat.token}` } })).json()) as { view: { projection: { me: { id: string } }; flow: { solo: unknown } } };
      expect(state.view.projection.me.id).toBe('AZHAR');
      expect(state.view.flow.solo).toEqual({ level: 'steady' });
      // A group room has no solo controls: nobody can reset or replace a group game through them.
      expect((await fetch(url(groupServer, '/api/solo/start'), { method: 'POST', body: JSON.stringify({ nation: 'AZHAR' }) })).status).toBe(404);
      expect((await fetch(url(groupServer, '/api/solo/status'))).status).toBe(404);
    } finally {
      soloServer.close();
      groupServer.close();
    }
  });
});
