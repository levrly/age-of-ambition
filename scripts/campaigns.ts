/**
 * Compare rulesets with repeatable bot campaigns.
 *   npm run campaigns -- [--seeds 200]
 * Writes docs/playtest/automated-campaigns.md and .json. Same seeds, same bots, for every ruleset.
 * Automated play is NOT evidence of enjoyment: it finds dead ends and checks that decisions exist.
 */
import { writeFileSync } from 'node:fs';
import { NATIONS, runCampaign, type CampaignResult } from '../src/bots/campaign.js';
import { RULES_V0_1, RULES_V0_2 } from '../src/scenario/rulesets.js';

const arg = (k: string, d: string) => {
  const i = process.argv.indexOf(k);
  return i >= 0 ? process.argv[i + 1]! : d;
};
const SEEDS = Number(arg('--seeds', '200'));
const versions = [RULES_V0_1, RULES_V0_2];

const results: Record<string, CampaignResult[]> = {};
for (const v of versions) {
  results[v.version] = [];
  for (let seed = 1; seed <= SEEDS; seed++) results[v.version]!.push(runCampaign(v.version, seed));
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const pct = (x: number) => `${(100 * x).toFixed(0)}%`;
const f1 = (x: number) => x.toFixed(1);

type Row = [string, ...string[]];
const rows: Row[] = [];
const sum = (rs: CampaignResult[], fn: (r: CampaignResult) => number) => avg(rs.map(fn));
const nr = (rs: CampaignResult[]) => rs.flatMap((r) => r.rounds);
const add = (label: string, fn: (rs: CampaignResult[]) => string) => rows.push([label, ...versions.map((v) => fn(results[v.version]!))]);

add('Trades proposed per game', (rs) => f1(sum(rs, (r) => r.tradesProposed)));
add('Trades completed per game', (rs) => f1(sum(rs, (r) => r.tradesSettled)));
add('Share of proposals completed', (rs) => pct(sum(rs, (r) => r.tradesSettled) / sum(rs, (r) => r.tradesProposed)));
add('Accepted, then refused by the engine: no shipping', (rs) => f1(sum(rs, (r) => r.rejected['ACCEPT_TRADE:INSUFFICIENT_CAPACITY'] ?? 0)));
add('Accepted, then refused by the engine: goods or money gone', (rs) => f1(sum(rs, (r) => r.rejected['ACCEPT_TRADE:INSUFFICIENT_AVAILABLE'] ?? 0)));
add('Declined: terms not worth it', (rs) => f1(sum(rs, (r) => r.tradesDeclined['terms not worth it'] ?? 0)));
add('Declined: not enough goods or money', (rs) => f1(sum(rs, (r) => Object.entries(r.tradesDeclined).filter(([k]) => k.startsWith('not enough')).reduce((a, [, v]) => a + v, 0))));
add('Declined: no free shipping (as carrier)', (rs) => f1(sum(rs, (r) => r.tradesDeclined['no free shipping'] ?? 0)));
add('Lapsed unanswered', (rs) => f1(sum(rs, (r) => r.tradesExpired)));
add('Factory use (runs / factory-rounds owned)', (rs) => pct(avg(nr(rs).filter((x) => x.factoriesOwned > 0).map((x) => x.factoriesRun / x.factoriesOwned))));
add('Rounds with owned factories all idle', (rs) => pct(avg(nr(rs).filter((x) => x.factoriesOwned > 0).map((x) => (x.factoriesRun === 0 ? 1 : 0)))));
add('...of which no way to get inputs (input-locked)', (rs) => pct(avg(nr(rs).filter((x) => x.factoriesOwned > 0).map((x) => (x.inputLocked ? 1 : 0)))));
add('Builds per game', (rs) => f1(sum(rs, (r) => Object.values(r.builds).reduce((a, b) => a + b, 0))));
for (const k of ['factory', 'farm', 'mine', 'well', 'merchant', 'group']) add(`  ${k}`, (rs) => f1(sum(rs, (r) => r.builds[k] ?? 0)));
add('Market: units bought per game', (rs) => f1(sum(rs, (r) => r.rounds.reduce((a, x) => a + x.marketBought, 0))));
add('Market: capital spent per game', (rs) => f1(sum(rs, (r) => r.rounds.reduce((a, x) => a + x.marketCost, 0))));
add('Market: iron+fuel units sold per game', (rs) => f1(sum(rs, (r) => r.rounds.reduce((a, x) => a + x.marketSold, 0))));
add('Market dependency (bought inputs / inputs used by factories)', (rs) => {
  const bought = sum(rs, (r) => r.rounds.reduce((a, x) => a + x.marketBought, 0));
  const used = sum(rs, (r) => r.rounds.reduce((a, x) => a + 2 * x.factoriesRun, 0));
  return pct(used ? bought / used : 0);
});
add('Unused goods held at the end, per nation', (rs) => f1(avg(rs.flatMap((r) => NATIONS.map((n) => r.finalGoods[n])))));
add('Peak unused goods held by one nation', (rs) => String(Math.max(...nr(rs).map((x) => x.idleGoods))));
add('Games with at least one attack', (rs) => pct(avg(rs.map((r) => (r.attacks > 0 ? 1 : 0)))));
add('Attacks per game', (rs) => f1(sum(rs, (r) => r.attacks)));
add('Harbors captured per game', (rs) => f1(sum(rs, (r) => r.captures)));
add('Harbor agreements bought per game', (rs) => f1(sum(rs, (r) => r.harborRights)));
add('Passive nation-rounds (food income only)', (rs) => pct(avg(nr(rs).map((x) => (x.deadEnd ? 1 : 0)))));
add('Games with a soft lock (a nation passive 2 rounds running)', (rs) => pct(avg(rs.map((r) => (r.softLocks.length ? 1 : 0)))));
add('Bot commands the engine refused (other)', (rs) => f1(sum(rs, (r) => Object.entries(r.rejected).filter(([k]) => !k.startsWith('ACCEPT_TRADE:INSUFFICIENT')).reduce((a, [, v]) => a + v, 0))));

const perNation: Row[] = [];
for (const n of NATIONS) {
  for (const v of versions) {
    const rs = results[v.version]!;
    const mine = nr(rs).filter((x) => x.nation === n);
    perNation.push([
      `${n} (${v.version === RULES_V0_1.version ? 'v0.1' : 'v0.2'})`,
      f1(avg(rs.map((r) => r.scores[n]))),
      pct(avg(rs.map((r) => (r.winners.includes(n) ? 1 / r.winners.length : 0)))),
      f1(avg(mine.map((x) => x.netIncome))),
      f1(avg(mine.map((x) => x.factoriesRun))),
      f1(avg(mine.map((x) => x.tradesSettled))),
      f1(avg(mine.map((x) => x.marketBought + x.marketSold))),
      pct(avg(mine.map((x) => (x.deadEnd ? 1 : 0)))),
      pct(avg(rs.map((r) => (r.softLocks.includes(n) ? 1 : 0)))),
    ]);
  }
}

const otherRejects = new Map<string, number[]>();
for (const v of versions) {
  for (const r of results[v.version]!) for (const [k, c] of Object.entries(r.rejected)) {
    if (!otherRejects.has(k)) otherRejects.set(k, versions.map(() => 0));
    otherRejects.get(k)![versions.indexOf(v)]! += c;
  }
}

const table = (head: string[], body: Row[]) =>
  [`| ${head.join(' | ')} |`, `| ${head.map((_, i) => (i ? '---:' : '---')).join(' | ')} |`, ...body.map((r) => `| ${r.join(' | ')} |`)].join('\n');

const md = `# Automated campaigns: v0.1 against v0.2

Generated by \`npm run campaigns -- --seeds ${SEEDS}\` (scripts/campaigns.ts). ${SEEDS} campaigns per ruleset; seed *n* gives the
same four bot personalities under both rulesets, so every difference comes from the rules.

**This is not evidence of fun.** The bots are simple and deterministic (src/bots/simple-bot.ts). They play through the
ordinary command path, see only their own seat's projection, and obey every rule a human obeys. The runs look for
dead ends and check that each nation has real economic decisions; they say nothing about whether people enjoy the game.

## Comparison (average per game unless stated)

${table(['Measure', ...versions.map((v) => v.label)], rows)}

## By nation

${table(['Nation', 'Avg score', 'Win share', 'Avg net income / round', 'Factory runs / round', 'Trades / round', 'Market units / round', 'Passive rounds', 'Soft-locked games'], perNation)}

## Every refused bot command (totals over all games)

${table(['Command: reason', ...versions.map((v) => v.label)], [...otherRejects.entries()].sort().map(([k, c]) => [k, ...c.map(String)] as Row))}

## Definitions

- **Completed trade**: settled at the close of Diplomacy.
- **Input-locked**: the nation owns factories, has no iron or no fuel at the start of Domestic, and cannot buy the missing input (v0.1 has no market; in v0.2, not enough capital).
- **Passive round**: the nation ran no factory, completed no trade, built nothing and made no market purchase or sale. Its only income was feeding its people (and any automatic grain sale).
- **Soft lock**: a nation passive in two consecutive rounds.
- **Market dependency**: market-bought units divided by iron and fuel consumed by factories.
`;

writeFileSync('docs/playtest/automated-campaigns.md', md);
writeFileSync('docs/playtest/automated-campaigns.json', JSON.stringify({ seeds: SEEDS, results }, null, 0));
console.log(md);
