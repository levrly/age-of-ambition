/** National Power scoring (F§9, D6, B4, B11, N1). Pure functions over recorded round data. */
import { MERIDIAN_STRAIT_V0_1 as S } from '../scenario/meridian-strait.v0_1.js';
import type { FinalResult, Game, HarborId, NationId, NationRoundRecord, NationScore, RoundLedger, RoundRecord } from './types.js';
import { HARBOR_IDS, NATION_IDS, RESOURCES } from './util.js';

/** Utilized infrastructure for one round, before averaging (F§9, B4). */
export function utilizationPoints(L: RoundLedger): number {
  let pts = L.factoriesRun * S.scoring.utilizedPointsPerFactory;
  for (const res of RESOURCES) {
    const used = L.domesticUse[res] + L.exports[res] + (res === 'grain' ? L.externalGrainSold : 0) + (L.market?.sold[res] ?? 0);
    pts += S.scoring.utilizedPointsPerUnit * Math.min(L.production[res], used);
  }
  return Math.min(S.scoring.utilizedCap, pts);
}

/** Net operating income for one round (F§9). Investments, concession payments, restoration and refunds are excluded. */
export function netOperatingIncome(L: RoundLedger): number {
  const market = L.market ? L.market.saleRevenue - L.market.buyCost : 0; // v0.2 outside market
  return L.foodRevenue + L.factoryRevenue + L.harborCommercialIncome + L.tradeNetCapital + L.grainSaleRevenue + market - L.upkeepPaid - L.occupationPaid;
}

/** Harbor points a nation earns at one harbor in the current round, evaluated at the end of resolution (F§9, B11). */
export function harborPointsThisRound(game: Game, n: NationId, h: HarborId): number {
  const r = game.round;
  const harbor = game.harbors[h];
  if (harbor.atRoundStart.occupier === n) {
    const displaced = harbor.displaced?.nation === n && harbor.displaced.round === r;
    const maintained = harbor.maintainedRound === r && harbor.occupationUnpaidRound !== r;
    if (!maintained || displaced) return 0;
    return harbor.atRoundStart.condition === 'FUNCTIONAL' ? S.occupation.restored.score : S.occupation.disrupted.score;
  }
  let best = 0;
  for (const right of harbor.rights) {
    if (right.holder !== n || right.status !== 'ACTIVE') continue;
    if (right.startRound > r || right.endRound < r) continue;
    best = Math.max(best, S.tiers[right.tier].score);
  }
  return Math.min(S.scoring.harborCap, best);
}

export function paidSurvivingGroups(game: Game, n: NationId): number {
  return game.nations[n].groups.filter((g) => g.upkeepPaidRound === game.round).length;
}

export function reservesPoints(capital: number): number {
  return Math.min(S.scoring.reservesCap, Math.floor(capital / S.scoring.reservesCapitalPerPoint));
}

export function incomePoints(avgIncome: number): number {
  return Math.min(S.scoring.incomeCap, Math.max(0, S.scoring.incomePointsPerCapital * avgIncome));
}

export function militaryPoints(groups: number): number {
  return Math.min(S.scoring.militaryCap, S.scoring.pointsPerGroup * groups);
}

export function buildRoundRecord(game: Game, contested: HarborId[]): RoundRecord {
  const nations = {} as Record<NationId, NationRoundRecord>;
  for (const n of NATION_IDS) {
    const nation = game.nations[n];
    const harborPoints = {} as Record<HarborId, number>;
    for (const h of HARBOR_IDS) harborPoints[h] = harborPointsThisRound(game, n, h);
    nations[n] = {
      ledger: structuredClone(nation.ledger),
      endStock: { ...nation.inventory },
      utilization: utilizationPoints(nation.ledger),
      netOperatingIncome: netOperatingIncome(nation.ledger),
      harborPoints,
      groupsPaid: paidSurvivingGroups(game, n),
      groupsTotal: nation.groups.length,
    };
  }
  const harbors = {} as RoundRecord['harbors'];
  for (const h of HARBOR_IDS) {
    const hb = game.harbors[h];
    harbors[h] = {
      control: hb.control.kind === 'NEUTRAL' ? 'NEUTRAL' : hb.control.by,
      condition: hb.condition,
      contested: contested.includes(h),
    };
  }
  return { round: game.round, nations, harbors };
}

/** N1: broad standings from a provisional score using only the latest round. Exact scores are never exposed. */
export function broadStandings(rec: RoundRecord): Record<NationId, 'HIGH' | 'MIDDLE' | 'LOW'> {
  const provisional = {} as Record<NationId, number>;
  for (const n of NATION_IDS) {
    const x = rec.nations[n];
    provisional[n] =
      x.utilization +
      incomePoints(x.netOperatingIncome) +
      reservesPoints(x.endStock.capital) +
      HARBOR_IDS.reduce((s, h) => s + x.harborPoints[h], 0) +
      militaryPoints(x.groupsPaid);
  }
  const vals = Object.values(provisional);
  const max = Math.max(...vals);
  const min = Math.min(...vals);
  const out = {} as Record<NationId, 'HIGH' | 'MIDDLE' | 'LOW'>;
  for (const n of NATION_IDS) out[n] = provisional[n] === max ? 'HIGH' : provisional[n] === min ? 'LOW' : 'MIDDLE';
  return out;
}

export interface ScoreInputs {
  utilization: [number, number];
  income: [number, number];
  finalCapital: number;
  harbors: Record<HarborId, [number, number]>;
  paidGroupsAtEnd: number;
}

/** Score one nation from its sustained-round inputs (F§9). Precision is kept; display rounds to one decimal (D6). */
export function scoreFromInputs(nation: NationId, x: ScoreInputs): Omit<NationScore, 'rank'> {
  const avg = (p: [number, number]) => (p[0] + p[1]) / 2;
  const utilizedInfrastructure = avg(x.utilization);
  const netIncomeAverage = avg(x.income);
  const netIncomePoints = incomePoints(netIncomeAverage);
  const reserves = reservesPoints(x.finalCapital);
  const economic = utilizedInfrastructure + netIncomePoints + reserves;
  const harbors = {} as Record<HarborId, number>;
  for (const h of HARBOR_IDS) harbors[h] = Math.min(S.scoring.harborCap, avg(x.harbors[h]));
  const strategic = HARBOR_IDS.reduce((s, h) => s + harbors[h], 0);
  const military = militaryPoints(x.paidGroupsAtEnd);
  return { nation, utilizedInfrastructure, netIncomeAverage, netIncomePoints, reserves, economic, harbors, strategic, military, total: economic + strategic + military };
}

/** Rank by total, then economic, then strategic; exact ties share the rank (F§9, D6). */
export function rankScores(scores: Omit<NationScore, 'rank'>[]): NationScore[] {
  const better = (a: Omit<NationScore, 'rank'>, b: Omit<NationScore, 'rank'>) =>
    a.total > b.total || (a.total === b.total && (a.economic > b.economic || (a.economic === b.economic && a.strategic > b.strategic)));
  return scores.map((s) => ({ ...s, rank: 1 + scores.filter((o) => better(o, s)).length }));
}

export function computeFinalResult(game: Game): FinalResult {
  const [ra, rb] = S.scoring.sustainedRounds;
  const recA = game.history.find((h) => h.round === ra);
  const recB = game.history.find((h) => h.round === rb);
  if (!recA || !recB) throw new Error('Final scoring needs records for rounds 4 and 5');
  const raw = NATION_IDS.map((n) =>
    scoreFromInputs(n, {
      utilization: [recA.nations[n].utilization, recB.nations[n].utilization],
      income: [recA.nations[n].netOperatingIncome, recB.nations[n].netOperatingIncome],
      finalCapital: game.nations[n].inventory.capital,
      harbors: Object.fromEntries(HARBOR_IDS.map((h) => [h, [recA.nations[n].harborPoints[h], recB.nations[n].harborPoints[h]]])) as Record<HarborId, [number, number]>,
      paidGroupsAtEnd: recB.nations[n].groupsPaid,
    }),
  );
  const ranked = rankScores(raw);
  const scores = Object.fromEntries(ranked.map((s) => [s.nation, s])) as Record<NationId, NationScore>;
  const ranking = [...ranked].sort((a, b) => a.rank - b.rank || NATION_IDS.indexOf(a.nation) - NATION_IDS.indexOf(b.nation)).map((s) => s.nation);
  return {
    scores,
    ranking,
    winners: ranked.filter((s) => s.rank === 1).map((s) => s.nation),
    objectives: Object.fromEntries(NATION_IDS.map((n) => [n, game.nations[n].objective])) as Record<NationId, string>,
  };
}

export const fmt1 = (x: number) => (Number.isInteger(x) ? String(x) : x.toFixed(1));
