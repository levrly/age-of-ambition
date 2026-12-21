/**
 * Solo games (Milestone 2): one person against three computer players, started from the browser with no
 * facilitator setup. Each solo game is an ordinary v0.2 room with the computer in the other seats and no clock.
 *
 * Only the solo launcher (`npm run play`, local machine only) creates a SoloHost. Group rooms (`npm run room`)
 * have none, so nobody can reset or replace a group game through these controls.
 *
 * Files, all under the solo folder (default .room/solo, never committed):
 *   current.json            the game in progress (saved after every action, as any room)
 *   archive/<code>.json     finished or replaced games, kept for recovery and replay
 *   flags.jsonl             "Flag this moment" notes, one JSON object a line
 */
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import type { NationId } from '../engine/types.js';
import { stateHash } from '../engine/replay.js';
import { NATION_IDS } from '../scenario/meridian-strait.v0_1.js';
import { RULES_V0_6 } from '../scenario/rulesets.js';
import { Room, stageOf, type BotLevel, type RoomResult } from './room.js';
import type { SoloSeat, SoloStatus, SoloSummary } from './protocol.js';

export type { SoloSeat, SoloStatus, SoloSummary };

const LEVELS: BotLevel[] = ['steady', 'competitive'];

export class SoloHost {
  room: Room | null = null;
  private readonly currentFile: string;
  private readonly archiveDir: string;
  private readonly flagsFile: string;

  constructor(
    readonly dir: string,
    private readonly opts: { now?: () => number } = {},
  ) {
    mkdirSync(join(dir, 'archive'), { recursive: true });
    this.currentFile = join(dir, 'current.json');
    this.archiveDir = join(dir, 'archive');
    this.flagsFile = join(dir, 'flags.jsonl');
    if (existsSync(this.currentFile)) this.room = new Room({ saveFile: this.currentFile, ...this.timing() });
  }

  private timing() {
    return this.opts.now ? { now: this.opts.now } : {};
  }

  private summary(r: Room): SoloSummary {
    const human = r.seats.find((s) => s.token)?.nation ?? null;
    const scores = r.game.result ? (Object.fromEntries(NATION_IDS.map((n) => [n, r.game.result!.scores[n].total])) as Record<NationId, number>) : null;
    return {
      code: r.roomCode,
      nation: human,
      level: r.flow?.solo?.level ?? 'steady',
      round: r.game.round,
      phase: stageOf(r.game.phase, r.game.round),
      over: r.game.phase === 'FINAL',
      scores,
      commands: r.commands.length,
    };
  }

  status(): SoloStatus {
    const archive = readdirSync(this.archiveDir)
      .filter((f) => f.endsWith('.json'))
      .sort()
      .reverse()
      .slice(0, 20)
      .map((file) => {
        try {
          return { ...this.summary(new Room({ saveFile: join(this.archiveDir, file), ...this.timing() })), file, ...(file.includes('-before-rewind') ? { rewound: true } : {}) };
        } catch {
          return null; // an unreadable archive is skipped, never deleted
        }
      })
      .filter((x): x is SoloSummary & { file: string } => !!x);
    const current = this.room ? { ...this.summary(this.room), rewindTo: this.room.roundStarts().map((x) => x.round) } : null;
    return { solo: true, current, archive };
  }

  /** Move the game in progress to the archive. It stays replayable and can be reopened. */
  private archiveCurrent() {
    if (!this.room || !existsSync(this.currentFile)) return;
    renameSync(this.currentFile, join(this.archiveDir, `${this.stamp()}-${this.room.roomCode}.json`));
    this.room = null;
  }

  /** Start a new solo game: the person takes `nation`, the computer the rest. The previous game is archived first. */
  start(nation: string, level: string = 'steady'): RoomResult<SoloSeat> {
    if (!(NATION_IDS as readonly string[]).includes(nation)) return { ok: false, status: 400, code: 'BAD_NATION', message: 'Unknown nation' };
    if (!(LEVELS as string[]).includes(level)) return { ok: false, status: 400, code: 'BAD_LEVEL', message: 'Unknown computer level' };
    this.archiveCurrent();
    const r = new Room({ saveFile: this.currentFile, rules: RULES_V0_6.version, bots: true, solo: { level: level as BotLevel }, ...this.timing() });
    const j = r.join(r.roomCode, nation);
    if (!j.ok) return j;
    // Start straight away: the facilitator's only job in a solo game. Computer players make their first offers now.
    const started = r.command(r.facilitatorKey, { requestId: `solo-start-${r.roomCode}`, type: 'ADVANCE_PHASE', expectedRound: 1, expectedPhase: 'BRIEFING' });
    if (!started.ok || !started.accepted) return { ok: false, status: 500, code: 'START_FAILED', message: 'The game could not start' };
    this.room = r;
    return { ok: true, token: j.token, rejoinCode: j.rejoinCode, nation: j.nation };
  }

  /** Pick up the game in progress in this browser tab. The seat's token is reissued, so an older tab lets go. */
  continue(): RoomResult<SoloSeat> {
    const r = this.room;
    const seat = r?.seats.find((s) => s.token && s.rejoinCode);
    if (!r || !seat) return { ok: false, status: 404, code: 'NO_GAME', message: 'There is no solo game in progress' };
    return r.rejoin(r.roomCode, seat.nation, seat.rejoinCode!);
  }

  /** Reopen an archived game. The game in progress, if any, is archived first, so nothing is lost. */
  restore(file: string): RoomResult<SoloSeat> {
    if (!/^[\w.-]+\.json$/.test(file) || !existsSync(join(this.archiveDir, file))) return { ok: false, status: 404, code: 'NO_ARCHIVE', message: 'That saved game was not found' };
    this.archiveCurrent();
    renameSync(join(this.archiveDir, file), this.currentFile);
    this.room = new Room({ saveFile: this.currentFile, ...this.timing() });
    return this.continue();
  }

  /**
   * Rewind the game in progress to the start of a round's Negotiate phase. The game as it stood is archived first,
   * so the abandoned timeline stays replayable and can be reopened from Earlier games: rewinding is branching.
   */
  rewind(token: string | null, round: number): RoomResult<{ round: number; commandIndex: number; archived: string }> {
    const r = this.room;
    if (!r) return { ok: false, status: 404, code: 'NO_GAME', message: 'There is no solo game in progress' };
    const viewer = r.viewerFor(token);
    if (!viewer || viewer === 'FACILITATOR') return { ok: false, status: 401, code: 'NOT_SEATED', message: 'Only the player can rewind' };
    if (!Number.isInteger(round) || !r.roundStarts().some((x) => x.round === round)) return { ok: false, status: 400, code: 'BAD_ROUND', message: `Round ${round} has not started in this game` };
    const archived = `${this.stamp()}-${r.roomCode}-before-rewind.json`;
    copyFileSync(this.currentFile, join(this.archiveDir, archived));
    const res = r.rewindToRound(round);
    if (!res.ok) return res;
    return { ok: true, round, commandIndex: res.commandIndex, archived };
  }

  private stamp() {
    return new Date(this.opts.now?.() ?? Date.now()).toISOString().replace(/[:.]/g, '-');
  }

  /**
   * "Flag this moment": one sentence from the player, stored locally with enough context to find the moment again
   * (the game's code and command-log position replay it exactly). Nothing is sent anywhere.
   */
  flag(token: string | null, text: string): RoomResult<{ saved: string }> {
    const r = this.room;
    if (!r) return { ok: false, status: 404, code: 'NO_GAME', message: 'There is no solo game in progress' };
    const viewer = r.viewerFor(token);
    if (!viewer || viewer === 'FACILITATOR') return { ok: false, status: 401, code: 'NOT_SEATED', message: 'Only the player can flag a moment' };
    const note = String(text ?? '').trim().slice(0, 1000);
    if (!note) return { ok: false, status: 400, code: 'EMPTY', message: 'Write a sentence about what you noticed' };
    const record = {
      at: new Date(this.opts.now?.() ?? Date.now()).toISOString(),
      note,
      game: r.roomCode,
      nation: viewer,
      round: r.game.round,
      phase: r.game.phase,
      stage: stageOf(r.game.phase, r.game.round),
      rules: r.game.scenarioVersion,
      level: r.flow?.solo?.level ?? null,
      seed: r.flow?.seed ?? null,
      commandIndex: r.commands.length,
      stateHash: stateHash(r.game),
    };
    appendFileSync(this.flagsFile, JSON.stringify(record) + '\n');
    return { ok: true, saved: record.at };
  }

  flags(): unknown[] {
    if (!existsSync(this.flagsFile)) return [];
    return readFileSync(this.flagsFile, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((l) => JSON.parse(l));
  }
}
