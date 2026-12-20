/**
 * Compare computer levels with repeatable bot-only campaigns (Milestone 2, decision S1).
 *   npx tsx scripts/compare-levels.ts [--seeds 200]
 * Simulation only: it shows whether Competitive players use the army and harbors. It says nothing about fun.
 */
import { NATIONS, runCampaign, type CampaignResult } from '../src/bots/campaign.js';
import { RULES_V0_2 } from '../src/scenario/rulesets.js';

const i = process.argv.indexOf('--seeds');
const SEEDS = i >= 0 ? Number(process.argv[i + 1]) : 200;
const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const run = (level: 'steady' | 'competitive') => {
  const rs: CampaignResult[] = [];
  for (let seed = 1; seed <= SEEDS; seed++) rs.push(runCampaign(RULES_V0_2.version, seed, Object.fromEntries(NATIONS.map((n) => [n, level]))));
  return rs;
};
for (const level of ['steady', 'competitive'] as const) {
  const rs = run(level);
  const wins = Object.fromEntries(NATIONS.map((n) => [n, avg(rs.map((r) => (r.winners.includes(n) ? 1 / r.winners.length : 0)))]));
  const rejected: Record<string, number> = {};
  for (const r of rs) for (const [k, v] of Object.entries(r.rejected)) rejected[k] = (rejected[k] ?? 0) + v;
  console.log(`\n== ${level} (${SEEDS} games)`);
  console.log('trades settled/game', avg(rs.map((r) => r.tradesSettled)).toFixed(1));
  console.log('attacks/game', avg(rs.map((r) => r.attacks)).toFixed(2), 'captures', avg(rs.map((r) => r.captures)).toFixed(2), 'repelled', avg(rs.map((r) => r.repelled)).toFixed(2));
  console.log('harbor rights/game', avg(rs.map((r) => r.harborRights)).toFixed(2));
  console.log('games with a soft lock', rs.filter((r) => r.softLocks.length).length);
  console.log('win share', Object.entries(wins).map(([n, w]) => `${n} ${(100 * w).toFixed(0)}%`).join(', '));
  console.log('mean score', NATIONS.map((n) => `${n} ${avg(rs.map((r) => r.scores[n])).toFixed(1)}`).join(', '));
  console.log('rejected commands', JSON.stringify(Object.fromEntries(Object.entries(rejected).map(([k, v]) => [k, +(v / SEEDS).toFixed(2)]))));
}
