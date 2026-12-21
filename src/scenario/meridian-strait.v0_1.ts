/**
 * Meridian Strait scenario configuration.
 *
 * Every number comes from the frozen Playable Foundation v0.1 (F) and the
 * Implementation Defaults v0.1 (D). Section references are noted inline.
 * Do NOT edit values here to rebalance: a rules change needs a new scenario
 * version and a decision-log entry. `tests/engine/scenario.test.ts` pins every
 * value to the rulebook tables.
 *
 * National objectives are private and live in meridian-strait.v0_1.objectives.ts, so that
 * this public configuration can be shipped to the browser client.
 */

export const NATION_IDS = ['IRON', 'MERIDIAN', 'CONTINENTAL', 'AZHAR'] as const;
export const HARBOR_IDS = ['MARAVIA', 'ESTORIA'] as const;
export const RESOURCES = ['grain', 'iron', 'fuel'] as const;
export const TIERS = ['ORDINARY', 'SECURED', 'PREFERENTIAL', 'PRIMARY'] as const;
export const BUILD_KINDS = ['farm', 'mine', 'well', 'factory', 'merchant', 'group'] as const;

export type NationId = (typeof NATION_IDS)[number];
export type HarborId = (typeof HARBOR_IDS)[number];
export type Resource = (typeof RESOURCES)[number];
export type Tier = (typeof TIERS)[number];
export type BuildKind = (typeof BUILD_KINDS)[number];

export interface NationSetup {
  name: string;
  capital: number;
  farms: number;
  mines: number;
  wells: number;
  factories: number;
  shipping: number;
  canBuildMine: boolean;
  canBuildWell: boolean;
}

export interface TierTerms {
  /** Fixed price for access tiers; null for bid tiers. */
  price: number | null;
  /** Minimum bid for exclusive tiers; null for access tiers. */
  minBid: number | null;
  /** Number of rounds the term lasts, starting next round. */
  term: number;
  capacity: number;
  commerce: number;
  score: number;
  exclusive: boolean;
  /** Rank used for "highest tier only" (F§7, B3). */
  rank: number;
}

function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object') {
    Object.freeze(o);
    for (const v of Object.values(o as Record<string, unknown>)) deepFreeze(v);
  }
  return o;
}

export const MERIDIAN_STRAIT_V0_1 = deepFreeze({
  version: 'meridian-strait/0.1+defaults/0.1',
  rounds: 5,
  /** Capital in this table is counted in whole units of this size (v0.3 counts in hundreds). */
  capitalUnit: 1,

  // F§2 nation table
  nations: {
    IRON: {
      name: 'Iron Republic', capital: 10, farms: 0, mines: 2, wells: 0, factories: 1, shipping: 3,
      canBuildMine: true, canBuildWell: false,
    },
    MERIDIAN: {
      name: 'Meridian Commonwealth', capital: 14, farms: 1, mines: 0, wells: 0, factories: 2, shipping: 6,
      canBuildMine: false, canBuildWell: false,
    },
    CONTINENTAL: {
      name: 'Continental Union', capital: 10, farms: 2, mines: 1, wells: 0, factories: 0, shipping: 3,
      canBuildMine: true, canBuildWell: false,
    },
    AZHAR: {
      name: 'Azhar Federation', capital: 10, farms: 1, mines: 0, wells: 2, factories: 0, shipping: 3,
      canBuildMine: false, canBuildWell: true,
    },
  } satisfies Record<NationId, NationSetup>,

  // F§2: each player starts with 1 grain, 1 iron, 1 fuel and one task group at home
  startingGoods: { grain: 1, iron: 1, fuel: 1 },
  startingGroupsAtHome: 1,

  // F§2: harbors begin independent, undamaged, neutral defence 1
  harbors: {
    MARAVIA: { name: 'Maravia' },
    ESTORIA: { name: 'Estoria' },
  } satisfies Record<HarborId, { name: string }>,
  neutralDefense: 1,

  // F§3 economy
  output: { farm: 2, mine: 2, well: 2 },
  factory: { iron: 1, fuel: 1, capital: 5 },
  food: { demand: 2, capitalPerGrain: 1 },
  grainMarket: { grainPerSale: 2, capitalPerSale: 1 },

  // F§6 investment menu
  investments: {
    farm: { capital: 4, iron: 1 },
    mine: { capital: 4, iron: 1 },
    well: { capital: 5, iron: 1 },
    factory: { capital: 5, iron: 2 },
    merchant: { capital: 3, iron: 1 },
    group: { capital: 5, iron: 2 },
  } satisfies Record<BuildKind, { capital: number; iron: number }>,
  merchantCapacity: 2,

  // F§7 harbor agreements
  tiers: {
    ORDINARY: { price: 1, minBid: null, term: 1, capacity: 1, commerce: 0, score: 5, exclusive: false, rank: 1 },
    SECURED: { price: 3, minBid: null, term: 2, capacity: 2, commerce: 0, score: 10, exclusive: false, rank: 2 },
    PREFERENTIAL: { price: null, minBid: 3, term: 2, capacity: 3, commerce: 1, score: 15, exclusive: true, rank: 3 },
    PRIMARY: { price: null, minBid: 6, term: 2, capacity: 4, commerce: 2, score: 20, exclusive: true, rank: 4 },
  } satisfies Record<Tier, TierTerms>,

  // F§8 military
  military: { homeUpkeep: 1, foreignUpkeep: 2, fuelPerAttackingGroup: 1, strengthPerGroup: 1 },

  // F§8 occupation and restoration
  occupation: {
    upkeep: 2,
    disrupted: { capacity: 2, commerce: 0, score: 15 },
    restored: { capacity: 4, commerce: 2, score: 20 },
    restoration: { capital: 2, iron: 1 },
  },

  // F§9 scoring
  scoring: {
    sustainedRounds: [4, 5],
    standingsRounds: [2, 3],
    utilizedPointsPerFactory: 4,
    utilizedPointsPerUnit: 2,
    utilizedCap: 20,
    incomePointsPerCapital: 2,
    incomeCap: 20,
    reservesCapitalPerPoint: 2,
    reservesCap: 10,
    harborCap: 20,
    pointsPerGroup: 5,
    militaryCap: 10,
  },
});

export type Scenario = Omit<typeof MERIDIAN_STRAIT_V0_1, 'version'> & { version: string };
