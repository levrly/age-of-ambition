/**
 * Server-authoritative local room (Milestone 2, H§6).
 *
 * The room wraps the pure engine. It adds only room concerns: seats and session tokens,
 * the acting nation (taken from the token, never from the client), command ids, idempotent
 * retries, a facilitator pause, a display-only phase clock, persistence and export.
 * Every game change goes through engine.apply(); the room never edits game state itself.
 *
 * The command log is a replay Fixture: `replay(room.export().fixture)` rebuilds the exact
 * live state, which is how the UI is verified against the engine (G14-style fingerprint).
 */
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { apply, createGame } from '../engine/engine.js';
import { previewDomestic, projectFor, type DomesticPreview, type Projection, type Viewer } from '../engine/projection.js';
import { replay, stateHash, type Fixture, type FixtureCommand } from '../engine/replay.js';
import type { Command, CommandBody, DomesticOrders, Game, NationId, Phase } from '../engine/types.js';
import { NATION_IDS } from '../scenario/meridian-strait.v0_1.js';

/** Suggested phase lengths from F§4 (minutes → seconds). Display only: the facilitator closes phases (D11). */
export const SUGGESTED_SECONDS: Record<Phase, number> = {
  BRIEFING: 60,
  DIPLOMACY: 180,
  DOMESTIC: 60,
  ORDERS: 120,
  RESOLUTION: 180,
  FINAL: 0,
};

export const CONNECTED_WINDOW_MS = 5000;

export interface Seat {
  nation: NationId;
  /** Secret bearer token of the one tab that controls this seat. */
  token: string | null;
  /** Short code the player can type to reattach from a new tab or device. */
  rejoinCode: string | null;
  lastSeen: number | null;
}

export interface Clock {
  /** Wall-clock deadline while running. */
  endsAt: number | null;
  /** Seconds left while paused or stopped. */
  remaining: number;
  running: boolean;
}

export interface RoomMeta {
  rev: number;
  serverNow: number;
  paused: boolean;
  clock: Clock;
  seats: { nation: NationId; claimed: boolean; connected: boolean }[];
}

export interface RoomView extends RoomMeta {
  projection: Projection;
  /** Facilitator only: rejoin codes for helping players, and the live fingerprint. */
  admin: { rejoinCodes: Record<NationId, string | null>; stateHash: string; commandCount: number; roomCode: string } | null;
}

export interface CommandRequest {
  /** Client-generated id; a retry with the same id returns the first answer without re-applying. */
  requestId: string;
  type: CommandBody['type'];
  payload?: unknown;
  expectedRound: number;
  expectedPhase: Phase;
}

export type RoomResult<T = object> = ({ ok: true } & T) | { ok: false; status: number; code: string; message: string };

interface SavedRoom {
  format: 'meridian-room/1';
  roomCode: string;
  facilitatorKey: string;
  seats: Seat[];
  paused: boolean;
  clock: Clock;
  commands: FixtureCommand[];
  requestIds: [string, RoomResult<{ commandId: string; code?: string; message?: string; accepted: boolean }>][];
  counter: number;
}

export interface RoomOptions {
  saveFile?: string;
  roomCode?: string;
  facilitatorKey?: string;
  now?: () => number;
  secret?: (bytes: number) => string;
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function code(bytes: Buffer, len: number) {
  return Array.from(bytes.subarray(0, len), (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
}

const err = (status: number, c: string, message: string) => ({ ok: false as const, status, code: c, message });

export class Room {
  game: Game;
  readonly roomCode: string;
  readonly facilitatorKey: string;
  seats: Seat[];
  paused = false;
  clock: Clock = { endsAt: null, remaining: SUGGESTED_SECONDS.BRIEFING, running: false };
  commands: FixtureCommand[] = [];
  rev = 1;
  private counter = 0;
  private readonly requestResults = new Map<string, RoomResult<{ commandId: string; code?: string; message?: string; accepted: boolean }>>();
  private readonly now: () => number;
  private readonly secret: (bytes: number) => string;
  private readonly saveFile: string | undefined;

  constructor(opts: RoomOptions = {}) {
    this.now = opts.now ?? Date.now;
    this.secret = opts.secret ?? ((n) => randomBytes(n).toString('hex'));
    this.saveFile = opts.saveFile;
    this.game = createGame();
    this.roomCode = opts.roomCode ?? code(randomBytes(8), 4);
    this.facilitatorKey = opts.facilitatorKey ?? this.secret(16);
    this.seats = NATION_IDS.map((nation) => ({ nation, token: null, rejoinCode: null, lastSeen: null }));
    if (this.saveFile && existsSync(this.saveFile)) this.load(this.saveFile);
    else this.save();
  }

  // ---------------- identity ----------------

  viewerFor(token: string | undefined | null): Viewer | null {
    if (!token) return null;
    if (token === this.facilitatorKey) return 'FACILITATOR';
    return this.seats.find((s) => s.token === token)?.nation ?? null;
  }

  private seat(n: NationId) {
    return this.seats.find((s) => s.nation === n)!;
  }

  /** Claim an unclaimed seat. A claimed seat can only be reattached with its rejoin code. */
  join(roomCode: string, nation: string): RoomResult<{ token: string; rejoinCode: string; nation: NationId }> {
    if (String(roomCode).trim().toUpperCase() !== this.roomCode) return err(403, 'BAD_ROOM_CODE', 'That room code is not right');
    const seat = this.seats.find((s) => s.nation === nation);
    if (!seat) return err(400, 'BAD_NATION', 'Unknown nation');
    if (seat.token) return err(409, 'SEAT_TAKEN', `${seat.nation} is already taken. Use its rejoin code to move it to this tab.`);
    seat.token = this.secret(16);
    seat.rejoinCode = code(randomBytes(8), 6);
    seat.lastSeen = this.now();
    this.touch();
    return { ok: true, token: seat.token, rejoinCode: seat.rejoinCode, nation: seat.nation };
  }

  /** Move a seat to a new tab or device. The old token stops working, so only one tab controls a seat. */
  rejoin(roomCode: string, nation: string, rejoinCode: string): RoomResult<{ token: string; rejoinCode: string; nation: NationId }> {
    if (String(roomCode).trim().toUpperCase() !== this.roomCode) return err(403, 'BAD_ROOM_CODE', 'That room code is not right');
    const seat = this.seats.find((s) => s.nation === nation);
    if (!seat) return err(400, 'BAD_NATION', 'Unknown nation');
    if (!seat.rejoinCode || String(rejoinCode).trim().toUpperCase() !== seat.rejoinCode) return err(403, 'BAD_REJOIN_CODE', 'That rejoin code is not right');
    seat.token = this.secret(16);
    seat.lastSeen = this.now();
    this.touch();
    return { ok: true, token: seat.token, rejoinCode: seat.rejoinCode, nation: seat.nation };
  }

  // ---------------- views ----------------

  meta(): RoomMeta {
    const t = this.now();
    return {
      rev: this.rev,
      serverNow: t,
      paused: this.paused,
      clock: { ...this.clock },
      seats: this.seats.map((s) => ({ nation: s.nation, claimed: !!s.token, connected: !!s.lastSeen && t - s.lastSeen < CONNECTED_WINDOW_MS && !!s.token })),
    };
  }

  view(token: string | undefined | null): RoomResult<{ view: RoomView }> {
    const viewer = this.viewerFor(token);
    if (!viewer) return err(401, 'NOT_SEATED', 'This tab does not control a seat. Join again or use your rejoin code.');
    if (viewer !== 'FACILITATOR') this.seat(viewer).lastSeen = this.now();
    const admin =
      viewer === 'FACILITATOR'
        ? {
            rejoinCodes: Object.fromEntries(this.seats.map((s) => [s.nation, s.rejoinCode])) as Record<NationId, string | null>,
            stateHash: stateHash(this.game),
            commandCount: this.commands.length,
            roomCode: this.roomCode,
          }
        : null;
    return { ok: true, view: { ...this.meta(), projection: projectFor(this.game, viewer), admin } };
  }

  // ---------------- commands ----------------

  command(token: string | undefined | null, req: CommandRequest): RoomResult<{ commandId: string; accepted: boolean; code?: string; message?: string }> {
    const viewer = this.viewerFor(token);
    if (!viewer) return err(401, 'NOT_SEATED', 'This tab does not control a seat');
    if (typeof req?.requestId !== 'string' || !/^[A-Za-z0-9-]{8,64}$/.test(req.requestId)) return err(400, 'BAD_REQUEST_ID', 'requestId required');
    const key = `${viewer}:${req.requestId}`;
    const seen = this.requestResults.get(key);
    if (seen) return seen; // idempotent retry: never applied twice
    if (req.type === 'ADVANCE_PHASE' && viewer !== 'FACILITATOR') return err(403, 'NOT_FACILITATOR', 'Only the facilitator advances phases');
    if (this.paused && viewer !== 'FACILITATOR') return err(423, 'ROOM_PAUSED', 'The facilitator has paused the game');

    const id = `${viewer === 'FACILITATOR' ? 'F' : viewer}-${String(++this.counter).padStart(4, '0')}`;
    const cmd = {
      id,
      actor: viewer,
      type: req.type,
      expectedRound: req.expectedRound,
      expectedPhase: req.expectedPhase,
      ...(req.payload !== undefined ? { payload: req.payload } : {}),
    } as Command;
    const before = this.game.phase;
    const res = apply(this.game, cmd);
    this.game = res.game;
    this.commands.push(res.ok ? { command: cmd } : { command: cmd, expectReject: res.code });
    if (res.ok && this.game.phase !== before) this.resetClock();
    const out = res.ok
      ? { ok: true as const, commandId: id, accepted: true }
      : { ok: true as const, commandId: id, accepted: false, code: res.code, message: res.message };
    this.requestResults.set(key, out);
    this.touch();
    return out;
  }

  previewDomestic(token: string | undefined | null, orders: DomesticOrders): RoomResult<{ preview: DomesticPreview }> {
    const viewer = this.viewerFor(token);
    if (!viewer || viewer === 'FACILITATOR') return err(401, 'NOT_SEATED', 'Preview is for seated nations');
    return { ok: true, preview: previewDomestic(this.game, viewer, orders) };
  }

  // ---------------- facilitator ----------------

  private requireFacilitator(token: string | undefined | null) {
    return this.viewerFor(token) === 'FACILITATOR';
  }

  setPaused(token: string | undefined | null, paused: boolean): RoomResult {
    if (!this.requireFacilitator(token)) return err(403, 'NOT_FACILITATOR', 'Facilitator only');
    this.paused = paused;
    if (paused && this.clock.running) this.stopClock();
    this.touch();
    return { ok: true };
  }

  clockAction(token: string | undefined | null, action: 'start' | 'stop' | 'reset' | 'add', seconds = 0): RoomResult {
    if (!this.requireFacilitator(token)) return err(403, 'NOT_FACILITATOR', 'Facilitator only');
    if (action === 'start' && !this.clock.running) this.clock = { running: true, endsAt: this.now() + this.clock.remaining * 1000, remaining: this.clock.remaining };
    if (action === 'stop' && this.clock.running) this.stopClock();
    if (action === 'reset') this.resetClock();
    if (action === 'add') {
      const s = Math.trunc(Number(seconds) || 0);
      if (this.clock.running) this.clock.endsAt = Math.max(this.now(), (this.clock.endsAt ?? this.now()) + s * 1000);
      this.clock.remaining = Math.max(0, this.clock.remaining + s);
    }
    this.touch();
    return { ok: true };
  }

  releaseSeat(token: string | undefined | null, nation: string): RoomResult {
    if (!this.requireFacilitator(token)) return err(403, 'NOT_FACILITATOR', 'Facilitator only');
    const seat = this.seats.find((s) => s.nation === nation);
    if (!seat) return err(400, 'BAD_NATION', 'Unknown nation');
    seat.token = null;
    seat.rejoinCode = null;
    seat.lastSeen = null;
    this.touch();
    return { ok: true };
  }

  /** The command log as a replay fixture, plus the live fingerprint it must reproduce. */
  export(token: string | undefined | null): RoomResult<{ fixture: Fixture; stateHash: string; round: number; phase: Phase }> {
    if (!this.requireFacilitator(token)) return err(403, 'NOT_FACILITATOR', 'Facilitator only');
    return {
      ok: true,
      fixture: {
        name: `room-${this.roomCode}`,
        scenarioVersion: this.game.scenarioVersion,
        description: 'Command log exported from a local room. Replays to the same state hash.',
        commands: structuredClone(this.commands),
      },
      stateHash: stateHash(this.game),
      round: this.game.round,
      phase: this.game.phase,
    };
  }

  // ---------------- clock ----------------

  private stopClock() {
    const left = this.clock.endsAt ? Math.max(0, Math.ceil((this.clock.endsAt - this.now()) / 1000)) : this.clock.remaining;
    this.clock = { running: false, endsAt: null, remaining: left };
  }

  private resetClock() {
    this.clock = { running: false, endsAt: null, remaining: SUGGESTED_SECONDS[this.game.phase] };
  }

  // ---------------- persistence ----------------

  private touch() {
    this.rev++;
    this.save();
  }

  private save() {
    if (!this.saveFile) return;
    const data: SavedRoom = {
      format: 'meridian-room/1',
      roomCode: this.roomCode,
      facilitatorKey: this.facilitatorKey,
      seats: this.seats,
      paused: this.paused,
      clock: this.clock,
      commands: this.commands,
      requestIds: [...this.requestResults.entries()],
      counter: this.counter,
    };
    mkdirSync(dirname(this.saveFile), { recursive: true });
    const tmp = `${this.saveFile}.tmp`;
    writeFileSync(tmp, JSON.stringify(data));
    renameSync(tmp, this.saveFile);
  }

  /** Rebuild from a save by replaying its command log through the engine. */
  private load(file: string) {
    const data = JSON.parse(readFileSync(file, 'utf8')) as SavedRoom;
    if (data.format !== 'meridian-room/1') throw new Error(`Unknown room save format in ${file}`);
    const rebuilt = replay({ name: 'saved', scenarioVersion: this.game.scenarioVersion, description: '', commands: data.commands });
    this.game = rebuilt.game;
    (this as { roomCode: string }).roomCode = data.roomCode;
    (this as { facilitatorKey: string }).facilitatorKey = data.facilitatorKey;
    this.seats = data.seats;
    this.paused = data.paused;
    this.clock = data.clock;
    this.commands = data.commands;
    this.counter = data.counter;
    for (const [k, v] of data.requestIds) this.requestResults.set(k, v);
  }
}
