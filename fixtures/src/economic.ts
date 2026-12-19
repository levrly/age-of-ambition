/**
 * Scripted five-round economic campaign (G14). No military operations.
 * Round 1 for the Iron Republic is the F§11 worked example.
 * This is an engineering fixture, not a balance test or a substitute for human play.
 */
import { Recorder } from './recorder.js';

export function buildEconomic() {
  const r = new Recorder('eco');

  // ---------------- Round 1 ----------------
  r.advance(); // DIPLOMACY
  // F§11 worked example trades.
  r.trade('IRON', { counterparty: 'MERIDIAN', give: { iron: 2 }, receive: { capital: 3 }, carrier: 'MERIDIAN' });
  r.trade('IRON', { counterparty: 'CONTINENTAL', give: { capital: 1 }, receive: { grain: 1 }, carrier: 'MERIDIAN', fee: 1, feePayer: 'IRON' });
  r.trade('AZHAR', { counterparty: 'MERIDIAN', give: { fuel: 2 }, receive: { capital: 4 }, carrier: 'MERIDIAN' });
  // Validation shown in the replay: Continental cannot pledge more grain than it holds uncommitted.
  r.do('CONTINENTAL', 'PROPOSE_TRADE', { counterparty: 'AZHAR', give: { grain: 5 }, receive: { capital: 5 }, carrier: 'CONTINENTAL' });
  r.expectReject('INSUFFICIENT_AVAILABLE', 'AZHAR', 'ACCEPT_TRADE', { tradeId: 'T1-4' });
  r.do('CONTINENTAL', 'WITHDRAW_TRADE_PROPOSAL', { tradeId: 'T1-4' });
  r.do('MERIDIAN', 'SUBMIT_HARBOR_REQUEST', { harbor: 'MARAVIA', tier: 'PRIMARY', amount: 6 });
  r.do('AZHAR', 'SUBMIT_HARBOR_REQUEST', { harbor: 'ESTORIA', tier: 'ORDINARY', amount: 1 });
  r.advance(); // DOMESTIC
  r.do('IRON', 'SUBMIT_DOMESTIC_ORDERS', { factoriesToRun: 1, grainPairsToSell: 0 });
  r.do('MERIDIAN', 'SUBMIT_DOMESTIC_ORDERS', { factoriesToRun: 2, grainPairsToSell: 0 });
  r.do('CONTINENTAL', 'SUBMIT_DOMESTIC_ORDERS', { factoriesToRun: 0, grainPairsToSell: 1 });
  r.do('AZHAR', 'SUBMIT_DOMESTIC_ORDERS', { factoriesToRun: 0, grainPairsToSell: 0 });
  r.advance(); // ORDERS
  r.do('IRON', 'SUBMIT_INVESTMENT_ORDERS', { builds: { factory: 1 }, restorations: [] });
  r.do('CONTINENTAL', 'SUBMIT_INVESTMENT_ORDERS', { builds: { farm: 1, mine: 1 }, restorations: [] });
  r.do('AZHAR', 'SUBMIT_INVESTMENT_ORDERS', { builds: { well: 1 }, restorations: [] });
  r.do('MERIDIAN', 'SUBMIT_INVESTMENT_ORDERS', { builds: { merchant: 1 }, restorations: [] });
  r.advance(); // RESOLUTION
  r.advance(); // round 2 BRIEFING

  // ---------------- Round 2 ----------------
  r.advance();
  r.trade('AZHAR', { counterparty: 'IRON', give: { fuel: 2 }, receive: { capital: 4 }, carrier: 'AZHAR' });
  r.trade('IRON', { counterparty: 'MERIDIAN', give: { iron: 2 }, receive: { capital: 3 }, carrier: 'MERIDIAN' });
  r.trade('AZHAR', { counterparty: 'MERIDIAN', give: { fuel: 2 }, receive: { capital: 4 }, carrier: 'MERIDIAN' });
  r.trade('CONTINENTAL', { counterparty: 'IRON', give: { grain: 2 }, receive: { capital: 2 }, carrier: 'CONTINENTAL' });
  r.trade('CONTINENTAL', { counterparty: 'AZHAR', give: { iron: 2 }, receive: { capital: 3 }, carrier: 'MERIDIAN', fee: 1, feePayer: 'AZHAR' });
  r.do('CONTINENTAL', 'SUBMIT_HARBOR_REQUEST', { harbor: 'ESTORIA', tier: 'SECURED', amount: 3 });
  r.do('IRON', 'SUBMIT_HARBOR_REQUEST', { harbor: 'MARAVIA', tier: 'ORDINARY', amount: 1 });
  r.advance(); // DOMESTIC: defaults (all factories inputs allow, no grain sale)
  r.do('CONTINENTAL', 'SUBMIT_DOMESTIC_ORDERS', { factoriesToRun: 0, grainPairsToSell: 1 });
  r.advance(); // ORDERS
  r.do('AZHAR', 'SUBMIT_INVESTMENT_ORDERS', { builds: { factory: 1 }, restorations: [] });
  r.do('CONTINENTAL', 'SUBMIT_INVESTMENT_ORDERS', { builds: { merchant: 1 }, restorations: [] });
  r.advance(); // RESOLUTION (broad standings published)
  r.advance();

  // ---------------- Round 3 ----------------
  r.advance();
  r.trade('AZHAR', { counterparty: 'IRON', give: { fuel: 2 }, receive: { capital: 4 }, carrier: 'AZHAR' });
  r.trade('IRON', { counterparty: 'MERIDIAN', give: { iron: 2 }, receive: { capital: 3 }, carrier: 'MERIDIAN' });
  r.trade('AZHAR', { counterparty: 'MERIDIAN', give: { fuel: 2 }, receive: { capital: 4 }, carrier: 'MERIDIAN' });
  r.trade('CONTINENTAL', { counterparty: 'IRON', give: { grain: 2 }, receive: { capital: 2 }, carrier: 'CONTINENTAL' });
  r.trade('CONTINENTAL', { counterparty: 'AZHAR', give: { iron: 2, grain: 1 }, receive: { capital: 4 }, carrier: 'CONTINENTAL' });
  // Meridian renews the expiring primary concession; Azhar contests it with a lower bid and loses (pays nothing).
  r.do('MERIDIAN', 'SUBMIT_HARBOR_REQUEST', { harbor: 'MARAVIA', tier: 'PRIMARY', amount: 7 });
  r.do('AZHAR', 'SUBMIT_HARBOR_REQUEST', { harbor: 'MARAVIA', tier: 'PREFERENTIAL', amount: 5 });
  r.do('IRON', 'SUBMIT_HARBOR_REQUEST', { harbor: 'ESTORIA', tier: 'PREFERENTIAL', amount: 3 });
  r.advance();
  r.advance();
  r.do('CONTINENTAL', 'SUBMIT_INVESTMENT_ORDERS', { builds: { factory: 1 }, restorations: [] });
  r.advance();
  r.advance();

  // ---------------- Round 4 ----------------
  r.advance();
  r.trade('AZHAR', { counterparty: 'IRON', give: { fuel: 2 }, receive: { capital: 4 }, carrier: 'AZHAR' });
  r.trade('IRON', { counterparty: 'MERIDIAN', give: { iron: 2 }, receive: { capital: 3 }, carrier: 'MERIDIAN' });
  r.trade('AZHAR', { counterparty: 'MERIDIAN', give: { fuel: 2 }, receive: { capital: 4 }, carrier: 'MERIDIAN' });
  r.trade('AZHAR', { counterparty: 'CONTINENTAL', give: { fuel: 1 }, receive: { capital: 2 }, carrier: 'CONTINENTAL' });
  r.trade('CONTINENTAL', { counterparty: 'IRON', give: { grain: 2 }, receive: { capital: 2 }, carrier: 'CONTINENTAL' });
  r.trade('CONTINENTAL', { counterparty: 'AZHAR', give: { iron: 2 }, receive: { capital: 3 }, carrier: 'MERIDIAN', fee: 1, feePayer: 'AZHAR' });
  r.do('CONTINENTAL', 'SUBMIT_HARBOR_REQUEST', { harbor: 'ESTORIA', tier: 'SECURED', amount: 3 });
  r.advance();
  r.do('CONTINENTAL', 'SUBMIT_DOMESTIC_ORDERS', { factoriesToRun: 1, grainPairsToSell: 1 });
  r.advance();
  r.advance();
  r.advance();

  // ---------------- Round 5 ----------------
  r.advance();
  r.trade('AZHAR', { counterparty: 'IRON', give: { fuel: 2 }, receive: { capital: 4 }, carrier: 'AZHAR' });
  r.trade('IRON', { counterparty: 'MERIDIAN', give: { iron: 2 }, receive: { capital: 3 }, carrier: 'MERIDIAN' });
  r.trade('AZHAR', { counterparty: 'MERIDIAN', give: { fuel: 2 }, receive: { capital: 4 }, carrier: 'MERIDIAN' });
  r.trade('AZHAR', { counterparty: 'CONTINENTAL', give: { fuel: 1 }, receive: { capital: 2 }, carrier: 'CONTINENTAL' });
  r.trade('CONTINENTAL', { counterparty: 'IRON', give: { grain: 2 }, receive: { capital: 2 }, carrier: 'CONTINENTAL' });
  r.trade('CONTINENTAL', { counterparty: 'AZHAR', give: { iron: 2 }, receive: { capital: 3 }, carrier: 'MERIDIAN', fee: 1, feePayer: 'AZHAR' });
  r.advance();
  r.do('CONTINENTAL', 'SUBMIT_DOMESTIC_ORDERS', { factoriesToRun: 1, grainPairsToSell: 1 });
  r.advance();
  r.advance(); // RESOLUTION round 5
  r.advance(); // FINAL

  return r.fixture(
    'economic-5r',
    'Five-round non-war campaign: steady fuel/iron/grain trade, third-party carriage with fees, concessions with renewal and a losing bid, domestic builds. Iron Republic round 1 is the F§11 worked example.',
  );
}
