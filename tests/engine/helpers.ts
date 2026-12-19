import { expect } from 'vitest';
import { apply, createGame } from '../../src/engine/engine.js';
import { assertInvariants } from '../../src/engine/invariants.js';
import type { Command, CommandBody, Game, GameEvent, HarborId, NationId, Phase } from '../../src/engine/types.js';

type Body<T extends CommandBody['type']> = Extract<CommandBody, { type: T }>;

/** Test driver: issues commands with auto ids and expected round/phase; checks invariants after each (S4). */
export class Sim {
  game: Game;
  private n = 0;
  lastEvents: GameEvent[] = [];

  constructor(game?: Game) {
    this.game = game ?? createGame();
    assertInvariants(this.game);
  }

  command<T extends CommandBody['type']>(actor: NationId | 'FACILITATOR', type: T, payload?: Body<T>['payload']): Command {
    return { id: `c${++this.n}`, actor, expectedRound: this.game.round, expectedPhase: this.game.phase, type, payload } as Command;
  }

  /** Apply and require success. */
  do<T extends CommandBody['type']>(actor: NationId | 'FACILITATOR', type: T, payload?: Body<T>['payload']): GameEvent[] {
    const res = apply(this.game, this.command(actor, type, payload));
    if (!res.ok) throw new Error(`${type} by ${actor} rejected: ${res.code}: ${res.message}`);
    this.game = res.game;
    assertInvariants(this.game);
    this.lastEvents = res.events;
    return res.events;
  }

  /** Apply and require rejection with `code`; asserts that no state other than the journal changed. */
  reject<T extends CommandBody['type']>(code: string, actor: NationId | 'FACILITATOR', type: T, payload?: Body<T>['payload']): void {
    const before = structuredClone(this.game);
    const res = apply(this.game, this.command(actor, type, payload));
    expect(res.ok, `expected ${type} to be rejected with ${code}`).toBe(false);
    if (!res.ok) expect(res.code).toBe(code);
    const after = structuredClone(res.game);
    after.events = after.events.slice(0, before.events.length);
    after.nextSeq = before.nextSeq;
    expect(after).toEqual(before);
    this.game = res.game;
  }

  advance(): GameEvent[] {
    return this.do('FACILITATOR', 'ADVANCE_PHASE');
  }

  advanceTo(phase: Phase, round = this.game.round): void {
    let guard = 0;
    while (!(this.game.phase === phase && this.game.round === round)) {
      this.advance();
      if (++guard > 40) throw new Error(`could not reach round ${round} ${phase}`);
    }
  }

  /** Test-only state setup. The result must still satisfy every invariant. */
  patch(fn: (g: Game) => void): void {
    const g = structuredClone(this.game);
    fn(g);
    assertInvariants(g);
    this.game = g;
  }

  give(n: NationId, delta: Partial<Record<'capital' | 'grain' | 'iron' | 'fuel', number>>): void {
    this.patch((g) => {
      for (const [k, v] of Object.entries(delta)) g.nations[n].inventory[k as 'capital'] += v ?? 0;
    });
  }

  addGroups(n: NationId, count: number, location: 'HOME' | HarborId = 'HOME'): string[] {
    const ids: string[] = [];
    this.patch((g) => {
      const nation = g.nations[n];
      for (let i = 0; i < count; i++) {
        const id = `${n}-G${nation.nextGroupNumber++}`;
        nation.groups.push({ id, location, upkeepPaidRound: g.phase === 'BRIEFING' || g.phase === 'DIPLOMACY' || g.phase === 'DOMESTIC' ? null : g.round, createdRound: 0 });
        ids.push(id);
      }
    });
    return ids;
  }

  /** Put harbor `h` under occupation by `n` as of the start of the current round, with `groups` stationed there. */
  occupy(h: HarborId, n: NationId, groups: number, condition: 'FUNCTIONAL' | 'DISRUPTED' = 'DISRUPTED'): string[] {
    this.patch((g) => {
      const harbor = g.harbors[h];
      harbor.control = { kind: 'OCCUPIED', by: n, capturedRound: 0 };
      harbor.condition = condition;
      harbor.atRoundStart = { occupier: n, condition };
      harbor.rights = [];
    });
    return this.addGroups(n, groups, h);
  }

  nation(id: NationId) {
    return this.game.nations[id];
  }

  harbor(id: HarborId) {
    return this.game.harbors[id];
  }

  inv(id: NationId) {
    return { ...this.game.nations[id].inventory };
  }

  /** Propose a trade and have every other required approver accept it. Returns the trade id. */
  trade(
    from: NationId,
    payload: Body<'PROPOSE_TRADE'>['payload'],
  ): string {
    this.do(from, 'PROPOSE_TRADE', payload);
    const t = this.game.trades[this.game.trades.length - 1]!;
    for (const a of t.requiredApprovers) if (a !== from) this.do(a, 'ACCEPT_TRADE', { tradeId: t.id });
    return t.id;
  }

  /** Give the four nations' groups attack orders etc. */
  military(n: NationId, assignments: Record<string, 'HOLD' | 'WITHDRAW' | { attack: HarborId }>) {
    return this.do(n, 'SUBMIT_MILITARY_ORDERS', { assignments });
  }

  groupIds(n: NationId, where?: 'HOME' | HarborId): string[] {
    return this.nation(n).groups.filter((g) => where === undefined || g.location === where).map((g) => g.id);
  }

  record(round: number) {
    const r = this.game.history.find((h) => h.round === round);
    if (!r) throw new Error(`no record for round ${round}`);
    return r;
  }

  eventsOfType(type: string) {
    return this.game.events.filter((e) => e.type === type);
  }
}

/** Give a nation extra groups by building them in round 1 orders (activates round 2). Helper for military tests. */
export function stock(c: number, g: number, i: number, f: number) {
  return { capital: c, grain: g, iron: i, fuel: f };
}
