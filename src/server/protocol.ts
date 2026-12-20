/** Wire types shared by the room server and the browser client. No runtime code, no Node imports. */
import type { Projection } from '../engine/projection.js';
import type { InvestmentOrders, MilitaryOrders, NationId } from '../engine/types.js';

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
  seats: { nation: NationId; claimed: boolean; connected: boolean; bot: boolean }[];
  /** v0.2 rooms only: the three player-facing phases, Ready, the timer rule and computer players. */
  flow: FlowMeta | null;
}

/** Player-facing phases. LOBBY is round 1 before the game starts. */
export type Stage = 'LOBBY' | 'NEGOTIATE' | 'ORDERS' | 'RESULTS' | 'FINAL';

export interface FlowMeta {
  rules: string;
  stage: Stage;
  /** Seats whose player pressed Ready (computer players are always ready). */
  ready: NationId[];
  /** Seats that have used their one +30 seconds this phase. */
  extended: NationId[];
  botsEnabled: boolean;
  /** The timer reached 0:00: any player may now close the phase. */
  closable: boolean;
  stageSeconds: number;
  extendSeconds: number;
}

/** Private to one seat in a v0.2 room. */
export interface SeatFlow {
  /** Army and build orders given during the Orders phase, carried out when it closes. */
  queued: { military: MilitaryOrders | null; investment: InvestmentOrders | null };
  /** Messages for this seat only, newest last. */
  notices: { round: number; text: string }[];
}

export interface RoomView extends RoomMeta {
  projection: Projection;
  /** v0.2 rooms, seated players only. */
  seatFlow: SeatFlow | null;
  /** Facilitator only: rejoin codes for helping players, and the live fingerprint. */
  admin: { rejoinCodes: Record<NationId, string | null>; stateHash: string; commandCount: number; roomCode: string; joinUrls: string[] } | null;
}
