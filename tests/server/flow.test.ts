/** v0.2 room: three player-facing phases, Ready, the approved timer rule and computer players. */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { replay, stateHash } from '../../src/engine/replay.js';
import type { NationId } from '../../src/engine/types.js';
import { EXTEND_SECONDS, Room, STAGE_SECONDS, stageOf, type CommandRequest } from '../../src/server/room.js';
import { RULES_V0_2 } from '../../src/scenario/rulesets.js';

let reqN = 0;
const rid = () => `flow-${String(++reqN).padStart(6, '0')}`;
let clock = 1_800_000_000_000;
const now = () => clock;

function room(opts: { saveFile?: string; bots?: boolean } = {}) {
  return new Room({ rules: RULES_V0_2.version, roomCode: 'PLAY', now, ...opts });
}
function seat(r: Room, n: NationId) {
  const j = r.join('PLAY', n);
  if (!j.ok) throw new Error(j.code);
  return j.token;
}
function cmd(r: Room, token: string, type: CommandRequest['type'], payload?: unknown) {
  return r.command(token, { requestId: rid(), type, payload, expectedRound: r.game.round, expectedPhase: r.game.phase });
}
const stage = (r: Room) => stageOf(r.game.phase, r.game.round);
const ready = (r: Room, t: string) => r.setReady(t, true, r.game.round, r.game.phase);

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe('v0.2 room flow', () => {
  it('starts in the lobby; the facilitator starts the game and the clock starts by itself', () => {
    const r = room();
    seat(r, 'AZHAR');
    expect(stage(r)).toBe('LOBBY');
    expect(r.meta().flow?.rules).toBe(RULES_V0_2.version);
    expect(r.meta().seats.filter((s) => s.bot).map((s) => s.nation)).toEqual(['IRON', 'MERIDIAN', 'CONTINENTAL']);
    expect(cmd(r, r.facilitatorKey, 'ADVANCE_PHASE')).toMatchObject({ ok: true, accepted: true });
    expect(stage(r)).toBe('NEGOTIATE');
    expect(r.game.phase).toBe('DIPLOMACY');
    expect(r.clock).toMatchObject({ running: true, endsAt: clock + STAGE_SECONDS.NEGOTIATE * 1000 });
  });

  it('lets computer players answer a trade at once, under the same rules', () => {
    const r = room();
    const az = seat(r, 'AZHAR');
    cmd(r, r.facilitatorKey, 'ADVANCE_PHASE');
    // Azhar offers fuel to Meridian (a computer player whose factories need it) for capital.
    expect(cmd(r, az, 'PROPOSE_TRADE', { counterparty: 'MERIDIAN', give: { fuel: 2 }, receive: { capital: 2 } })).toMatchObject({ accepted: true });
    const t = r.game.trades.find((x) => x.proposer === 'AZHAR')!;
    expect(t.status).toBe('LOCKED');
    expect(t.carriage?.length).toBeGreaterThan(0); // shipping picked automatically
    // Every bot command went through the engine and is in the log.
    expect(r.commands.some((c) => c.command.actor === 'MERIDIAN' && c.command.type === 'ACCEPT_TRADE')).toBe(true);
  });

  it('has a computer player decline, not retry, a trade it cannot ship', () => {
    const r = room();
    const az = seat(r, 'AZHAR');
    cmd(r, r.facilitatorKey, 'ADVANCE_PHASE');
    // Neither side has any free shipping left this round.
    for (const n of ['AZHAR', 'MERIDIAN'] as const) r.game.nations[n].shipping.used = r.game.nations[n].shipping.capacity;
    expect(cmd(r, az, 'PROPOSE_TRADE', { counterparty: 'MERIDIAN', give: { fuel: 2 }, receive: { capital: 2 } })).toMatchObject({ accepted: true });
    const t = r.game.trades.find((x) => x.proposer === 'AZHAR')!;
    expect(t.status).toBe('DECLINED');
    for (let i = 0; i < 5; i++) r.runBots();
    const tries = r.commands.filter((c) => c.command.actor === 'MERIDIAN' && c.command.type === 'ACCEPT_TRADE');
    expect(tries).toHaveLength(1);
    expect(tries[0]!.expectReject).toBe('INSUFFICIENT_CAPACITY');
  });

  it('closes a phase when every seated player is Ready, and runs the hidden engine phases', () => {
    const r = room();
    const az = seat(r, 'AZHAR');
    const ir = seat(r, 'IRON');
    cmd(r, r.facilitatorKey, 'ADVANCE_PHASE');
    ready(r, az);
    expect(stage(r)).toBe('NEGOTIATE');
    ready(r, ir);
    expect(stage(r)).toBe('ORDERS');
    expect(r.game.phase).toBe('DOMESTIC');
    // Computer players have already given their domestic orders.
    expect(r.game.domesticOrders.MERIDIAN).toBeDefined();
    expect(r.game.domesticOrders.CONTINENTAL).toBeDefined();
  });

  it('takes army and build orders in the Orders phase and carries them out when it closes', () => {
    const r = room();
    const ir = seat(r, 'IRON');
    cmd(r, r.facilitatorKey, 'ADVANCE_PHASE');
    ready(r, ir);
    expect(cmd(r, ir, 'SUBMIT_DOMESTIC_ORDERS', { factoriesToRun: 1, grainPairsToSell: 0 })).toMatchObject({ accepted: true });
    // Iron Republic will have 10 + food 1 + factory 5 - upkeep 1 = 15 capital and 4 iron after domestic operations.
    expect(cmd(r, ir, 'SUBMIT_INVESTMENT_ORDERS', { builds: { factory: 3 }, restorations: [] })).toMatchObject({ accepted: false, code: 'INSUFFICIENT_IRON' });
    expect(cmd(r, ir, 'SUBMIT_INVESTMENT_ORDERS', { builds: { mine: 1, factory: 1 }, restorations: [] })).toMatchObject({ accepted: true, commandId: 'queued' });
    const v = r.view(ir);
    expect(v.ok && v.view.seatFlow?.queued.investment).toEqual({ builds: { mine: 1, factory: 1 }, restorations: [] });
    ready(r, ir);
    expect(stage(r)).toBe('RESULTS');
    expect(r.game.phase).toBe('RESOLUTION');
    expect(r.game.nations.IRON.pendingAssets.map((a) => a.kind).sort()).toEqual(['factory', 'mine']);
    ready(r, ir);
    expect(stage(r)).toBe('NEGOTIATE');
    expect(r.game.round).toBe(2);
    expect(r.game.phase).toBe('DIPLOMACY'); // briefing ran by itself
  });

  it('gives each player one +30 seconds per phase, and lets anyone close after 0:00', () => {
    const r = room();
    const az = seat(r, 'AZHAR');
    const ir = seat(r, 'IRON');
    cmd(r, r.facilitatorKey, 'ADVANCE_PHASE');
    const end = r.clock.endsAt!;
    expect(r.extend(az, 1, 'DIPLOMACY')).toEqual({ ok: true });
    expect(r.clock.endsAt).toBe(end + EXTEND_SECONDS * 1000);
    expect(r.extend(az, 1, 'DIPLOMACY')).toMatchObject({ ok: false, code: 'ALREADY_EXTENDED' });
    expect(r.extend(ir, 1, 'DIPLOMACY')).toEqual({ ok: true });
    expect(r.closeByPlayer(az, 1, 'DIPLOMACY')).toMatchObject({ ok: false, code: 'TIME_LEFT' });
    clock = r.clock.endsAt! + 1;
    expect(r.meta().flow?.closable).toBe(true);
    expect(r.closeByPlayer(az, 1, 'DIPLOMACY')).toEqual({ ok: true });
    expect(stage(r)).toBe('ORDERS');
    expect(r.meta().flow?.extended).toEqual([]);
    // A stale close (the phase already moved on) does nothing.
    expect(r.closeByPlayer(ir, 1, 'DIPLOMACY')).toMatchObject({ ok: false, code: 'STALE_COMMAND' });
  });

  it('plays a whole game with one person and three computer players, and the log replays exactly', () => {
    const dir = mkdtempSync(join(tmpdir(), 'flow-'));
    dirs.push(dir);
    const file = join(dir, 'room.json');
    const r = room({ saveFile: file });
    const me = seat(r, 'CONTINENTAL');
    cmd(r, r.facilitatorKey, 'ADVANCE_PHASE');
    let guard = 0;
    while (r.game.phase !== 'FINAL' && guard++ < 40) ready(r, me);
    expect(r.game.phase).toBe('FINAL');
    expect(r.game.result).not.toBeNull();
    const exp = r.export(r.facilitatorKey);
    if (!exp.ok) throw new Error(exp.code);
    expect(replay(exp.fixture).hash).toBe(stateHash(r.game));
    // Restart from the save: same game, same flow state.
    const again = new Room({ saveFile: file, now });
    expect(stateHash(again.game)).toBe(stateHash(r.game));
    expect(again.flow).toEqual(r.flow);
    expect(again.game.scenarioVersion).toBe(RULES_V0_2.version);
  });

  it('leaves empty seats empty when computer players are off', () => {
    const r = room({ bots: false });
    const az = seat(r, 'AZHAR');
    expect(r.meta().seats.some((s) => s.bot)).toBe(false);
    cmd(r, r.facilitatorKey, 'ADVANCE_PHASE');
    expect(r.game.trades).toHaveLength(0);
    ready(r, az);
    expect(r.game.domesticOrders.MERIDIAN).toBeUndefined();
  });
});
