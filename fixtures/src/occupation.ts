/**
 * Scripted five-round occupation/restoration campaign (G14).
 * Iron Republic seizes Maravia (canceling Meridian's primary concession), restores it,
 * and loses it to Meridian, which later withdraws so the harbor reverts to neutral.
 * A failed single-group attack on neutral Estoria is included.
 * This is an engineering fixture, not a balance test or a substitute for human play.
 */
import { Recorder } from './recorder.js';

export function buildOccupation() {
  const r = new Recorder('occ');

  // ---------------- Round 1: Iron trades as in F§11 but buys a task group instead of a factory ----------------
  r.advance();
  r.trade('IRON', { counterparty: 'MERIDIAN', give: { iron: 2 }, receive: { capital: 3 }, carrier: 'MERIDIAN' });
  r.trade('IRON', { counterparty: 'CONTINENTAL', give: { capital: 1 }, receive: { grain: 1 }, carrier: 'MERIDIAN', fee: 1, feePayer: 'IRON' });
  r.trade('AZHAR', { counterparty: 'MERIDIAN', give: { fuel: 2 }, receive: { capital: 4 }, carrier: 'MERIDIAN' });
  r.do('MERIDIAN', 'SUBMIT_HARBOR_REQUEST', { harbor: 'MARAVIA', tier: 'PRIMARY', amount: 6 });
  r.advance();
  r.do('IRON', 'SUBMIT_DOMESTIC_ORDERS', { factoriesToRun: 1, grainPairsToSell: 0 });
  r.advance();
  r.do('IRON', 'SUBMIT_INVESTMENT_ORDERS', { builds: { group: 1 }, restorations: [] });
  r.do('CONTINENTAL', 'SUBMIT_INVESTMENT_ORDERS', { builds: { mine: 1 }, restorations: [] });
  r.advance();
  r.advance();

  // ---------------- Round 2: Iron buys fuel and takes Maravia with two groups ----------------
  r.advance();
  r.trade('IRON', { counterparty: 'MERIDIAN', give: { iron: 2 }, receive: { capital: 3 }, carrier: 'MERIDIAN' });
  r.trade('AZHAR', { counterparty: 'IRON', give: { fuel: 3 }, receive: { capital: 6 }, carrier: 'AZHAR' });
  r.trade('AZHAR', { counterparty: 'MERIDIAN', give: { fuel: 2 }, receive: { capital: 4 }, carrier: 'MERIDIAN' });
  r.trade('CONTINENTAL', { counterparty: 'MERIDIAN', give: { iron: 2, grain: 1 }, receive: { capital: 4 }, carrier: 'MERIDIAN' });
  r.advance();
  r.do('IRON', 'SUBMIT_DOMESTIC_ORDERS', { factoriesToRun: 1, grainPairsToSell: 0 });
  r.do('MERIDIAN', 'SUBMIT_DOMESTIC_ORDERS', { factoriesToRun: 2, grainPairsToSell: 0 });
  r.advance();
  r.do('IRON', 'SUBMIT_MILITARY_ORDERS', { assignments: { 'IRON-G1': { attack: 'MARAVIA' }, 'IRON-G2': { attack: 'MARAVIA' } } });
  r.do('MERIDIAN', 'SUBMIT_INVESTMENT_ORDERS', { builds: { group: 1 }, restorations: [] });
  r.advance(); // RESOLUTION: Maravia captured, Meridian's primary concession canceled without refund
  r.advance();

  // ---------------- Round 3: Iron maintains and restores; Meridian arms ----------------
  r.advance();
  r.trade('AZHAR', { counterparty: 'IRON', give: { fuel: 1 }, receive: { capital: 2 }, carrier: 'AZHAR' });
  r.trade('CONTINENTAL', { counterparty: 'MERIDIAN', give: { iron: 2 }, receive: { capital: 3 }, carrier: 'MERIDIAN' });
  r.trade('AZHAR', { counterparty: 'MERIDIAN', give: { fuel: 2 }, receive: { capital: 4 }, carrier: 'MERIDIAN' });
  r.trade('CONTINENTAL', { counterparty: 'AZHAR', give: { grain: 2 }, receive: { capital: 2 }, carrier: 'CONTINENTAL' });
  r.do('CONTINENTAL', 'SUBMIT_HARBOR_REQUEST', { harbor: 'ESTORIA', tier: 'SECURED', amount: 3 });
  r.expectReject('HARBOR_OCCUPIED', 'MERIDIAN', 'SUBMIT_HARBOR_REQUEST', { harbor: 'MARAVIA', tier: 'PRIMARY', amount: 6 });
  r.advance();
  r.do('IRON', 'SUBMIT_DOMESTIC_ORDERS', { factoriesToRun: 1, grainPairsToSell: 0 });
  r.do('MERIDIAN', 'SUBMIT_DOMESTIC_ORDERS', { factoriesToRun: 1, grainPairsToSell: 0 });
  r.advance();
  r.do('IRON', 'SUBMIT_INVESTMENT_ORDERS', { builds: {}, restorations: ['MARAVIA'] });
  r.do('MERIDIAN', 'SUBMIT_INVESTMENT_ORDERS', { builds: { group: 1 }, restorations: [] });
  r.advance(); // RESOLUTION: uncontested and maintained → restored from round 4
  r.advance();

  // ---------------- Round 4: restored harbor pays out; Meridian retakes it with three groups ----------------
  r.advance();
  r.trade('AZHAR', { counterparty: 'MERIDIAN', give: { fuel: 3 }, receive: { capital: 3 }, carrier: 'MERIDIAN' });
  r.trade('MERIDIAN', { counterparty: 'CONTINENTAL', give: { grain: 2 }, receive: { iron: 2 }, carrier: 'CONTINENTAL' }); // barter
  r.trade('AZHAR', { counterparty: 'IRON', give: { fuel: 1 }, receive: { capital: 2 }, carrier: 'IRON' });
  r.trade('CONTINENTAL', { counterparty: 'AZHAR', give: { grain: 2 }, receive: { capital: 2 }, carrier: 'AZHAR' });
  r.advance();
  r.do('MERIDIAN', 'SUBMIT_DOMESTIC_ORDERS', { factoriesToRun: 2, grainPairsToSell: 0 });
  r.advance();
  r.do('MERIDIAN', 'SUBMIT_MILITARY_ORDERS', {
    assignments: { 'MERIDIAN-G1': { attack: 'MARAVIA' }, 'MERIDIAN-G2': { attack: 'MARAVIA' }, 'MERIDIAN-G3': { attack: 'MARAVIA' } },
  });
  r.advance(); // RESOLUTION: Meridian 3 beats Iron 2; Iron loses one group; fresh disruption
  r.advance();

  // ---------------- Round 5: Meridian holds then withdraws; Iron's lone attack on Estoria fails ----------------
  r.advance();
  r.trade('AZHAR', { counterparty: 'IRON', give: { fuel: 1 }, receive: { capital: 2 }, carrier: 'AZHAR' });
  r.trade('CONTINENTAL', { counterparty: 'AZHAR', give: { grain: 2 }, receive: { capital: 2 }, carrier: 'CONTINENTAL' });
  r.advance();
  r.do('IRON', 'SUBMIT_DOMESTIC_ORDERS', { factoriesToRun: 0, grainPairsToSell: 0 });
  r.advance();
  r.do('MERIDIAN', 'SUBMIT_MILITARY_ORDERS', { assignments: { 'MERIDIAN-G1': 'WITHDRAW', 'MERIDIAN-G2': 'WITHDRAW', 'MERIDIAN-G3': 'WITHDRAW' } });
  r.do('IRON', 'SUBMIT_MILITARY_ORDERS', { assignments: { 'IRON-G2': { attack: 'ESTORIA' } } });
  r.advance(); // RESOLUTION
  r.advance(); // FINAL

  return r.fixture(
    'occupation-5r',
    'Five-round occupation campaign: capture of Maravia cancels a primary concession, restoration to full function, recapture by a larger force, voluntary withdrawal and reversion to neutral, and a failed attack on neutral Estoria.',
  );
}
