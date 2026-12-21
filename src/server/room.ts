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
import { previewDomestic, projectFor, type DomesticPreview, type Viewer } from '../engine/projection.js';
import { replay, stateHash, type Fixture, type FixtureCommand } from '../engine/replay.js';
import type { Command, CommandBody, DomesticOrders, Game, InvestmentOrders, MilitaryOrders, NationId, Phase } from '../engine/types.js';
import { botDecide, personalityFor, type BotLevel, type BotStep } from '../bots/simple-bot.js';
import { NATION_IDS } from '../scenario/meridian-strait.v0_1.js';
import { RULES_V0_1_VERSION, rulesFor } from '../scenario/rulesets.js';
import type { Clock, FlowMeta, RoomMeta, RoomView, SeatFlow, Stage } from './protocol.js';

export type { Clock, FlowMeta, RoomMeta, RoomView, SeatFlow, Stage } from './protocol.js';

/**
 * v0.2 phase lengths, from the F§4 suggestions: Negotiate = briefing + diplomacy, Orders = domestic + orders,
 * Results = resolution. The clock starts by itself and only makes closing possible; it never closes a phase.
 */
export const STAGE_SECONDS: Record<Stage, number> = { LOBBY: 0, NEGOTIATE: 240, ORDERS: 180, RESULTS: 180, FINAL: 0 };
export const EXTEND_SECONDS = 30;

export function stageOf(phase: Phase, round: number): Stage {
  switch (phase) {
    case 'BRIEFING':
      return round === 1 ? 'LOBBY' : 'NEGOTIATE';
    case 'DIPLOMACY':
      return 'NEGOTIATE';
    case 'DOMESTIC':
    case 'ORDERS':
      return 'ORDERS';
    case 'RESOLUTION':
      return 'RESULTS';
    case 'FINAL':
      return 'FINAL';
  }
}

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
  clockHeldByPause?: boolean;
  commands: FixtureCommand[];
  requestIds: [string, RoomResult<{ commandId: string; code?: string; message?: string; accepted: boolean }>][];
  counter: number;
  /** Absent in saves made before v0.2: those rooms are v0.1. */
  rules?: string;
  flow?: FlowState;
}

interface FlowState {
  botsEnabled: boolean;
  ready: NationId[];
  extended: NationId[];
  queued: Partial<Record<NationId, { military: MilitaryOrders | null; investment: InvestmentOrders | null }>>;
  notices: Partial<Record<NationId, { round: number; text: string }[]>>;
  /** `${round}:${nation}` for bots that have made their opening proposals this round. */
  botsProposed: string[];
  seed: number;
  /** Solo game: one person against the computer, no clock (S2), computer level (S1). Absent in group rooms. */
  solo?: { level: BotLevel };
}

export type { BotLevel };

export interface RoomOptions {
  saveFile?: string;
  roomCode?: string;
  facilitatorKey?: string;
  now?: () => number;
  secret?: (bytes: number) => string;
  /** Ruleset version for a new room (default v0.1). A saved room keeps its own. */
  rules?: string;
  /** v0.2 rooms: computer players take seats nobody has claimed (default true). */
  bots?: boolean;
  /** v0.2 solo game: no clock, and the computer level. */
  solo?: { level: BotLevel };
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
  /** Addresses other devices can use to reach the room (set by the launcher in LAN mode); shown to the facilitator. */
  joinUrls: string[] = [];
  seats: Seat[];
  paused = false;
  /** The clock was running when the facilitator paused, so resuming starts it again. */
  private clockHeldByPause = false;
  clock: Clock = { endsAt: null, remaining: SUGGESTED_SECONDS.BRIEFING, running: false };
  commands: FixtureCommand[] = [];
  rev = 1;
  private counter = 0;
  private readonly requestResults = new Map<string, RoomResult<{ commandId: string; code?: string; message?: string; accepted: boolean }>>();
  private readonly now: () => number;
  private readonly secret: (bytes: number) => string;
  private readonly saveFile: string | undefined;
  /** Present in v0.2 rooms (three player-facing phases). */
  flow: FlowState | null = null;

  constructor(opts: RoomOptions = {}) {
    this.now = opts.now ?? Date.now;
    this.secret = opts.secret ?? ((n) => randomBytes(n).toString('hex'));
    this.saveFile = opts.saveFile;
    this.game = createGame(opts.rules ?? RULES_V0_1_VERSION);
    if (rulesFor(this.game.scenarioVersion).playerPhases === 'three') {
      this.flow = { botsEnabled: opts.bots ?? true, ready: [], extended: [], queued: {}, notices: {}, botsProposed: [], seed: 1 + (randomBytes(2).readUInt16BE(0) % 9973), ...(opts.solo ? { solo: { ...opts.solo } } : {}) };
    }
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
    do seat.rejoinCode = code(randomBytes(8), 6);
    while (this.seats.some((o) => o !== seat && o.rejoinCode === seat.rejoinCode));
    seat.lastSeen = this.now();
    this.touch();
    return { ok: true, token: seat.token, rejoinCode: seat.rejoinCode, nation: seat.nation };
  }

  /**
   * Move a seat to a new tab or device. The old token stops working, so only one tab controls a seat.
   * Rejoin codes are unique within the room, so the code alone finds the seat; a nation, if given, must match.
   */
  rejoin(roomCode: string, nation: string, rejoinCode: string): RoomResult<{ token: string; rejoinCode: string; nation: NationId }> {
    if (String(roomCode).trim().toUpperCase() !== this.roomCode) return err(403, 'BAD_ROOM_CODE', 'That room code is not right');
    const wanted = String(rejoinCode).trim().toUpperCase();
    const seat = wanted ? this.seats.find((s) => s.rejoinCode === wanted) : undefined;
    if (!seat) return err(403, 'BAD_REJOIN_CODE', 'That rejoin code is not right. Each nation has its own code: ask the facilitator, who can see them all.');
    if (nation && seat.nation !== nation) return err(403, 'BAD_REJOIN_CODE', `That code is not for ${nation}. Ask the facilitator for the right one.`);
    seat.token = this.secret(16);
    seat.lastSeen = this.now();
    this.touch();
    return { ok: true, token: seat.token, rejoinCode: wanted, nation: seat.nation };
  }

  // ---------------- views ----------------

  meta(): RoomMeta {
    const t = this.now();
    return {
      rev: this.rev,
      serverNow: t,
      paused: this.paused,
      clock: { ...this.clock },
      seats: this.seats.map((s) => ({
        nation: s.nation,
        claimed: !!s.token,
        connected: !!s.lastSeen && t - s.lastSeen < CONNECTED_WINDOW_MS && !!s.token,
        bot: this.isBot(s.nation),
      })),
      flow: this.flowMeta(),
    };
  }

  private flowMeta(): FlowMeta | null {
    const f = this.flow;
    if (!f) return null;
    const stage = stageOf(this.game.phase, this.game.round);
    return {
      rules: this.game.scenarioVersion,
      stage,
      ready: [...f.ready],
      extended: [...f.extended],
      botsEnabled: f.botsEnabled,
      closable: this.timeUp(),
      stageSeconds: STAGE_SECONDS[stage],
      extendSeconds: EXTEND_SECONDS,
      solo: f.solo ? { level: f.solo.level } : null,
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
            joinUrls: this.joinUrls,
          }
        : null;
    const seatFlow: SeatFlow | null =
      this.flow && viewer !== 'FACILITATOR'
        ? {
            queued: structuredClone(this.flow.queued[viewer] ?? { military: null, investment: null }),
            notices: structuredClone(this.flow.notices[viewer] ?? []),
          }
        : null;
    return { ok: true, view: { ...this.meta(), projection: projectFor(this.game, viewer), seatFlow, admin } };
  }

  // ---------------- commands ----------------

  command(token: string | undefined | null, req: CommandRequest): RoomResult<{ commandId: string; accepted: boolean; code?: string; message?: string }> {
    const viewer = this.viewerFor(token);
    if (!viewer) return err(401, 'NOT_SEATED', 'This tab does not control a seat');
    if (typeof req?.requestId !== 'string' || !/^[A-Za-z0-9-]{8,64}$/.test(req.requestId)) return err(400, 'BAD_REQUEST_ID', 'requestId required');
    const key = `${viewer}:${req.requestId}`;
    const seen = this.requestResults.get(key);
    if (seen) return seen; // idempotent retry: never applied twice
    // Every command names the round and phase it was meant for, so a stale tab can't act on a later phase.
    if (!Number.isInteger(req.expectedRound) || typeof req.expectedPhase !== 'string') return err(400, 'BAD_COMMAND', 'expectedRound and expectedPhase are required');
    if (req.type === 'ADVANCE_PHASE' && viewer !== 'FACILITATOR') return err(403, 'NOT_FACILITATOR', 'Only the facilitator advances phases');
    if (this.paused && viewer !== 'FACILITATOR') return err(423, 'ROOM_PAUSED', 'The facilitator has paused the game');

    if (this.flow) {
      const flowed = this.flowCommand(viewer, req);
      if (flowed) {
        this.requestResults.set(key, flowed);
        this.touch();
        return flowed;
      }
    }
    const out = this.applyAs(viewer, req.type, req.payload, req.expectedRound, req.expectedPhase);
    if (this.flow && viewer !== 'FACILITATOR' && out.accepted) {
      this.flow.ready = this.flow.ready.filter((n) => n !== viewer); // acting again means still working
      this.runBots();
    }
    this.requestResults.set(key, out);
    this.touch();
    return out;
  }

  /** Apply one command through the engine and log it. Never touches game state itself. */
  private applyAs(
    viewer: Viewer,
    type: CommandBody['type'],
    payload: unknown,
    expectedRound = this.game.round,
    expectedPhase = this.game.phase,
  ): { ok: true; commandId: string; accepted: boolean; code?: string; message?: string } {
    const id = `${viewer === 'FACILITATOR' ? 'F' : viewer}-${String(++this.counter).padStart(4, '0')}`;
    const cmd = {
      id,
      actor: viewer,
      type,
      expectedRound,
      expectedPhase,
      ...(payload !== undefined ? { payload } : {}),
    } as Command;
    const before = this.game.phase;
    const res = apply(this.game, cmd);
    this.game = res.game;
    this.commands.push(res.ok ? { command: cmd } : { command: cmd, expectReject: res.code });
    if (res.ok && this.game.phase !== before && !this.flow) this.resetClock();
    return res.ok
      ? { ok: true as const, commandId: id, accepted: true }
      : { ok: true as const, commandId: id, accepted: false, code: res.code, message: res.message };
  }

  // ---------------- v0.2 flow: three phases, Ready, timer, computer players ----------------

  /** A seat nobody has claimed is played by the computer when bots are on (v0.2 rooms only). */
  isBot(n: NationId): boolean {
    return !!this.flow?.botsEnabled && !this.seat(n).token;
  }

  private humans(): NationId[] {
    return this.seats.filter((s) => s.token).map((s) => s.nation);
  }

  private players(): NationId[] {
    return NATION_IDS.filter((n) => this.seat(n).token || this.isBot(n));
  }

  private timeUp(): boolean {
    if (this.clock.running) return (this.clock.endsAt ?? 0) <= this.now();
    return this.clock.remaining <= 0;
  }

  private notify(n: NationId, text: string) {
    const f = this.flow!;
    (f.notices[n] ??= []).push({ round: this.game.round, text });
    if (f.notices[n]!.length > 20) f.notices[n]!.shift();
  }

  /**
   * Room-level handling of v0.2 player actions. Returns null for ordinary engine commands.
   * - Facilitator "next phase" closes the whole player-facing phase.
   * - Army and build orders given during the Orders phase are checked now and carried out when it closes.
   */
  private flowCommand(viewer: Viewer, req: CommandRequest): RoomResult<{ commandId: string; accepted: boolean; code?: string; message?: string }> | null {
    if (req.type === 'ADVANCE_PHASE' && viewer === 'FACILITATOR') {
      if (req.expectedRound !== this.game.round || req.expectedPhase !== this.game.phase) {
        return { ok: true, commandId: '-', accepted: false, code: 'STALE_COMMAND', message: 'The phase has already moved on' };
      }
      this.closeStage();
      return { ok: true, commandId: 'stage', accepted: true };
    }
    if ((req.type === 'SUBMIT_MILITARY_ORDERS' || req.type === 'SUBMIT_INVESTMENT_ORDERS') && viewer !== 'FACILITATOR' && this.game.phase === 'DOMESTIC') {
      if (req.expectedRound !== this.game.round || req.expectedPhase !== this.game.phase) return { ok: true, commandId: '-', accepted: false, code: 'STALE_COMMAND', message: 'The phase has already moved on' };
      const check = this.checkQueued(viewer, req.type, req.payload);
      if (!check.ok) return { ok: true, commandId: '-', accepted: false, code: check.code, message: check.message };
      const q = (this.flow!.queued[viewer] ??= { military: null, investment: null });
      if (req.type === 'SUBMIT_MILITARY_ORDERS') q.military = structuredClone(req.payload as MilitaryOrders);
      else q.investment = structuredClone(req.payload as InvestmentOrders);
      this.flow!.ready = this.flow!.ready.filter((n) => n !== viewer);
      return { ok: true, commandId: 'queued', accepted: true };
    }
    return null;
  }

  /** Would these orders be accepted once domestic operations have run? Checked on a copy, own outcome only. */
  private checkQueued(n: NationId, type: CommandBody['type'], payload: unknown): { ok: true } | { ok: false; code: string; message: string } {
    const adv = apply(this.game, { id: 'check-advance', actor: 'FACILITATOR', type: 'ADVANCE_PHASE', expectedRound: this.game.round, expectedPhase: 'DOMESTIC' } as Command);
    if (!adv.ok) return { ok: false, code: adv.code, message: adv.message };
    const res = apply(adv.game, { id: 'check-order', actor: n, type, payload, expectedRound: this.game.round, expectedPhase: 'ORDERS' } as Command);
    return res.ok ? { ok: true } : { ok: false, code: res.code, message: res.message };
  }

  /** Close the current player-facing phase: run the engine phases it covers and start the next one. */
  private closeStage() {
    const f = this.flow!;
    const adv = () => this.applyAs('FACILITATOR', 'ADVANCE_PHASE', undefined);
    switch (this.game.phase) {
      case 'BRIEFING':
        adv();
        break;
      case 'DIPLOMACY':
        adv();
        break;
      case 'DOMESTIC': {
        for (const n of this.players()) if (this.isBot(n)) this.botStep(n, 'domestic');
        adv(); // → ORDERS
        for (const n of this.humans()) {
          const q = f.queued[n];
          if (q?.military) {
            const r = this.applyAs(n, 'SUBMIT_MILITARY_ORDERS', q.military);
            if (!r.accepted) this.notify(n, `Your army orders could not be carried out: ${r.message}`);
          }
          if (q?.investment) {
            const r = this.applyAs(n, 'SUBMIT_INVESTMENT_ORDERS', q.investment);
            if (!r.accepted) this.notify(n, `Your build orders could not be paid for: ${r.message}`);
          }
        }
        for (const n of this.players()) if (this.isBot(n)) this.botStep(n, 'orders');
        f.queued = {};
        adv(); // → RESOLUTION
        break;
      }
      case 'ORDERS':
        adv();
        break;
      case 'RESOLUTION':
        adv(); // → BRIEFING (next round) or FINAL
        if ((this.game.phase as Phase) === 'BRIEFING') adv(); // briefing is automatic: straight to Negotiate
        break;
      case 'FINAL':
        return;
    }
    f.ready = [];
    f.extended = [];
    this.startStageClock();
    this.runBots();
  }

  private startStageClock() {
    const secs = STAGE_SECONDS[stageOf(this.game.phase, this.game.round)];
    if (this.flow?.solo) {
      this.clock = { running: false, endsAt: null, remaining: secs }; // solo games have no clock (S2): Ready ends a phase
      return;
    }
    this.clockHeldByPause = secs > 0 && this.paused; // a phase closed during a pause starts its clock on resume
    this.clock = secs > 0 && !this.paused ? { running: true, endsAt: this.now() + secs * 1000, remaining: secs } : { running: false, endsAt: null, remaining: secs };
  }

  /** Market offers a computer player tried and failed to take (kept in memory only). */
  private triedOffers = new Set<string>();

  private botStep(n: NationId, step: BotStep) {
    const f = this.flow!;
    const d = botDecide(projectFor(this.game, n), step, personalityFor(f.seed, n, f.solo?.level ?? 'steady'), f.seed, this.players());
    let acted = 0;
    for (const c of d.commands) {
      if (c.type === 'TAKE_OFFER' && this.triedOffers.has(`${n}:${c.payload.offerId}`)) continue;
      const r = this.applyAs(n, c.type, 'payload' in c ? c.payload : undefined);
      // A computer player can't see its partner's free shipping or uncommitted goods. When its acceptance is
      // refused, it declines the trade, as a person would, instead of retrying it on every tick.
      if (!r.accepted && c.type === 'ACCEPT_TRADE') this.applyAs(n, 'DECLINE_TRADE', c.payload);
      // An offer it could not take (its own shipping or the poster's ran short) is not tried again.
      if (c.type === 'TAKE_OFFER') {
        if (!r.accepted) this.triedOffers.add(`${n}:${(c.payload as { offerId: string }).offerId}`);
        else acted++;
      } else acted++;
    }
    return acted;
  }

  /** Let computer players act on what is in front of them now: opening proposals, then answers. */
  runBots() {
    const f = this.flow;
    if (!f || !f.botsEnabled || this.paused) return;
    if (this.game.phase === 'DIPLOMACY') {
      for (const n of this.players()) {
        if (!this.isBot(n)) continue;
        const key = `${this.game.round}:${n}`;
        if (!f.botsProposed.includes(key)) {
          f.botsProposed.push(key);
          this.botStep(n, 'propose');
        }
      }
      for (let pass = 0; pass < 4; pass++) {
        let acted = 0;
        for (const n of this.players()) if (this.isBot(n)) acted += this.botStep(n, 'respond');
        if (!acted) break;
      }
    }
    if (this.game.phase === 'DOMESTIC') for (const n of this.players()) if (this.isBot(n)) this.botStep(n, 'domestic');
  }

  /** A seated player says they are done with this phase. When every seated player is ready, it closes. */
  setReady(token: string | undefined | null, ready: boolean, round: number, phase: Phase): RoomResult {
    const viewer = this.viewerFor(token);
    if (!viewer || viewer === 'FACILITATOR') return err(401, 'NOT_SEATED', 'Only seated players press Ready');
    if (!this.flow) return err(400, 'NO_FLOW', 'This room uses the facilitator-run phases');
    if (this.paused) return err(423, 'ROOM_PAUSED', 'The facilitator has paused the game');
    if (round !== this.game.round || phase !== this.game.phase) return err(409, 'STALE_COMMAND', 'The phase has already moved on');
    if (this.game.phase === 'FINAL') return err(409, 'GAME_OVER', 'The campaign has ended');
    if (stageOf(this.game.phase, this.game.round) === 'LOBBY') return err(409, 'NOT_STARTED', 'The facilitator starts the game');
    const f = this.flow;
    f.ready = f.ready.filter((n) => n !== viewer);
    if (ready) f.ready.push(viewer);
    const humans = this.humans();
    if (humans.length && humans.every((n) => f.ready.includes(n))) this.closeStage();
    this.touch();
    return { ok: true };
  }

  /** Each seated player may add 30 seconds once per phase. */
  extend(token: string | undefined | null, round: number, phase: Phase): RoomResult {
    const viewer = this.viewerFor(token);
    if (!viewer || viewer === 'FACILITATOR') return err(401, 'NOT_SEATED', 'Only seated players can add time');
    if (!this.flow) return err(400, 'NO_FLOW', 'This room uses the facilitator-run phases');
    if (this.paused) return err(423, 'ROOM_PAUSED', 'The facilitator has paused the game');
    if (round !== this.game.round || phase !== this.game.phase) return err(409, 'STALE_COMMAND', 'The phase has already moved on');
    if (this.flow.extended.includes(viewer)) return err(409, 'ALREADY_EXTENDED', 'You have already added time this phase');
    this.flow.extended.push(viewer);
    const s = EXTEND_SECONDS;
    if (this.clock.running) this.clock.endsAt = Math.max(this.now(), this.clock.endsAt ?? this.now()) + s * 1000;
    else this.clock.remaining = Math.max(0, this.clock.remaining) + s;
    this.touch();
    return { ok: true };
  }

  /** After 0:00, any seated player may close the phase. */
  closeByPlayer(token: string | undefined | null, round: number, phase: Phase): RoomResult {
    const viewer = this.viewerFor(token);
    if (!viewer || viewer === 'FACILITATOR') return err(401, 'NOT_SEATED', 'Only seated players can close the phase');
    if (!this.flow) return err(400, 'NO_FLOW', 'This room uses the facilitator-run phases');
    if (this.paused) return err(423, 'ROOM_PAUSED', 'The facilitator has paused the game');
    if (round !== this.game.round || phase !== this.game.phase) return err(409, 'STALE_COMMAND', 'The phase has already moved on');
    if (stageOf(this.game.phase, this.game.round) === 'LOBBY') return err(409, 'NOT_STARTED', 'The facilitator starts the game');
    if (!this.timeUp()) return err(409, 'TIME_LEFT', 'There is still time on the clock: press Ready instead');
    this.closeStage();
    this.touch();
    return { ok: true };
  }

  /** Facilitator: computer players on or off for empty seats. */
  setBots(token: string | undefined | null, enabled: boolean): RoomResult {
    if (!this.requireFacilitator(token)) return err(403, 'NOT_FACILITATOR', 'Facilitator only');
    if (!this.flow) return err(400, 'NO_FLOW', 'Computer players are part of the v0.2 rules');
    this.flow.botsEnabled = !!enabled;
    this.runBots();
    this.touch();
    return { ok: true };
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
    if (paused && !this.paused) {
      this.clockHeldByPause = this.clock.running;
      if (this.clock.running) this.stopClock();
    }
    const resuming = !paused && this.paused;
    this.paused = paused;
    if (resuming) {
      if (this.clockHeldByPause && this.clock.remaining > 0) this.clock = { running: true, endsAt: this.now() + this.clock.remaining * 1000, remaining: this.clock.remaining };
      this.clockHeldByPause = false;
      this.runBots(); // computer players wait while the game is paused
    }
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
    if (this.flow) {
      this.flow.ready = this.flow.ready.filter((n) => n !== seat.nation);
      delete this.flow.queued[seat.nation];
      this.runBots(); // the computer takes over the seat if bots are on
    }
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

  // ---------------- rewind (solo games) ----------------

  /**
   * Where each round's Negotiate phase began in the command log: the number of commands applied when the game first
   * reached that round's DIPLOMACY phase. Rewinding to round R keeps exactly that many commands.
   */
  roundStarts(): { round: number; commandIndex: number }[] {
    let g = createGame(this.game.scenarioVersion);
    const out: { round: number; commandIndex: number }[] = [];
    for (let i = 0; i < this.commands.length; i++) {
      g = apply(g, this.commands[i]!.command).game;
      if (g.phase === 'DIPLOMACY' && !out.some((x) => x.round === g.round)) out.push({ round: g.round, commandIndex: i + 1 });
    }
    return out;
  }

  /**
   * Rewind to the start of round R's Negotiate phase by replaying the first part of the command log. No rule is
   * involved: the engine replays the same commands to the same state, and computer players, which decide from the
   * room's seed and what they can see, make the same opening offers again. Seats and tokens are kept.
   * The caller keeps a copy of the game before the rewind (solo games archive it), so the other timeline survives.
   */
  rewindToRound(round: number): RoomResult<{ commandIndex: number; dropped: number }> {
    const f = this.flow;
    if (!f?.solo) return err(400, 'NOT_SOLO', 'Only solo games can be rewound');
    const start = this.roundStarts().find((x) => x.round === round);
    if (!start) return err(400, 'BAD_ROUND', `Round ${round} has not started in this game`);
    const dropped = this.commands.length - start.commandIndex;
    const kept = this.commands.slice(0, start.commandIndex);
    const rebuilt = replay({ name: 'rewind', scenarioVersion: this.game.scenarioVersion, description: '', commands: kept });
    this.commands = kept;
    this.game = rebuilt.game;
    // Command ids carry a running number; wind it back so new commands get the ids they had the first time.
    this.counter = Math.max(0, ...kept.map((c) => Number(/-(\d+)$/.exec(c.command.id)?.[1] ?? 0)));
    f.ready = [];
    f.extended = [];
    f.queued = {};
    f.botsProposed = f.botsProposed.filter((k) => Number(k.split(':')[0]) < round);
    for (const n of NATION_IDS) if (f.notices[n]) f.notices[n] = f.notices[n]!.filter((x) => x.round < round);
    this.requestResults.clear(); // answers to requests from the discarded timeline must not be replayed
    this.startStageClock();
    this.runBots();
    this.touch();
    return { ok: true, commandIndex: start.commandIndex, dropped };
  }

  // ---------------- clock ----------------

  private stopClock() {
    const left = this.clock.endsAt ? Math.max(0, Math.ceil((this.clock.endsAt - this.now()) / 1000)) : this.clock.remaining;
    this.clock = { running: false, endsAt: null, remaining: left };
  }

  /** Back to the full length of the current phase: the player-facing phase in v0.2 rooms, the engine phase in v0.1. */
  private resetClock() {
    const secs = this.flow ? STAGE_SECONDS[stageOf(this.game.phase, this.game.round)] : SUGGESTED_SECONDS[this.game.phase];
    this.clock = { running: false, endsAt: null, remaining: secs };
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
      clockHeldByPause: this.clockHeldByPause,
      commands: this.commands,
      requestIds: [...this.requestResults.entries()],
      counter: this.counter,
      rules: this.game.scenarioVersion,
      ...(this.flow ? { flow: this.flow } : {}),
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
    const rebuilt = replay({ name: 'saved', scenarioVersion: data.rules ?? RULES_V0_1_VERSION, description: '', commands: data.commands });
    this.flow = data.flow ?? null;
    this.game = rebuilt.game;
    (this as { roomCode: string }).roomCode = data.roomCode;
    (this as { facilitatorKey: string }).facilitatorKey = data.facilitatorKey;
    this.seats = data.seats;
    this.paused = data.paused;
    this.clock = data.clock;
    this.clockHeldByPause = data.clockHeldByPause ?? false;
    this.commands = data.commands;
    this.counter = data.counter;
    for (const [k, v] of data.requestIds) this.requestResults.set(k, v);
  }
}
