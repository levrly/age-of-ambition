/**
 * Automated campaigns: four simple bots play a full five-round game through the ordinary command path.
 * Used to compare rulesets for dead ends and missing decisions. This is NOT evidence that the game is fun.
 */
import { apply, createGame } from '../engine/engine.js';
import { projectFor } from '../engine/projection.js';
import type { CommandBody, Game, GameEvent, NationId } from '../engine/types.js';
import { S, withScenario } from '../scenario/active.js';
import { botDecide, personalityFor, type BotLevel, type BotStep } from './simple-bot.js';

export const NATIONS = ['IRON', 'MERIDIAN', 'CONTINENTAL', 'AZHAR'] as const;

export interface NationRoundStat {
  round: number;
  nation: NationId;
  factoriesOwned: number;
  factoriesRun: number;
  /** Owned factories, but no iron or fuel for any of them, and no market (or no money) to buy it. */
  inputLocked: boolean;
  netIncome: number;
  tradesSettled: number;
  marketBought: number;
  marketCost: number;
  marketSold: number;
  marketRevenue: number;
  built: number;
  /** No factory ran, no trade settled, nothing built, nothing bought or sold on the market: only food income. */
  deadEnd: boolean;
  idleGoods: number;
}

export interface CampaignResult {
  version: string;
  seed: number;
  tradesProposed: number;
  tradesSettled: number;
  tradesDeclined: Record<string, number>;
  tradesExpired: number;
  rejected: Record<string, number>;
  builds: Record<string, number>;
  attacks: number;
  captures: number;
  repelled: number;
  harborRights: number;
  rounds: NationRoundStat[];
  finalGoods: Record<NationId, number>;
  scores: Record<NationId, number>;
  winners: NationId[];
  /** A nation with dead-end rounds two rounds in a row. */
  softLocks: NationId[];
}

/** `levels` sets each nation's computer level (default Steady for all, the original policy). */
export function runCampaign(version: string, seed: number, levels: Partial<Record<NationId, BotLevel>> = {}): CampaignResult {
  return playCampaign(version, seed, levels).result;
}

/** The same campaign, also returning the finished game (for the story screen and its tests). */
function playCampaign_(version: string, seed: number, levels: Partial<Record<NationId, BotLevel>> = {}): { result: CampaignResult; game: Game } {
  let game: Game = createGame(version);
  let counter = 0;
  const pers = Object.fromEntries(NATIONS.map((n) => [n, personalityFor(seed, n, levels[n] ?? 'steady')])) as Record<NationId, ReturnType<typeof personalityFor>>;
  const res: CampaignResult = {
    version, seed, tradesProposed: 0, tradesSettled: 0, tradesDeclined: {}, tradesExpired: 0, rejected: {}, builds: {},
    attacks: 0, captures: 0, repelled: 0, harborRights: 0, rounds: [], finalGoods: {} as Record<NationId, number>,
    scores: {} as Record<NationId, number>, winners: [], softLocks: [],
  };
  const bump = (o: Record<string, number>, k: string, by = 1) => (o[k] = (o[k] ?? 0) + by);

  const send = (actor: NationId | 'FACILITATOR', body: CommandBody): GameEvent[] => {
    const r = apply(game, { ...body, id: `${actor}-${++counter}`, actor, expectedRound: game.round, expectedPhase: game.phase } as never);
    game = r.game;
    if (!r.ok) {
      bump(res.rejected, `${body.type}:${r.code}`);
      return [];
    }
    return r.events;
  };
  const step = (n: NationId, s: BotStep) => {
    const d = botDecide(projectFor(game, n), s, pers[n], seed);
    for (const x of d.declines) bump(res.tradesDeclined, x.reason);
    for (const c of d.commands) send(n, c);
  };
  const advance = () => send('FACILITATOR', { type: 'ADVANCE_PHASE' });

  let guard = 0;
  while (game.phase !== 'FINAL' && guard++ < 100) {
    switch (game.phase) {
      case 'DIPLOMACY':
        for (let wave = 0; wave < 2; wave++) {
          for (const n of NATIONS) step(n, 'propose');
          for (let k = 0; k < 2; k++) for (const n of NATIONS) step(n, 'respond');
        }
        advance();
        break;
      case 'DOMESTIC': {
        const owned = Object.fromEntries(NATIONS.map((n) => [n, game.nations[n].assets.factory])) as Record<NationId, number>;
        const locked = Object.fromEntries(
          NATIONS.map((n) => {
            const inv = game.nations[n].inventory;
            const missing = (inv.iron < 1 ? 3 : 0) + (inv.fuel < 1 ? 3 : 0);
            const market = game.scenarioVersion !== S.version;
            return [n, owned[n] > 0 && missing > 0 && (!market || inv.capital < missing)];
          }),
        ) as Record<NationId, boolean>;
        for (const n of NATIONS) step(n, 'domestic');
        advance();
        for (const n of NATIONS) {
          const L = game.nations[n].ledger;
          res.rounds.push({
            round: game.round, nation: n, factoriesOwned: owned[n], factoriesRun: L.factoriesRun, inputLocked: locked[n],
            netIncome: 0, tradesSettled: 0,
            marketBought: L.market ? L.market.bought.grain + L.market.bought.iron + L.market.bought.fuel : 0,
            marketCost: L.market?.buyCost ?? 0,
            marketSold: L.market ? L.market.sold.iron + L.market.sold.fuel : 0,
            marketRevenue: L.market?.saleRevenue ?? 0,
            built: 0, deadEnd: false, idleGoods: 0,
          });
        }
        break;
      }
      case 'ORDERS':
        for (const n of NATIONS) step(n, 'orders');
        advance();
        break;
      default:
        advance();
    }
  }
  if (game.phase !== 'FINAL') throw new Error(`Campaign ${version}#${seed} did not finish`);

  for (const e of game.events) {
    if (e.type === 'TRADE_PROPOSED') res.tradesProposed++;
    if (e.type === 'TRADE_SETTLED') res.tradesSettled++;
    if (e.type === 'TRADE_EXPIRED') res.tradesExpired++;
    if (e.type === 'HARBOR_CAPTURED') res.captures++;
    if (e.type === 'ATTACK_REPELLED') res.repelled++;
    if (e.type === 'CONCESSION_WON' || e.type === 'ACCESS_GRANTED') res.harborRights++;
    if (e.type === 'MILITARY_ORDERS_SUBMITTED') {
      const a = (e.data.orders as { assignments: Record<string, unknown> }).assignments;
      if (Object.values(a).some((x) => typeof x === 'object')) res.attacks++;
    }
    if (e.type === 'INVESTMENTS_PAID') {
      const n = e.data.nation as NationId;
      const builds = e.data.builds as Record<string, number>;
      for (const [k, v] of Object.entries(builds)) {
        bump(res.builds, k, v);
        const row = res.rounds.find((x) => x.round === e.round && x.nation === n);
        if (row) row.built += v;
      }
    }
    if (e.type === 'TRADE_SETTLED') {
      for (const n of e.data.parties as NationId[]) {
        const row = res.rounds.find((x) => x.round === e.round && x.nation === n);
        if (row) row.tradesSettled++;
      }
    }
  }
  for (const rec of game.history) {
    for (const n of NATIONS) {
      const row = res.rounds.find((x) => x.round === rec.round && x.nation === n);
      if (!row) continue;
      const x = rec.nations[n];
      row.netIncome = x.netOperatingIncome;
      row.idleGoods = x.endStock.grain + x.endStock.iron + x.endStock.fuel;
      row.deadEnd = row.factoriesRun === 0 && row.tradesSettled === 0 && row.built === 0 && row.marketBought === 0 && row.marketSold === 0;
    }
  }
  for (const n of NATIONS) {
    const rows = res.rounds.filter((x) => x.nation === n).sort((a, b) => a.round - b.round);
    if (rows.some((x, i) => i > 0 && x.deadEnd && rows[i - 1]!.deadEnd)) res.softLocks.push(n);
    const inv = game.nations[n].inventory;
    res.finalGoods[n] = inv.grain + inv.iron + inv.fuel;
    res.scores[n] = game.result!.scores[n].total;
  }
  res.winners = game.result!.winners;
  return { result: res, game };
}


/** playCampaign, run under the scenario of the game's ruleset. */
export function playCampaign(...args: Parameters<typeof playCampaign_>): ReturnType<typeof playCampaign_> {
  return withScenario(args[0], () => playCampaign_(...args));
}
