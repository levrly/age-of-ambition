import type { BuildKind, HarborId, NationId, Resource, Tier } from '../scenario/meridian-strait.v0_1.js';

export type { BuildKind, HarborId, NationId, Resource, Tier };

export type Phase = 'BRIEFING' | 'DIPLOMACY' | 'DOMESTIC' | 'ORDERS' | 'RESOLUTION' | 'FINAL';

/** Integer quantities only. */
export interface Stock {
  capital: number;
  grain: number;
  iron: number;
  fuel: number;
}
export type StockKey = keyof Stock;
export type Goods = Record<Resource, number>;

export interface AssetCounts {
  farm: number;
  mine: number;
  well: number;
  factory: number;
  merchant: number;
}

export interface PendingAsset {
  kind: BuildKind;
  orderedRound: number;
  activatesRound: number;
}

export interface TaskGroup {
  id: string;
  location: 'HOME' | HarborId;
  /** A group is active in round r iff upkeepPaidRound === r (F§8). */
  upkeepPaidRound: number | null;
  createdRound: number;
}

export interface RoundLedger {
  start: Stock;
  production: Goods;
  tradeNetCapital: number;
  exports: Goods;
  imports: Goods;
  domesticUse: Goods;
  externalGrainSold: number;
  grainConsumed: number;
  foodRevenue: number;
  factoriesRun: number;
  factoryRevenue: number;
  grainSaleRevenue: number;
  harborCommercialIncome: number;
  upkeepPaid: number;
  occupationPaid: number;
  excluded: { investments: number; concessionPayments: number; restoration: number; refunds: number };
  /** v0.2 outside market (absent in v0.1 games, so their state and fingerprints are unchanged). */
  market?: MarketLedger;
}

export interface MarketLedger {
  bought: Goods;
  buyCost: number;
  sold: Goods;
  saleRevenue: number;
}

export interface Nation {
  id: NationId;
  name: string;
  inventory: Stock;
  assets: AssetCounts;
  pendingAssets: PendingAsset[];
  groups: TaskGroup[];
  nextGroupNumber: number;
  shipping: { base: number; capacity: number; used: number };
  canBuild: { mine: boolean; well: boolean };
  objective: string;
  ledger: RoundLedger;
}

export type RightStatus = 'SCHEDULED' | 'ACTIVE' | 'EXPIRED' | 'CANCELED_BY_OCCUPATION' | 'REFUNDED' | 'NEVER_ACTIVE';

export interface HarborRight {
  id: string;
  harbor: HarborId;
  holder: NationId;
  tier: Tier;
  startRound: number;
  endRound: number;
  pricePaid: number;
  purchasedRound: number;
  status: RightStatus;
}

export type HarborControl = { kind: 'NEUTRAL' } | { kind: 'OCCUPIED'; by: NationId; capturedRound: number };

export interface Harbor {
  id: HarborId;
  name: string;
  control: HarborControl;
  condition: 'FUNCTIONAL' | 'DISRUPTED';
  /** Snapshot taken at briefing; used for scoring, recovery and upkeep (F§8, B9–B11). */
  atRoundStart: { occupier: NationId | null; condition: 'FUNCTIONAL' | 'DISRUPTED' };
  /** Round in which the occupier paid the occupation fee. */
  occupationPaidRound: number | null;
  /** Round in which the occupation fee came due and was NOT paid (harbor nonfunctional that round, D5). */
  occupationUnpaidRound: number | null;
  /** Round in which the occupier paid fee AND upkeep for at least one stationed group (B11). */
  maintainedRound: number | null;
  restorationOrderedRound: number | null;
  /** Nation displaced from control in the given round (B11). */
  displaced: { nation: NationId; round: number } | null;
  rights: HarborRight[];
}

export type TradeStatus = 'PROPOSED' | 'LOCKED' | 'SETTLED' | 'CANCELED' | 'WITHDRAWN' | 'DECLINED' | 'EXPIRED';

export interface Trade {
  id: string;
  round: number;
  proposer: NationId;
  parties: [NationId, NationId];
  /** What each party sends. Keys are exactly the two parties. */
  outbound: Partial<Record<NationId, Stock>>;
  carrier: NationId | null;
  fee: number;
  /** Who pays the carrier fee: one party, or SPLIT for half each (v0.4). */
  feePayer: FeePayer | null;
  units: number;
  approvals: NationId[];
  requiredApprovers: NationId[];
  cancelVotes: NationId[];
  status: TradeStatus;
  lockedSeq: number | null;
  /** v0.2: no carrier named, so shipping is picked when the trade locks (sender first, then receiver). */
  autoShip?: boolean;
  /** v0.2: who carries how many units, fixed when an auto-shipped trade locks. */
  carriage?: { nation: NationId; units: number }[];
}

export interface HarborRequest {
  id: string;
  round: number;
  nation: NationId;
  harbor: HarborId;
  tier: Tier;
  amount: number;
  lockedSeq: number;
  status: 'STANDING' | 'WITHDRAWN' | 'REPLACED' | 'GRANTED' | 'WON' | 'LOST';
}

export type PaymentToken =
  | { kind: 'HARBOR_GROUPS'; harbor: HarborId }
  | { kind: 'OCCUPATION'; harbor: HarborId }
  | { kind: 'HOME_GROUPS' };

export interface DomesticOrders {
  factoriesToRun: number;
  grainPairsToSell: number;
  paymentPriority?: PaymentToken[];
  /** v0.2: units bought from the outside market, delivered before food and factories. */
  marketBuy?: Partial<Goods>;
  /** v0.2: lots of iron or fuel sold to the outside market after factories (a lot is 3 units for 1 capital). */
  marketSellLots?: { iron?: number; fuel?: number };
}

export type GroupAssignment = 'HOLD' | 'WITHDRAW' | { attack: HarborId };

export interface MilitaryOrders {
  assignments: Record<string, GroupAssignment>;
  /** v0.5: raid ships of `target` passing `harbor` in the next round's deliveries. */
  raid?: { harbor: HarborId; target: NationId } | null;
}

/** v0.5: raids and escorts in force for the deliveries at the end of Negotiate in `round`. */
/** v0.6: an offer posted to every nation. Taking it makes a locked trade with the poster. */
export interface MarketOffer {
  id: string;
  round: number;
  by: NationId;
  give: Stock;
  want: Stock;
  status: 'OPEN' | 'TAKEN' | 'WITHDRAWN' | 'LAPSED';
  takenBy: NationId | null;
  tradeId: string | null;
}

export interface SeaOrders {
  round: number;
  raids: { nation: NationId; harbor: HarborId; target: NationId }[];
  escorts: Partial<Record<NationId, number>>;
}

export interface InvestmentOrders {
  builds: Partial<Record<BuildKind, number>>;
  restorations: HarborId[];
}

export type Visibility = { scope: 'PUBLIC' } | { scope: 'PRIVATE'; to: NationId[] } | { scope: 'FACILITATOR' };

export interface GameEvent {
  seq: number;
  round: number;
  phase: Phase;
  type: string;
  visibility: Visibility;
  deltas: { nation: NationId; stock: Partial<Stock> }[];
  data: Record<string, unknown>;
  headline?: string;
}

export interface NationRoundRecord {
  ledger: RoundLedger;
  endStock: Stock;
  utilization: number;
  netOperatingIncome: number;
  harborPoints: Record<HarborId, number>;
  groupsPaid: number;
  groupsTotal: number;
}

export interface RoundRecord {
  round: number;
  nations: Record<NationId, NationRoundRecord>;
  harbors: Record<HarborId, { control: string; condition: string; contested: boolean }>;
  standings?: Record<NationId, 'HIGH' | 'MIDDLE' | 'LOW'>;
}

export interface NationScore {
  nation: NationId;
  utilizedInfrastructure: number;
  netIncomeAverage: number;
  netIncomePoints: number;
  reserves: number;
  economic: number;
  harbors: Record<HarborId, number>;
  strategic: number;
  military: number;
  total: number;
  rank: number;
}

export interface FinalResult {
  scores: Record<NationId, NationScore>;
  ranking: NationId[];
  winners: NationId[];
  objectives: Record<NationId, string>;
}

export interface Game {
  scenarioVersion: string;
  round: number;
  phase: Phase;
  nextSeq: number;
  seenCommandIds: string[];
  counters: { trade: number; request: number; right: number };
  nations: Record<NationId, Nation>;
  harbors: Record<HarborId, Harbor>;
  trades: Trade[];
  harborRequests: HarborRequest[];
  domesticOrders: Partial<Record<NationId, DomesticOrders>>;
  militaryOrders: Partial<Record<NationId, MilitaryOrders>>;
  investmentOrders: Partial<Record<NationId, InvestmentOrders>>;
  /** v0.5 only: raids and escorts for the next deliveries. Absent in earlier rulesets. */
  sea?: SeaOrders;
  /** v0.6 only: open-market offers. Absent in earlier rulesets. */
  offers?: MarketOffer[];
  /** Harbors targeted by any attack order in the current round's resolution (B9). */
  contested: HarborId[];
  history: RoundRecord[];
  events: GameEvent[];
  result: FinalResult | null;
}

// ---------- Commands ----------

export interface ProposeTradePayload {
  counterparty: NationId;
  give: Partial<Stock>;
  receive: Partial<Stock>;
  carrier?: NationId | null;
  fee?: number;
  feePayer?: FeePayer | null;
}

export type FeePayer = NationId | 'SPLIT';

export type CommandBody =
  | { type: 'PROPOSE_TRADE'; payload: ProposeTradePayload }
  | { type: 'ACCEPT_TRADE'; payload: { tradeId: string } }
  | { type: 'DECLINE_TRADE'; payload: { tradeId: string } }
  | { type: 'WITHDRAW_TRADE_PROPOSAL'; payload: { tradeId: string } }
  | { type: 'VOTE_CANCEL_TRADE'; payload: { tradeId: string } }
  | { type: 'SUBMIT_HARBOR_REQUEST'; payload: { harbor: HarborId; tier: Tier; amount: number } }
  | { type: 'SET_ESCORTS'; payload: { groups: number } }
  | { type: 'POST_OFFER'; payload: { give: Partial<Stock>; want: Partial<Stock> } }
  | { type: 'TAKE_OFFER'; payload: { offerId: string } }
  | { type: 'WITHDRAW_OFFER'; payload: { offerId: string } }
  | { type: 'WITHDRAW_HARBOR_REQUEST'; payload: { harbor: HarborId } }
  | { type: 'SUBMIT_DOMESTIC_ORDERS'; payload: DomesticOrders }
  | { type: 'SUBMIT_MILITARY_ORDERS'; payload: MilitaryOrders }
  | { type: 'SUBMIT_INVESTMENT_ORDERS'; payload: InvestmentOrders }
  | { type: 'ADVANCE_PHASE'; payload?: Record<string, never> };

export type CommandType = CommandBody['type'];

export type Command = CommandBody & {
  id: string;
  actor: NationId | 'FACILITATOR';
  expectedRound: number;
  expectedPhase: Phase;
};

export type ApplyResult =
  | { ok: true; game: Game; events: GameEvent[] }
  | { ok: false; game: Game; code: string; message: string };
