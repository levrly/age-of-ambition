/** Wire types shared by the room server and the browser client. No runtime code, no Node imports. */
import type { Projection } from '../engine/projection.js';
import type { NationId } from '../engine/types.js';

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
