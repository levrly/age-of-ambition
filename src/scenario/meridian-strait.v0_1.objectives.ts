/**
 * Private national objectives for Meridian Strait v0.1 (F§2), kept apart from the public
 * scenario configuration so the browser client never bundles them (N2, clarification 3).
 * Only the server-side engine imports this module; seats receive their own objective
 * through their projection, and everyone receives all four at the final reveal.
 * The text is unchanged from the rulebook; `tests/engine/scenario.test.ts` pins it.
 */
import type { NationId } from './meridian-strait.v0_1.js';

export const OBJECTIVES_V0_1: Readonly<Record<NationId, string>> = Object.freeze({
  IRON: 'Operate two factories in one round.',
  MERIDIAN: 'Hold preferential or primary rights at both harbors.',
  CONTINENTAL: 'Export the most grain across the campaign.',
  AZHAR: 'Supply fuel to every other nation at least once.',
});
