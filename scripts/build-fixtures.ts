/** Regenerate fixtures/*.json from the scripted campaigns in fixtures/src. */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildEconomic } from '../fixtures/src/economic.js';
import { buildOccupation } from '../fixtures/src/occupation.js';

const dir = fileURLToPath(new URL('../fixtures/', import.meta.url));
for (const f of [buildEconomic(), buildOccupation()]) {
  writeFileSync(`${dir}${f.name}.json`, JSON.stringify(f, null, 2) + '\n');
  console.log(`wrote fixtures/${f.name}.json (${f.commands.length} commands)`);
}
