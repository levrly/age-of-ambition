/**
 * Builds a replay fixture by playing commands through the real engine as they are written.
 * Any unexpected rejection aborts the build, so a committed fixture is always a valid game.
 */
import { apply, createGame } from '../../src/engine/engine.js';
import type { Fixture, FixtureCommand } from '../../src/engine/replay.js';
import type { CommandBody, Game, NationId } from '../../src/engine/types.js';

type Body<T extends CommandBody['type']> = Extract<CommandBody, { type: T }>;

export class Recorder {
  game: Game = createGame();
  readonly commands: FixtureCommand[] = [];
  private n = 0;

  constructor(private readonly prefix: string) {}

  private make<T extends CommandBody['type']>(actor: NationId | 'FACILITATOR', type: T, payload?: Body<T>['payload']) {
    return {
      id: `${this.prefix}-${String(++this.n).padStart(4, '0')}`,
      actor,
      expectedRound: this.game.round,
      expectedPhase: this.game.phase,
      type,
      ...(payload !== undefined ? { payload } : {}),
    } as FixtureCommand['command'];
  }

  do<T extends CommandBody['type']>(actor: NationId | 'FACILITATOR', type: T, payload?: Body<T>['payload']): void {
    const command = this.make(actor, type, payload);
    const res = apply(this.game, command);
    if (!res.ok) throw new Error(`[${this.prefix}] round ${this.game.round} ${this.game.phase}: ${type} by ${actor} rejected: ${res.code}: ${res.message}`);
    this.game = res.game;
    this.commands.push({ command });
  }

  /** Record a command that the engine must reject (demonstrates validation in the replay). */
  expectReject<T extends CommandBody['type']>(code: string, actor: NationId | 'FACILITATOR', type: T, payload?: Body<T>['payload']): void {
    const command = this.make(actor, type, payload);
    const res = apply(this.game, command);
    if (res.ok || res.code !== code) throw new Error(`[${this.prefix}] expected ${code} for ${type} by ${actor}, got ${res.ok ? 'accepted' : res.code}`);
    this.game = res.game;
    this.commands.push({ command, expectReject: code });
  }

  advance(): void {
    this.do('FACILITATOR', 'ADVANCE_PHASE');
  }

  /** Propose and have every other required party accept. Returns the trade id. */
  trade(from: NationId, payload: Body<'PROPOSE_TRADE'>['payload']): string {
    this.do(from, 'PROPOSE_TRADE', payload);
    const t = this.game.trades[this.game.trades.length - 1]!;
    for (const a of t.requiredApprovers) if (a !== from) this.do(a, 'ACCEPT_TRADE', { tradeId: t.id });
    return t.id;
  }

  fixture(name: string, description: string): Fixture {
    return { name, scenarioVersion: this.game.scenarioVersion, description, commands: this.commands };
  }
}
