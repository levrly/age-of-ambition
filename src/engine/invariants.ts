import { S, withScenario } from '../scenario/active.js';
import { reserved, reservedCapacity } from './reservations.js';
import type { Game } from './types.js';
import { HARBOR_IDS, InvariantError, NATION_IDS, STOCK_KEYS } from './util.js';

/**
 * Runs after every applied command and every phase step (S4).
 * A failure is an engine bug and throws InvariantError.
 */
function assertInvariants_(game: Game): void {
  const problems: string[] = [];
  if (!Number.isInteger(game.round) || game.round < 1 || game.round > S.rounds) problems.push(`round out of range: ${game.round}`);

  const groupIds = new Set<string>();
  for (const n of NATION_IDS) {
    const nation = game.nations[n];
    const res = reserved(game, n);
    for (const k of STOCK_KEYS) {
      const v = nation.inventory[k];
      if (!Number.isInteger(v)) problems.push(`${n}.${k} not an integer: ${v}`);
      if (v < 0) problems.push(`${n}.${k} negative: ${v}`);
      if (res[k] > v) problems.push(`${n}.${k} over-committed: reserved ${res[k]} > held ${v}`);
    }
    const s = nation.shipping;
    if (s.used < 0 || s.used + reservedCapacity(game, n) > s.capacity) {
      problems.push(`${n} shipping over-committed: used ${s.used} + reserved ${reservedCapacity(game, n)} > ${s.capacity}`);
    }
    for (const g of nation.groups) {
      if (groupIds.has(g.id)) problems.push(`duplicate group id ${g.id}`);
      groupIds.add(g.id);
      if (g.location !== 'HOME') {
        const h = game.harbors[g.location];
        if (h.control.kind !== 'OCCUPIED' || h.control.by !== n) problems.push(`${g.id} stationed at ${g.location} which ${n} does not occupy`);
      }
    }
    const mo = game.militaryOrders[n];
    if (mo && game.phase === 'ORDERS') {
      for (const gid of Object.keys(mo.assignments)) {
        if (!nation.groups.some((g) => g.id === gid)) problems.push(`${n} order for unknown group ${gid}`);
      }
    }
  }

  for (const h of HARBOR_IDS) {
    const harbor = game.harbors[h];
    const activeExclusive = harbor.rights.filter((r) => r.status === 'ACTIVE' && S.tiers[r.tier].exclusive);
    if (activeExclusive.length > 1) problems.push(`${h} has ${activeExclusive.length} active exclusive rights`);
    if (harbor.control.kind === 'OCCUPIED' && harbor.rights.some((r) => r.status === 'ACTIVE' || r.status === 'SCHEDULED')) {
      problems.push(`${h} is occupied but still has live rights`);
    }
  }

  if (game.result && game.phase !== 'FINAL') problems.push('result set before FINAL');

  if (problems.length) throw new InvariantError(`Invariant violation (round ${game.round} ${game.phase}):\n- ${problems.join('\n- ')}`);
}


/** assertInvariants, run under the scenario of the game's ruleset. */
export function assertInvariants(...args: Parameters<typeof assertInvariants_>): ReturnType<typeof assertInvariants_> {
  return withScenario(args[0].scenarioVersion, () => assertInvariants_(...args));
}
