/**
 * Client projections (N2, N3, clarification 3, D "client projection test").
 * A seat receives only public facts plus its own private state. Other nations' inventories,
 * orders, requests, objectives and exact scores are never serialized before the final reveal.
 * The facilitator receives the full state (facilitator-authorized information).
 */
import { S, withScenario } from '../scenario/active.js';
import { closeDomestic, submitDomesticOrders } from './domestic.js';
import { nationOutlook, type Outlook } from './outlook.js';
import { buildStory, type GameStory } from './story.js';
import { rulesOf } from '../scenario/rulesets.js';
import { available, availableCapacity, reserved } from './reservations.js';
import type {
  AssetCounts, DomesticOrders, MarketOffer, FinalResult, Game, GameEvent, HarborId, HarborRight, InvestmentOrders, MilitaryOrders, Nation, NationId,
  RoundLedger, RoundRecord, Stock, Trade, HarborRequest,
} from './types.js';
import { Ctx, HARBOR_IDS, NATION_IDS, RuleError } from './util.js';

export type Viewer = NationId | 'FACILITATOR';

export interface PublicNationView {
  id: NationId;
  name: string;
  groups: { HOME: number; MARAVIA: number; ESTORIA: number };
  /** v0.5: farms, mines, wells and factories are public. Absent under earlier rulesets. */
  assets?: AssetCounts;
}

export interface PublicHarborView {
  id: HarborId;
  name: string;
  control: 'NEUTRAL' | NationId;
  capturedRound: number | null;
  condition: 'FUNCTIONAL' | 'DISRUPTED';
  rights: Pick<HarborRight, 'holder' | 'tier' | 'startRound' | 'endRound' | 'status'>[];
}

export interface OwnRoundView {
  round: number;
  endStock: Stock;
  ledger: RoundLedger;
  netOperatingIncome: number;
}

export interface OwnNationView {
  id: NationId;
  name: string;
  objective: string;
  inventory: Stock;
  reserved: Stock;
  available: Stock;
  shipping: { capacity: number; used: number; available: number };
  assets: Nation['assets'];
  pendingAssets: Nation['pendingAssets'];
  groups: Nation['groups'];
  canBuild: Nation['canBuild'];
  ledger: RoundLedger;
  trades: Trade[];
  /** v0.6: this round's open-market offers (public). Empty under earlier rulesets. */
  offers: MarketOffer[];
  harborRequests: HarborRequest[];
  orders: { domestic: DomesticOrders | null; military: MilitaryOrders | null; investment: InvestmentOrders | null };
  history: OwnRoundView[];
  /**
   * v0.2 only (design note 6): own provisional power, projected income, shortages and opportunities,
   * from own data and public facts. Null under v0.1, whose N1 rule shows no exact score before the end.
   */
  outlook: Outlook | null;
  /** v0.5: task groups escorting your exports in this round's deliveries. */
  escorts: number;
}

export interface Projection {
  viewer: Viewer;
  scenarioVersion: string;
  version: number;
  round: number;
  phase: Game['phase'];
  nations: Record<NationId, PublicNationView>;
  harbors: Record<HarborId, PublicHarborView>;
  standings: { round: number; labels: Record<NationId, 'HIGH' | 'MIDDLE' | 'LOW'> }[];
  events: GameEvent[];
  me: OwnNationView | null;
  /** Revealed only in FINAL: scores, objectives and every round record. */
  final: { result: FinalResult; history: RoundRecord[]; story: GameStory } | null;
  /** Facilitator only. */
  facilitator: { game: Game; submissions: Record<'domestic' | 'military' | 'investment', NationId[]> } | null;
}

function publicNations(g: Game): Record<NationId, PublicNationView> {
  const out = {} as Record<NationId, PublicNationView>;
  for (const n of NATION_IDS) {
    const groups = { HOME: 0, MARAVIA: 0, ESTORIA: 0 };
    for (const grp of g.nations[n].groups) groups[grp.location]++;
    out[n] = { id: n, name: g.nations[n].name, groups, ...(rulesOf(g).publicBuilds ? { assets: { ...g.nations[n].assets } } : {}) };
  }
  return out;
}

function publicHarbors(g: Game): Record<HarborId, PublicHarborView> {
  const out = {} as Record<HarborId, PublicHarborView>;
  for (const h of HARBOR_IDS) {
    const hb = g.harbors[h];
    out[h] = {
      id: h,
      name: hb.name,
      control: hb.control.kind === 'NEUTRAL' ? 'NEUTRAL' : hb.control.by,
      capturedRound: hb.control.kind === 'OCCUPIED' ? hb.control.capturedRound : null,
      condition: hb.condition,
      rights: hb.rights.map((r) => ({ holder: r.holder, tier: r.tier, startRound: r.startRound, endRound: r.endRound, status: r.status })),
    };
  }
  return out;
}

export function visibleTo(e: GameEvent, viewer: Viewer): boolean {
  if (viewer === 'FACILITATOR') return true;
  if (e.visibility.scope === 'PUBLIC') return true;
  if (e.visibility.scope === 'PRIVATE') return e.visibility.to.includes(viewer);
  return false;
}

function projectFor_(game: Game, viewer: Viewer): Projection {
  const g = structuredClone(game);
  const standings = g.history.filter((h) => h.standings).map((h) => ({ round: h.round, labels: h.standings! }));
  const base: Projection = {
    viewer,
    scenarioVersion: g.scenarioVersion,
    version: g.nextSeq,
    round: g.round,
    phase: g.phase,
    nations: publicNations(g),
    harbors: publicHarbors(g),
    standings,
    events: g.events.filter((e) => visibleTo(e, viewer)),
    me: null,
    final: g.phase === 'FINAL' && g.result ? { result: g.result, history: g.history, story: buildStory(g) } : null,
    facilitator: null,
  };
  if (viewer === 'FACILITATOR') {
    base.facilitator = {
      game: g,
      submissions: {
        domestic: NATION_IDS.filter((n) => g.domesticOrders[n]),
        military: NATION_IDS.filter((n) => g.militaryOrders[n]),
        investment: NATION_IDS.filter((n) => g.investmentOrders[n]),
      },
    };
    return base;
  }
  const n = g.nations[viewer];
  base.me = {
    id: viewer,
    name: n.name,
    objective: n.objective,
    inventory: n.inventory,
    reserved: reserved(g, viewer),
    available: available(g, viewer),
    shipping: { capacity: n.shipping.capacity, used: n.shipping.used, available: availableCapacity(g, viewer) },
    assets: n.assets,
    pendingAssets: n.pendingAssets,
    groups: n.groups,
    canBuild: n.canBuild,
    ledger: n.ledger,
    trades: g.trades.filter((t) => t.requiredApprovers.includes(viewer)),
    offers: (g.offers ?? []).filter((o) => o.round === g.round),
    harborRequests: g.harborRequests.filter((q) => q.nation === viewer),
    orders: {
      domestic: g.domesticOrders[viewer] ?? null,
      military: g.militaryOrders[viewer] ?? null,
      investment: g.investmentOrders[viewer] ?? null,
    },
    history: g.history.map((h) => ({
      round: h.round,
      endStock: h.nations[viewer].endStock,
      ledger: h.nations[viewer].ledger,
      netOperatingIncome: h.nations[viewer].netOperatingIncome,
    })),
    outlook: rulesOf(g).playerPhases === 'three' ? nationOutlook(g, viewer) : null,
    escorts: g.sea?.round === g.round ? (g.sea.escorts[viewer] ?? 0) : 0,
  };
  return base;
}

export interface DomesticPreview {
  ok: boolean;
  code?: string;
  message?: string;
  before?: Stock;
  after?: Stock;
  ledger?: RoundLedger;
  unpaidGroups?: string[];
  unpaidOccupation?: HarborId[];
}

/**
 * Exact phase-3 outcome for one nation under draft orders, computed by running the real
 * closing step on a copy. Only that nation's results are returned.
 */
function previewDomestic_(game: Game, nation: NationId, orders: DomesticOrders): DomesticPreview {
  if (game.phase !== 'DOMESTIC') return { ok: false, code: 'WRONG_PHASE', message: 'Preview is only available in DOMESTIC' };
  const g = structuredClone(game);
  const ctx = new Ctx(g);
  try {
    submitDomesticOrders(ctx, nation, orders);
    const before = { ...g.nations[nation].inventory };
    closeDomestic(ctx);
    const after = g.nations[nation].inventory;
    const unpaidGroups = g.nations[nation].groups.filter((x) => x.upkeepPaidRound !== g.round).map((x) => x.id);
    const unpaidOccupation = HARBOR_IDS.filter((h) => g.harbors[h].atRoundStart.occupier === nation && g.harbors[h].occupationUnpaidRound === g.round);
    return { ok: true, before, after, ledger: g.nations[nation].ledger, unpaidGroups, unpaidOccupation };
  } catch (e) {
    if (e instanceof RuleError) return { ok: false, code: e.code, message: e.message };
    throw e;
  }
}

export const SCENARIO = S;


/** projectFor, run under the scenario of the game's ruleset. */
export function projectFor(...args: Parameters<typeof projectFor_>): ReturnType<typeof projectFor_> {
  return withScenario(args[0].scenarioVersion, () => projectFor_(...args));
}

/** previewDomestic, run under the scenario of the game's ruleset. */
export function previewDomestic(...args: Parameters<typeof previewDomestic_>): ReturnType<typeof previewDomestic_> {
  return withScenario(args[0].scenarioVersion, () => previewDomestic_(...args));
}
