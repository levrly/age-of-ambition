/**
 * Replay a fixture twice from a fresh game, check the fingerprints match, and print the campaign.
 *   npm run replay -- fixtures/economic-5r.json
 */
import { readFileSync } from 'node:fs';
import { fmt1 } from '../src/engine/scoring.js';
import { replay, type Fixture } from '../src/engine/replay.js';
import { HARBOR_IDS, NATION_IDS } from '../src/engine/util.js';

const path = process.argv[2];
if (!path) {
  console.error('usage: npm run replay -- <fixture.json>');
  process.exit(2);
}
const fixture = JSON.parse(readFileSync(path, 'utf8')) as Fixture;
const a = replay(fixture);
const b = replay(fixture);
const g = a.game;

console.log(`Fixture: ${fixture.name}  (${fixture.scenarioVersion})`);
console.log(fixture.description);
console.log(`Commands: ${fixture.commands.length} (${a.applied} applied, ${a.rejected.length} rejected as expected)`);
for (const r of a.rejected) console.log(`  expected rejection ${r.id}: ${r.code}`);
console.log(`Events: ${g.events.length}`);
console.log(`Fingerprint run 1: ${a.hash}`);
console.log(`Fingerprint run 2: ${b.hash}`);
console.log(a.hash === b.hash ? 'Deterministic: YES' : 'Deterministic: NO');

const pad = (s: string | number, n: number) => String(s).padStart(n);
for (const rec of g.history) {
  console.log(`\nRound ${rec.round}  Maravia: ${rec.harbors.MARAVIA.control}/${rec.harbors.MARAVIA.condition}${rec.harbors.MARAVIA.contested ? ' (contested)' : ''}   Estoria: ${rec.harbors.ESTORIA.control}/${rec.harbors.ESTORIA.condition}${rec.harbors.ESTORIA.contested ? ' (contested)' : ''}`);
  console.log(`  ${'nation'.padEnd(12)} ${pad('end C/G/I/F', 14)} ${pad('fac', 4)} ${pad('util', 5)} ${pad('net', 4)} ${pad('Mar', 4)} ${pad('Est', 4)} ${pad('groups', 7)}`);
  for (const n of NATION_IDS) {
    const x = rec.nations[n];
    const s = x.endStock;
    console.log(
      `  ${n.padEnd(12)} ${pad(`${s.capital}/${s.grain}/${s.iron}/${s.fuel}`, 14)} ${pad(x.ledger.factoriesRun, 4)} ${pad(x.utilization, 5)} ${pad(x.netOperatingIncome, 4)} ${pad(x.harborPoints.MARAVIA, 4)} ${pad(x.harborPoints.ESTORIA, 4)} ${pad(`${x.groupsPaid}/${x.groupsTotal}`, 7)}`,
    );
  }
  if (rec.standings) console.log(`  Broad standings: ${NATION_IDS.map((n) => `${n} ${rec.standings![n]}`).join(', ')}`);
  const digest = g.events.find((e) => e.type === 'ROUND_DIGEST' && e.round === rec.round);
  for (const h of (digest?.data['headlines'] as string[]) ?? []) console.log(`  • ${h}`);
}

if (g.result) {
  console.log('\nFinal National Power');
  console.log(`  ${'nation'.padEnd(12)} ${pad('util', 5)} ${pad('inc', 5)} ${pad('res', 4)} ${pad('econ', 5)} ${pad('Mar', 5)} ${pad('Est', 5)} ${pad('strat', 6)} ${pad('mil', 4)} ${pad('TOTAL', 6)} rank`);
  for (const n of g.result.ranking) {
    const s = g.result.scores[n];
    console.log(
      `  ${n.padEnd(12)} ${pad(fmt1(s.utilizedInfrastructure), 5)} ${pad(fmt1(s.netIncomePoints), 5)} ${pad(s.reserves, 4)} ${pad(fmt1(s.economic), 5)} ${pad(fmt1(s.harbors.MARAVIA), 5)} ${pad(fmt1(s.harbors.ESTORIA), 5)} ${pad(fmt1(s.strategic), 6)} ${pad(s.military, 4)} ${pad(fmt1(s.total), 6)} ${s.rank}`,
    );
  }
  console.log(`  Winner(s): ${g.result.winners.join(', ')}`);
  console.log('\nObjectives revealed:');
  for (const n of NATION_IDS) console.log(`  ${n}: ${g.result.objectives[n]}`);
}
void HARBOR_IDS;
if (a.hash !== b.hash) process.exit(1);
