/**
 * Rulesets. v0.1 is the frozen Playable Foundation and stays exactly as accepted (its fixtures and
 * golden fingerprints must never change). v0.2 is the next playtest ruleset, approved by the design
 * side on December 19, 2026 (docs/rules/meridian-strait-v0.2-delta.md). Every v0.2 difference lives
 * here; every other number is shared with v0.1.
 */
import { MERIDIAN_STRAIT_V0_1 as S, type NationId, type Resource } from './meridian-strait.v0_1.js';

export const RULES_V0_1_VERSION = S.version; // 'meridian-strait/0.1+defaults/0.1'
export const RULES_V0_2_VERSION = 'meridian-strait/0.2';

export interface MarketTerms {
  /** Capital paid per unit bought from the outside market. */
  buyPrice: Record<Resource, number>;
  /** Units of a good sold for 1 capital. Grain keeps the v0.1 pair sale (grainPairsToSell). */
  sellLot: Record<Resource, number>;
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
});

export const RULES_V0_2: Ruleset = deepFreeze({
  version: RULES_V0_2_VERSION,
  label: 'Meridian Strait v0.2 (playtest 2)',
  // Starting goods are unchanged. Every existing factory can operate in round 1: the market supplies any
  // missing input (Meridian's second factory: 1 iron + 1 fuel for 6 capital, from 14). No nation gains a factory.
  startingGoods: { IRON: { ...STD }, MERIDIAN: { ...STD }, CONTINENTAL: { ...STD }, AZHAR: { ...STD } },
  // Design note 1 (provisional prices): buy grain 2, iron 3, fuel 3 per unit; sell 2 grain or 3 iron/fuel for 1.
  market: { buyPrice: { grain: 2, iron: 3, fuel: 3 }, sellLot: { grain: 2, iron: 3, fuel: 3 } },
  autoShipping: true,
  playerPhases: 'three',
});

export const RULESETS: Record<string, Ruleset> = { [RULES_V0_1.version]: RULES_V0_1, [RULES_V0_2.version]: RULES_V0_2 };

export function rulesFor(version: string): Ruleset {
  const r = RULESETS[version];
  if (!r) throw new Error(`Unknown ruleset ${version}`);
  return r;
}

/** The ruleset a game was created under. */
export function rulesOf(game: { scenarioVersion: string }): Ruleset {
  return rulesFor(game.scenarioVersion);
}
