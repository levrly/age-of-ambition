/**
 * Rulesets. v0.1 is the frozen Playable Foundation and stays exactly as accepted (its fixtures and
 * golden fingerprints must never change). v0.2 is the next playtest ruleset, approved by the design
 * side on December 19, 2026 (docs/rules/meridian-strait-v0.2-delta.md). Every v0.2 difference lives
 * here; every other number is shared with v0.1.
 */
import { MERIDIAN_STRAIT_V0_1 as S, type NationId, type Resource, type Scenario } from './meridian-strait.v0_1.js';

export const RULES_V0_1_VERSION = S.version; // 'meridian-strait/0.1+defaults/0.1'
export const RULES_V0_2_VERSION = 'meridian-strait/0.2';
export const RULES_V0_3_VERSION = 'meridian-strait/0.3';
export const RULES_V0_4_VERSION = 'meridian-strait/0.4';
export const RULES_V0_5_VERSION = 'meridian-strait/0.5';
export const RULES_V0_6_VERSION = 'meridian-strait/0.6';

export interface MarketTerms {
  /** Capital paid per unit bought from the outside market. */
  buyPrice: Record<Resource, number>;
  /** Units of a good sold as one lot. Grain keeps the v0.1 pair sale (grainPairsToSell). */
  sellLot: Record<Resource, number>;
  /** Capital paid for one lot (1 in v0.2, 100 in v0.3). */
  lotPrice: number;
}

export interface Ruleset {
  version: string;
  label: string;
  /** Goods each nation starts with (capital comes from the nation table). */
  startingGoods: Record<NationId, Record<Resource, number>>;
  /** Outside market for every good, or null for v0.1 (grain sale only). */
  market: MarketTerms | null;
  /** Shipping picked automatically when a goods trade names no carrier: sender first, then receiver. */
  autoShipping: boolean;
  /** Player-facing phases: v0.1 shows the five engine phases; v0.2 shows Negotiate, Orders and Results. */
  playerPhases: 'five' | 'three';
  /** The scenario numbers this ruleset plays with. */
  scenario: Scenario;
  /**
   * Standard carrier fee per unit of shipping, or null where fees are optional (v0.1, v0.2). When set, every
   * trade that ships goods pays at least this much per unit, and names which of the two parties pays it.
   */
  carrierFee: number | null;
  /** Whether a trade may split the carrier fee between its two parties (v0.4). */
  feeSplit: boolean;
  /** Harbor occupiers may raid passing shipments; nations may send escorts (v0.5). */
  seaRaids: boolean;
  /** Every nation's farms, mines, wells and factories are public (v0.5). */
  publicBuilds: boolean;
  /** Nations may post offers to everyone on an open market; the first to take one trades (v0.6). */
  openMarket: boolean;
}

function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object') {
    Object.freeze(o);
    for (const v of Object.values(o as Record<string, unknown>)) deepFreeze(v);
  }
  return o;
}

const STD = S.startingGoods;

export const RULES_V0_1: Ruleset = deepFreeze({
  version: RULES_V0_1_VERSION,
  label: 'Meridian Strait v0.1 (original)',
  startingGoods: { IRON: { ...STD }, MERIDIAN: { ...STD }, CONTINENTAL: { ...STD }, AZHAR: { ...STD } },
  market: null,
  autoShipping: false,
  playerPhases: 'five',
  scenario: S,
  carrierFee: null,
  feeSplit: false,
  seaRaids: false,
  openMarket: false,
  publicBuilds: false,
});

export const RULES_V0_2: Ruleset = deepFreeze({
  version: RULES_V0_2_VERSION,
  label: 'Meridian Strait v0.2 (playtest 2)',
  // Starting goods are unchanged. Every existing factory can operate in round 1: the market supplies any
  // missing input (Meridian's second factory: 1 iron + 1 fuel for 6 capital, from 14). No nation gains a factory.
  startingGoods: { IRON: { ...STD }, MERIDIAN: { ...STD }, CONTINENTAL: { ...STD }, AZHAR: { ...STD } },
  // Design note 1 (provisional prices): buy grain 2, iron 3, fuel 3 per unit; sell 2 grain or 3 iron/fuel for 1.
  market: { buyPrice: { grain: 2, iron: 3, fuel: 3 }, sellLot: { grain: 2, iron: 3, fuel: 3 }, lotPrice: 1 },
  autoShipping: true,
  playerPhases: 'three',
  scenario: S,
  carrierFee: null,
  feeSplit: false,
  seaRaids: false,
  openMarket: false,
  publicBuilds: false,
});

/** v0.3 counts capital in hundreds: every capital amount is multiplied by this. Points do not change. */
export const V0_3_CAPITAL = 100;

/** The v0.1 scenario with every capital amount × 100 and the capital-to-points rates adjusted to match. */
function scaledScenario(c: number): Scenario {
  const s = structuredClone(S) as unknown as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  s.version = RULES_V0_3_VERSION;
  s.capitalUnit = c;
  for (const n of Object.values(s.nations)) (n as { capital: number }).capital *= c;
  s.factory.capital *= c;
  s.food.capitalPerGrain *= c;
  s.grainMarket.capitalPerSale *= c;
  for (const b of Object.values(s.investments)) (b as { capital: number }).capital *= c;
  for (const t of Object.values(s.tiers) as { price: number | null; minBid: number | null; commerce: number }[]) {
    if (t.price !== null) t.price *= c;
    if (t.minBid !== null) t.minBid *= c;
    t.commerce *= c;
  }
  s.military.homeUpkeep *= c;
  s.military.foreignUpkeep *= c;
  s.occupation.upkeep *= c;
  s.occupation.disrupted.commerce *= c;
  s.occupation.restored.commerce *= c;
  s.occupation.restoration.capital *= c;
  s.scoring.incomePointsPerCapital /= c;
  s.scoring.reservesCapitalPerPoint *= c;
  return deepFreeze(s) as unknown as Scenario;
}

export const RULES_V0_3: Ruleset = deepFreeze({
  version: RULES_V0_3_VERSION,
  label: 'Meridian Strait v0.3 (capital in hundreds, carrier fees)',
  startingGoods: { IRON: { ...STD }, MERIDIAN: { ...STD }, CONTINENTAL: { ...STD }, AZHAR: { ...STD } },
  // v0.2 market prices × 100.
  market: { buyPrice: { grain: 200, iron: 300, fuel: 300 }, sellLot: { grain: 2, iron: 3, fuel: 3 }, lotPrice: 100 },
  autoShipping: true,
  playerPhases: 'three',
  scenario: scaledScenario(V0_3_CAPITAL),
  // Provisional (approved December 20, 2026; rate from the map-first UI pack): 25 capital per unit of goods
  // shipped. The carrier may ask more; the trade names which party pays. Capital itself is not cargo.
  carrierFee: 25,
  feeSplit: false,
  seaRaids: false,
  openMarket: false,
  publicBuilds: false,
});

/** v0.3 plus one option: the two parties may split the carrier fee, half each. */
export const RULES_V0_4: Ruleset = deepFreeze({
  ...RULES_V0_3,
  version: RULES_V0_4_VERSION,
  label: 'Meridian Strait v0.4 (v0.3 plus a split carrier fee)',
  // Approved December 20, 2026 (map-first UI pack: You / Other / Split). An odd fee: the proposer pays the extra 1.
  feeSplit: true,
});

/** v0.4 plus raids at sea and public buildings. */
export const RULES_V0_5: Ruleset = deepFreeze({
  ...RULES_V0_4,
  version: RULES_V0_5_VERSION,
  label: 'Meridian Strait v0.5 (v0.4 plus raids at sea, public buildings)',
  // Approved December 20, 2026. Raids: declared in Orders by a harbor's occupier against one nation, they strike
  // that nation's goods exports on lanes past the harbor in the next round. Escorts: home groups, fuel like an attack.
  seaRaids: true,
  publicBuilds: true,
});

/** v0.5 plus an open market. */
export const RULES_V0_6: Ruleset = deepFreeze({
  ...RULES_V0_5,
  version: RULES_V0_6_VERSION,
  label: 'Meridian Strait v0.6 (v0.5 plus an open market)',
  // Approved December 20, 2026. An offer is posted to everyone during Negotiate; the first nation to take it makes
  // a locked trade with the poster at the standard carrier fee, split half each. Untaken offers lapse.
  openMarket: true,
});

export const RULESETS: Record<string, Ruleset> = { [RULES_V0_1.version]: RULES_V0_1, [RULES_V0_2.version]: RULES_V0_2, [RULES_V0_3.version]: RULES_V0_3, [RULES_V0_4.version]: RULES_V0_4, [RULES_V0_5.version]: RULES_V0_5, [RULES_V0_6.version]: RULES_V0_6 };

export function rulesFor(version: string): Ruleset {
  const r = RULESETS[version];
  if (!r) throw new Error(`Unknown ruleset ${version}`);
  return r;
}

/** The ruleset a game was created under. */
export function rulesOf(game: { scenarioVersion: string }): Ruleset {
  return rulesFor(game.scenarioVersion);
}
