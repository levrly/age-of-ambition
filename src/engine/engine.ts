/**
 * Deterministic headless engine for Meridian Strait.
 * `apply` never mutates its input: it works on a structured clone and returns a new Game.
 */
import { S, withScenario } from '../scenario/active.js';
import { OBJECTIVES_V0_1 } from '../scenario/meridian-strait.v0_1.objectives.js';
import { RULES_V0_1_VERSION, rulesFor } from '../scenario/rulesets.js';
import { runBriefing } from './briefing.js';
import { acceptTrade, closeDiplomacy, declineTrade, postOffer, proposeTrade, setEscorts, takeOffer, withdrawOffer, submitHarborRequest, voteCancelTrade, withdrawHarborRequest, withdrawProposal } from './diplomacy.js';
import { closeDomestic, submitDomesticOrders } from './domestic.js';
import { assertInvariants } from './invariants.js';
import { closeOrders, submitInvestmentOrders, submitMilitaryOrders } from './orders.js';
import { runResolution } from './resolution.js';
import { computeFinalResult } from './scoring.js';
import type { ApplyResult, Command, Game, Harbor, HarborId, Nation, NationId, Phase } from './types.js';
import { Ctx, emptyLedger, FACILITATOR, fail, HARBOR_IDS, isNation, NATION_IDS, PUBLIC, RuleError } from './util.js';

export const PHASE_ORDER: Phase[] = ['BRIEFING', 'DIPLOMACY', 'DOMESTIC', 'ORDERS', 'RESOLUTION'];

const PLAYER_COMMANDS: Record<string, Phase> = {
  PROPOSE_TRADE: 'DIPLOMACY',
  ACCEPT_TRADE: 'DIPLOMACY',
  DECLINE_TRADE: 'DIPLOMACY',
  WITHDRAW_TRADE_PROPOSAL: 'DIPLOMACY',
  VOTE_CANCEL_TRADE: 'DIPLOMACY',
  SUBMIT_HARBOR_REQUEST: 'DIPLOMACY',
  SET_ESCORTS: 'DIPLOMACY',
  POST_OFFER: 'DIPLOMACY',
  TAKE_OFFER: 'DIPLOMACY',
  WITHDRAW_OFFER: 'DIPLOMACY',
  WITHDRAW_HARBOR_REQUEST: 'DIPLOMACY',
  SUBMIT_DOMESTIC_ORDERS: 'DOMESTIC',
  SUBMIT_MILITARY_ORDERS: 'ORDERS',
  SUBMIT_INVESTMENT_ORDERS: 'ORDERS',
};

/**
 * A new game at round 1, with the round-1 briefing (activation, capacity, production) already run.
 * `version` picks the ruleset (src/scenario/rulesets.ts); v0.1 is the default and is unchanged.
 */
function createGame_(version: string = RULES_V0_1_VERSION): Game {
  const rules = rulesFor(version);
  const nations = {} as Record<NationId, Nation>;
  for (const n of NATION_IDS) {
    const t = S.nations[n];
    const inventory = { capital: t.capital, ...rules.startingGoods[n] };
    const groups = Array.from({ length: S.startingGroupsAtHome }, (_, i) => ({
      id: `${n}-G${i + 1}`,
      location: 'HOME' as const,
      upkeepPaidRound: null,
      createdRound: 0,
    }));
    nations[n] = {
      id: n,
      name: t.name,
      inventory,
      assets: { farm: t.farms, mine: t.mines, well: t.wells, factory: t.factories, merchant: 0 },
      pendingAssets: [],
      groups,
      nextGroupNumber: groups.length + 1,
      shipping: { base: t.shipping, capacity: t.shipping, used: 0 },
      canBuild: { mine: t.canBuildMine, well: t.canBuildWell },
      objective: OBJECTIVES_V0_1[n],
      ledger: emptyLedger(inventory),
    };
  }
  const harbors = {} as Record<HarborId, Harbor>;
  for (const h of HARBOR_IDS) {
    harbors[h] = {
      id: h,
      name: S.harbors[h].name,
      control: { kind: 'NEUTRAL' },
      condition: 'FUNCTIONAL',
      atRoundStart: { occupier: null, condition: 'FUNCTIONAL' },
      occupationPaidRound: null,
      occupationUnpaidRound: null,
      maintainedRound: null,
      restorationOrderedRound: null,
      displaced: null,
      rights: [],
    };
  }
  const game: Game = {
    scenarioVersion: rules.version,
    round: 1,
    phase: 'BRIEFING',
    nextSeq: 1,
    seenCommandIds: [],
    counters: { trade: 0, request: 0, right: 0 },
    nations,
    harbors,
    trades: [],
    harborRequests: [],
    domesticOrders: {},
    militaryOrders: {},
    investmentOrders: {},
    contested: [],
    history: [],
    events: [],
    result: null,
  };
  const ctx = new Ctx(game);
  ctx.emit('GAME_CREATED', PUBLIC, { scenarioVersion: rules.version, rounds: S.rounds });
  runBriefing(ctx);
  assertInvariants(game);
  return game;
}

/** Close the current phase and enter the next one. BRIEFING, RESOLUTION and FINAL do their work on entry. */
function advance(ctx: Ctx): void {
  const g = ctx.game;
  switch (g.phase) {
    case 'BRIEFING':
      enter(ctx, 'DIPLOMACY');
      return;
    case 'DIPLOMACY':
      closeDiplomacy(ctx);
      enter(ctx, 'DOMESTIC');
      return;
    case 'DOMESTIC':
      closeDomestic(ctx);
      enter(ctx, 'ORDERS');
      return;
    case 'ORDERS':
      closeOrders(ctx);
      enter(ctx, 'RESOLUTION');
      runResolution(ctx);
      return;
    case 'RESOLUTION':
      if (g.round >= S.rounds) {
        enter(ctx, 'FINAL');
        if (g.result) throw new Error('final scoring already ran'); // G13: exactly once
        g.result = computeFinalResult(g);
        ctx.emit('FINAL_SCORES', PUBLIC, { result: structuredClone(g.result) }, [], 'The campaign ends. National Power is revealed.');
      } else {
        g.round += 1;
        enter(ctx, 'BRIEFING');
        runBriefing(ctx);
      }
      return;
    case 'FINAL':
      fail('GAME_OVER', 'The campaign has ended; there is no sixth round');
  }
}

function enter(ctx: Ctx, phase: Phase): void {
  ctx.game.phase = phase;
  ctx.emit('PHASE_STARTED', PUBLIC, { round: ctx.game.round, phase });
}

function dispatch(ctx: Ctx, cmd: Command): void {
  const g = ctx.game;
  if (cmd.type === 'ADVANCE_PHASE') {
    if (cmd.actor !== 'FACILITATOR') fail('NOT_FACILITATOR', 'Only the facilitator advances phases');
    advance(ctx);
    return;
  }
  if (!isNation(cmd.actor)) fail('NOT_A_NATION', 'Only nations submit game actions');
  const needed = PLAYER_COMMANDS[cmd.type];
  if (!needed) fail('UNKNOWN_COMMAND', `Unknown command ${String((cmd as { type: unknown }).type)}`);
  if (g.phase !== needed) fail('WRONG_PHASE', `${cmd.type} is only allowed in ${needed}`);
  const a = cmd.actor;
  switch (cmd.type) {
    case 'PROPOSE_TRADE':
      return proposeTrade(ctx, a, cmd.payload);
    case 'ACCEPT_TRADE':
      return acceptTrade(ctx, a, cmd.payload.tradeId);
    case 'DECLINE_TRADE':
      return declineTrade(ctx, a, cmd.payload.tradeId);
    case 'WITHDRAW_TRADE_PROPOSAL':
      return withdrawProposal(ctx, a, cmd.payload.tradeId);
    case 'VOTE_CANCEL_TRADE':
      return voteCancelTrade(ctx, a, cmd.payload.tradeId);
    case 'SUBMIT_HARBOR_REQUEST':
      return submitHarborRequest(ctx, a, cmd.payload);
    case 'SET_ESCORTS':
      return setEscorts(ctx, a, cmd.payload.groups);
    case 'POST_OFFER':
      return postOffer(ctx, a, cmd.payload);
    case 'TAKE_OFFER':
      return takeOffer(ctx, a, cmd.payload.offerId);
    case 'WITHDRAW_OFFER':
      return withdrawOffer(ctx, a, cmd.payload.offerId);
    case 'WITHDRAW_HARBOR_REQUEST':
      return withdrawHarborRequest(ctx, a, cmd.payload.harbor);
    case 'SUBMIT_DOMESTIC_ORDERS':
      return submitDomesticOrders(ctx, a, cmd.payload);
    case 'SUBMIT_MILITARY_ORDERS':
      return submitMilitaryOrders(ctx, a, cmd.payload);
    case 'SUBMIT_INVESTMENT_ORDERS':
      return submitInvestmentOrders(ctx, a, cmd.payload);
  }
}

/**
 * Apply one command. On success, returns the new state and the events it produced.
 * On a rule violation, the returned game is the input plus a single facilitator-visible
 * COMMAND_REJECTED journal entry; no other state changes.
 */
function apply_(game: Game, cmd: Command): ApplyResult {
  const reject = (code: string, message: string): ApplyResult => {
    const g = structuredClone(game);
    new Ctx(g).emit('COMMAND_REJECTED', FACILITATOR, { commandId: cmd.id, actor: cmd.actor, type: cmd.type, code, message });
    return { ok: false, game: g, code, message };
  };
  if (typeof cmd.id !== 'string' || !cmd.id) return reject('BAD_COMMAND_ID', 'Command id required');
  if (game.seenCommandIds.includes(cmd.id)) return reject('DUPLICATE_COMMAND', `Command ${cmd.id} was already applied`);
  if (game.phase === 'FINAL') return reject('GAME_OVER', 'The campaign has ended');
  if (cmd.expectedRound !== game.round || cmd.expectedPhase !== game.phase) {
    return reject('STALE_COMMAND', `Expected round ${cmd.expectedRound} ${cmd.expectedPhase}, game is at round ${game.round} ${game.phase}`);
  }

  const next = structuredClone(game);
  const ctx = new Ctx(next);
  try {
    dispatch(ctx, cmd);
  } catch (e) {
    if (e instanceof RuleError) return reject(e.code, e.message);
    throw e;
  }
  next.seenCommandIds.push(cmd.id);
  assertInvariants(next); // S4: after every mutation
  return { ok: true, game: next, events: ctx.events };
}


/** createGame, run under the scenario of the game's ruleset. */
export function createGame(...args: Parameters<typeof createGame_>): ReturnType<typeof createGame_> {
  return withScenario((args[0] ?? RULES_V0_1_VERSION), () => createGame_(...args));
}

/** apply, run under the scenario of the game's ruleset. */
export function apply(...args: Parameters<typeof apply_>): ReturnType<typeof apply_> {
  return withScenario(args[0].scenarioVersion, () => apply_(...args));
}
