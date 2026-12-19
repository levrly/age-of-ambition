import { createHash } from 'node:crypto';
import { apply, createGame } from './engine.js';
import type { Command, Game } from './types.js';

/** Canonical JSON: object keys sorted, so equal states always serialize identically. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const keys = Object.keys(value as object).filter((k) => (value as Record<string, unknown>)[k] !== undefined).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson((value as Record<string, unknown>)[k])}`).join(',')}}`;
}

/** SHA-256 fingerprint of the complete game state, including the event journal. */
export function stateHash(game: Game): string {
  return createHash('sha256').update(canonicalJson(game)).digest('hex');
}

export interface FixtureCommand {
  command: Command;
  /** If set, this command must be rejected with this code. */
  expectReject?: string;
}

export interface Fixture {
  name: string;
  scenarioVersion: string;
  description: string;
  commands: FixtureCommand[];
}

export interface ReplayResult {
  game: Game;
  hash: string;
  applied: number;
  rejected: { id: string; code: string; message: string }[];
}

/** Replay a fixture from a fresh game. Throws if a command is accepted/rejected contrary to the fixture. */
export function replay(fixture: Fixture): ReplayResult {
  let game = createGame();
  if (fixture.scenarioVersion !== game.scenarioVersion) {
    throw new Error(`Fixture is for ${fixture.scenarioVersion}, engine runs ${game.scenarioVersion}`);
  }
  let applied = 0;
  const rejected: ReplayResult['rejected'] = [];
  for (const { command, expectReject } of fixture.commands) {
    const res = apply(game, command);
    game = res.game;
    if (res.ok) {
      if (expectReject) throw new Error(`Command ${command.id} was expected to be rejected with ${expectReject} but was accepted`);
      applied++;
    } else {
      if (res.code !== expectReject) throw new Error(`Command ${command.id} rejected: ${res.code}: ${res.message}`);
      rejected.push({ id: command.id, code: res.code, message: res.message });
    }
  }
  return { game, hash: stateHash(game), applied, rejected };
}
