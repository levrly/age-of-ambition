/**
 * Seat CLI for a simulated playtest. One AI player controls one nation through it, seeing only what that seat's
 * screen shows (the same projection the browser gets), plus table talk with the other players.
 *
 *   npx tsx scripts/sim/seat.ts <SESSION> <NATION> <command> [args]
 *
 * Run `help` for the commands. Every call is logged to .room/sim/<SESSION>/actions-<NATION>.jsonl, refusals included.
 */
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { RoomView } from '../../src/server/protocol.js';
import type { NationId, Stock, Trade } from '../../src/engine/types.js';

const NATIONS = ['IRON', 'MERIDIAN', 'CONTINENTAL', 'AZHAR'] as const;
const NAME: Record<string, string> = { IRON: 'Iron Republic', MERIDIAN: 'Meridian Commonwealth', CONTINENTAL: 'Continental Union', AZHAR: 'Azhar Federation' };
const STAGE_LABEL: Record<string, string> = { LOBBY: 'Lobby', NEGOTIATE: 'Negotiate', ORDERS: 'Orders', RESULTS: 'Results', FINAL: 'Game over' };

const [session, nationArg, cmd = 'look', ...rest] = process.argv.slice(2);
const me = String(nationArg ?? '').toUpperCase() as NationId;
if (!session || !NATIONS.includes(me as never)) {
  console.log('Usage: npx tsx scripts/sim/seat.ts <SESSION> <NATION> <command> [args]   (NATION: IRON, MERIDIAN, CONTINENTAL, AZHAR)');
  process.exit(1);
}
const dir = `.room/sim/${session}`;
const cfg = JSON.parse(readFileSync(`${dir}/seats.json`, 'utf8')) as { port: number; seats: Record<string, { token: string }> };
const token = cfg.seats[me]!.token;
const base = `http://127.0.0.1:${cfg.port}`;
const stateFile = `${dir}/seen-${me}.json`;
const seen: { talk: number; sig: string; debrief1: boolean; debrief2: boolean } = existsSync(stateFile)
  ? JSON.parse(readFileSync(stateFile, 'utf8'))
  : { talk: 0, sig: '', debrief1: false, debrief2: false };
const saveSeen = () => writeFileSync(stateFile, JSON.stringify(seen));

function log(entry: Record<string, unknown>) {
  appendFileSync(`${dir}/actions-${me}.jsonl`, JSON.stringify({ at: new Date().toISOString(), nation: me, ...entry }) + '\n');
}

async function get(path: string) {
  const r = await fetch(base + path, { headers: { authorization: `Bearer ${token}` } });
  return (await r.json()) as Record<string, unknown>;
}
async function post(path: string, body: unknown) {
  const r = await fetch(base + path, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return (await r.json()) as Record<string, unknown>;
}
async function view(): Promise<RoomView> {
  const r = await get('/api/state');
  if (!r['ok']) throw new Error(String(r['message']));
  return r['view'] as RoomView;
}

// ---------------- table talk ----------------

interface Talk { at: string; round: number; stage: string; from: string; to: string | null; text: string }
function talkLines(): Talk[] {
  const f = `${dir}/talk.jsonl`;
  if (!existsSync(f)) return [];
  return readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Talk);
}
const visibleTalk = (t: Talk) => t.to === null || t.to === me || t.from === me;

// ---------------- rendering ----------------

const stock = (s: Partial<Stock>) => {
  const parts = (['capital', 'grain', 'iron', 'fuel'] as const).filter((k) => s[k]).map((k) => `${s[k]} ${k}`);
  return parts.length ? parts.join(', ') : 'nothing';
};
const who = (n: string) => (n === me ? 'you' : n);

function tradeLine(t: Trade, round: number): string {
  const [a, b] = t.parties;
  const other = a === me ? b : a;
  const youSend = stock(t.outbound[me] ?? {});
  const theySend = stock(t.outbound[other] ?? {});
  const waiting = t.requiredApprovers.filter((n) => !t.approvals.includes(n));
  let ship = '';
  if (t.carrier) ship = ` · carrier ${who(t.carrier)}${t.fee ? `, fee ${t.fee} capital paid by ${who(t.feePayer ?? '')}` : ''}`;
  else if (t.carriage?.length) ship = ` · shipping: ${t.carriage.map((c) => `${c.nation === me ? "you carry" : `${c.nation} carries`} ${c.units}`).join(', ')}`;
  const status = t.status === 'PROPOSED' ? `PROPOSED, waiting on: ${waiting.map(who).join(', ') || 'nobody'}` : t.status;
  const tag = t.round === round ? '' : ` (round ${t.round})`;
  return `  ${t.id}${tag} [${status}] proposed by ${who(t.proposer)}: you send ${youSend}; ${other} sends ${theySend}${ship}`;
}

function clockText(v: RoomView): string {
  const c = v.clock;
  const left = c.running ? Math.max(0, Math.round(((c.endsAt ?? 0) - v.serverNow) / 1000)) : c.remaining;
  if (left <= 0) return '0:00 (time is up; the phase ends when everyone is ready)';
  return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} left`;
}

function render(v: RoomView, opts: { newTalkOnly: boolean }): string {
  const p = v.projection;
  const m = p.me!;
  const stage = v.flow!.stage;
  const out: string[] = [];
  out.push(`=== ROUND ${p.round} of 5 · ${STAGE_LABEL[stage]} phase · clock ${clockText(v)}${v.paused ? ' · PAUSED by facilitator' : ''}`);
  out.push(`You are ${NAME[me]} (${me}). Ready so far: ${v.flow!.ready.map(who).join(', ') || 'nobody'}${v.flow!.ready.includes(me) ? '' : ' (you have NOT pressed ready)'}`);
  if (stage === 'FINAL') return out.concat(renderFinal(v)).join('\n');
  out.push(`Secret objective (scores nothing, revealed at the end): ${m.objective}`);
  out.push('');
  out.push(`GOODS: ${m.inventory.capital} capital, ${m.inventory.grain} grain, ${m.inventory.iron} iron, ${m.inventory.fuel} fuel`);
  const res = m.reserved;
  if (res.capital || res.grain || res.iron || res.fuel) out.push(`  promised in agreed/pending trades: ${stock(res)} · free to use: ${stock(m.available)}`);
  out.push(`SHIPPING: capacity ${m.shipping.capacity}, used ${m.shipping.used}, free ${m.shipping.available}`);
  const a = m.assets;
  out.push(`ASSETS: ${a.farm} farms, ${a.mine} mines, ${a.well} oil wells, ${a.factory} factories, ${a.merchant} merchant fleets` +
    (m.pendingAssets.length ? ` · being built: ${m.pendingAssets.map((x) => `${x.kind} (works from round ${x.activatesRound})`).join(', ')}` : ''));
  out.push(`TASK GROUPS: ${m.groups.map((g) => `${g.id} at ${g.location}`).join(', ') || 'none'}`);
  const o = m.outlook;
  if (o) {
    if (o.provisional) {
      const q = o.provisional;
      const parts = (x: { utilization: number; income: number; reserves: number; harbors: number; military: number }) =>
        `economy in use ${x.utilization}/20, net income ${x.income}/20, savings ${x.reserves}/10, harbors ${x.harbors}/40, paid army ${x.military}/10`;
      if (o.final) out.push(`YOUR FINAL NATIONAL POWER: ${o.final.total} (${parts(o.final)}). Exactly what final scoring counts: rounds 4 and 5 averaged. Round ${q.round} alone would score ${q.total}.`);
      else
        out.push(`NATIONAL POWER if the game were scored on round ${q.round} alone: ${q.total} (${parts(q)}). ${q.round < 4 ? 'The final score averages rounds 4 and 5.' : 'The final score averages rounds 4 and 5, so this round counts half.'}`);
    }
    out.push(`INCOME THIS ROUND if you run every factory you can: ${o.projectedIncome.total >= 0 ? '+' : ''}${o.projectedIncome.total} capital (${o.projectedIncome.lines.map((l) => `${l.label} ${l.amount >= 0 ? '+' : ''}${l.amount}`).join('; ')})`);
    out.push(`GOODS AFTER THIS ROUND'S AGREED TRADES: ${stock(o.expectedStock)}`);
    for (const s of o.shortages) out.push(`  SHORTAGE: ${s.good}: need ${s.need}, have ${s.have} (${s.why})`);
    for (const x of o.opportunities) out.push(`  IDEA: ${x.text}`);
  }
  if (m.history.length) out.push(`YOUR NET INCOME BY ROUND: ${m.history.map((h) => `r${h.round} ${h.netOperatingIncome}`).join(', ')}`);
  out.push('');
  out.push('HARBORS (public):');
  for (const h of Object.values(p.harbors)) {
    const rights = h.rights.filter((r) => r.status === 'ACTIVE' || r.status === 'SCHEDULED');
    out.push(`  ${h.name}: ${h.control === 'NEUTRAL' ? 'neutral' : `held by ${who(h.control)}`}, ${h.condition.toLowerCase()}` +
      (rights.length ? ` · rights: ${rights.map((r) => `${who(r.holder)} ${r.tier.toLowerCase()} rounds ${r.startRound}-${r.endRound} (${r.status.toLowerCase()})`).join('; ')}` : ' · no rights held'));
  }
  if (stage === 'NEGOTIATE') {
    out.push('  Harbor rights (start next round): ordinary 1 capital, 1 round, score 5 · secured 3, 2 rounds, score 10 · preferential bid>=3, 2 rounds, score 15 · primary bid>=6, 2 rounds, score 20. Bids are secret; highest wins, a tie goes to the bid locked in first.');
    if (p.round === 5) out.push('  Final round: rights bought now start in round 6, after the game ends, so they score nothing.');
    if (p.round === 4) out.push('  Rights bought now start in round 5; the final harbor score averages rounds 4 and 5, so they count half.');
  }
  out.push(`ARMIES (public): ${Object.values(p.nations).map((n) => `${n.id === me ? 'you' : n.id} home ${n.groups.HOME}, Maravia ${n.groups.MARAVIA}, Estoria ${n.groups.ESTORIA}`).join(' | ')}`);
  if (p.standings.length) out.push(`PUBLIC STANDINGS: ${p.standings.map((s) => `after r${s.round}: ${Object.entries(s.labels).map(([n, l]) => `${who(n)} ${l}`).join(', ')}`).join(' | ')}`);
  out.push('');
  const trades = m.trades.filter((t) => t.round === p.round);
  out.push(`TRADES THIS ROUND involving you: ${trades.length ? '' : 'none'}`);
  for (const t of trades) out.push(tradeLine(t, p.round));
  if (stage === 'NEGOTIATE' && trades.some((t) => t.status === 'PROPOSED' && !t.approvals.includes(me)))
    out.push(`  You can still spare: ${stock(m.available)} · ${m.shipping.available} free shipping. Open proposals expire when the phase ends.`);
  const reqs = m.harborRequests.filter((q) => q.round === p.round);
  if (reqs.length) out.push(`YOUR HARBOR BIDS: ${reqs.map((q) => `${q.harbor} ${q.tier.toLowerCase()} ${q.amount} capital [${q.status}]`).join('; ')}`);
  const q = v.seatFlow?.queued;
  const d = m.orders.domestic;
  if (stage === 'ORDERS') {
    out.push(`YOUR SAVED ORDERS: economy ${d ? JSON.stringify(d) : 'not saved (default: run every factory you can, sell nothing)'}; army ${q?.military ? JSON.stringify(q.military.assignments) : 'not saved (groups stay put)'}; builds ${q?.investment ? JSON.stringify(q.investment) : 'none'}`);
  }
  const notices = (v.seatFlow?.notices ?? []).filter((n) => n.round >= p.round - 1);
  for (const n of notices) out.push(`NOTICE (round ${n.round}): ${n.text}`);
  const news = p.events.filter((e) => e.round >= p.round - 1 && e.headline).slice(-14);
  if (news.length) {
    out.push('NEWS (this round and last):');
    for (const e of news) out.push(`  r${e.round} ${e.headline}`);
  }
  const talk = talkLines().filter(visibleTalk);
  const shown = opts.newTalkOnly ? talk.slice(seen.talk) : talk.slice(-12);
  if (shown.length) {
    out.push(opts.newTalkOnly ? 'TABLE TALK (new):' : 'TABLE TALK (latest):');
    for (const t of shown) out.push(`  [r${t.round} ${t.stage}] ${t.from === me ? 'you' : t.from}${t.to ? ` (whisper to ${who(t.to)})` : ''}: ${t.text}`);
  }
  seen.talk = talk.length;
  out.push('');
  out.push(whatNow(stage));
  return out.join('\n');
}

function whatNow(stage: string): string {
  switch (stage) {
    case 'NEGOTIATE':
      return 'NOW: talk (say/whisper), propose/accept/decline trades, optionally bid for harbor rights, then `ready`. Locked trades are delivered when the phase ends.';
    case 'ORDERS':
      return 'NOW: `preview` your economy, then save it with `economy`; optionally `army` and `build`; then `ready`. Unsaved economy = run every factory you can.';
    case 'RESULTS':
      return 'NOW: read the news and your National Power, then `ready` to start the next round.';
    default:
      return '';
  }
}

function renderFinal(v: RoomView): string[] {
  const f = v.projection.final;
  const out: string[] = [];
  if (!seen.debrief1) {
    out.push('THE GAME IS OVER. Before the scores are revealed, the facilitator asks you (answer with `debrief`, one call, all six):');
    out.push(' 1. What were you trying to do? Did it work?');
    out.push(' 2. Was there a moment you didn\'t know what to do? Where?');
    out.push(' 3. What was the most interesting decision you made?');
    out.push(' 4. Did trading with other people feel worth it compared with the outside market?');
    out.push(' 5. Was any phase too long or too short?');
    out.push(' 6. Would you play again? What would make it better?');
    return out;
  }
  if (!f) return ['(final results not available)'];
  out.push('FINAL SCORES (National Power):');
  for (const n of f.result.ranking) {
    const s = f.result.scores[n];
    out.push(`  #${s.rank} ${NAME[n]}${n === me ? ' (you)' : ''}: ${s.total} (economy ${s.economic}, harbors ${s.strategic}, army ${s.military})`);
  }
  out.push('SECRET OBJECTIVES:');
  for (const [n, t] of Object.entries(f.result.objectives)) out.push(`  ${n}: ${t}`);
  out.push('HOW IT PLAYED OUT:');
  for (const h of f.story.highlights) out.push(`  * ${h.title}: ${h.text}`);
  out.push(`  Net income by round: ${f.story.rounds.map((r) => `r${r.round} ${Object.entries(r.income).map(([n, x]) => `${n} ${x}`).join('/')}`).join(' | ')}`);
  out.push(`  Who traded with whom: ${f.story.partners.map((p) => `${p.a}+${p.b} ${p.trades} trades (${p.units} units)`).join('; ') || 'nobody'}`);
  if (f.story.strangers.length) out.push(`  Never traded: ${f.story.strangers.map(([a, b]) => `${a}+${b}`).join('; ')}`);
  if (f.story.rivalries.length) out.push(`  Rivalries: ${f.story.rivalries.join('; ')}`);
  for (const r of f.story.rounds) if (r.moments.length) out.push(`  Round ${r.round}: ${r.moments.join(' ')}`);
  if (!seen.debrief2) {
    out.push('');
    out.push('Now the facilitator asks (answer with `debrief`, one call, both):');
    out.push(' 7. Is this the story you remember? What\'s missing?');
    out.push(' 8. Who was your rival? Do you want a rematch?');
  }
  return out;
}

// ---------------- argument parsing ----------------

function kv(args: string[]): Record<string, string> {
  const o: Record<string, string> = {};
  let last = '';
  for (const a of args) {
    const i = a.indexOf('=');
    if (i > 0) o[(last = a.slice(0, i).toLowerCase())] = a.slice(i + 1);
    // "give=iron:1 capital:3": a bare good:amount belongs to the previous key (a space instead of a comma).
    else if (last && /^[a-z]+:\d+$/i.test(a)) o[last] += `,${a}`;
  }
  return o;
}
/** "iron:2,fuel:1" → {iron:2, fuel:1} */
function goods(s: string | undefined): Partial<Stock> {
  const o: Partial<Stock> = {};
  if (!s) return o;
  for (const part of s.split(',')) {
    const [k, n] = part.split(':');
    const key = String(k).trim().toLowerCase() as keyof Stock;
    if (!['capital', 'grain', 'iron', 'fuel'].includes(key)) throw new Error(`Unknown good "${k}" (use capital, grain, iron, fuel)`);
    o[key] = Number(n);
  }
  return o;
}
const nationOf = (s: string | undefined) => {
  const n = String(s ?? '').toUpperCase();
  if (n === 'ME') return me;
  if (!NATIONS.includes(n as never)) throw new Error(`Unknown nation "${s}" (IRON, MERIDIAN, CONTINENTAL, AZHAR)`);
  return n as NationId;
};
function economyOrders(o: Record<string, string>) {
  const buy = goods(o['buy']);
  const sell = goods(o['sell']);
  return {
    factoriesToRun: Number(o['factories'] ?? 0),
    grainPairsToSell: Number(o['sellgrain'] ?? 0),
    ...(Object.keys(buy).length ? { marketBuy: buy } : {}),
    ...(Object.keys(sell).length ? { marketSellLots: sell } : {}),
  };
}

let reqCounter = 0;
async function command(type: string, payload: unknown, v: RoomView) {
  const requestId = `${me}-${Date.now().toString(36)}-${(++reqCounter).toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const r = await post('/api/command', { requestId, type, payload, expectedRound: v.projection.round, expectedPhase: v.projection.phase });
  const accepted = r['ok'] === true && r['accepted'] === true;
  log({ round: v.projection.round, stage: v.flow?.stage, kind: 'command', type, payload, accepted, code: r['code'] ?? null, message: r['message'] ?? null });
  return accepted ? 'OK: done.' : `REFUSED (${String(r['code'])}): ${String(r['message'])}`;
}

const HELP = `Seat commands (prefix every one with: npx tsx scripts/sim/seat.ts ${session} ${me}):
  rules                         the one-page How to play
  look                          your whole screen
  wait [seconds]                block until something changes for you (default 90, max 110), then show your screen
  say "text"                    say something to the whole table (max 300 characters)
  whisper NATION "text"         say something to one player only
  note "text"                   your private think-aloud note for the playtest report (not shown to anyone in the game)
 Negotiate phase:
  propose NATION give=iron:2 get=capital:5 [carrier=NATION fee=1 payer=NATION|me]
  accept TRADE_ID | decline TRADE_ID | withdraw TRADE_ID | cancelvote TRADE_ID
  bid HARBOR TIER AMOUNT        HARBOR: MARAVIA|ESTORIA; TIER: ORDINARY(1)|SECURED(3)|PREFERENTIAL(bid>=3)|PRIMARY(bid>=6)
  unbid HARBOR
 Orders phase:
  preview factories=N [sellgrain=N] [buy=iron:1,fuel:1] [sell=iron:1]   exact result of these economy orders (sell = lots of 3)
  economy factories=N [sellgrain=N] [buy=...] [sell=...]                save them (sellgrain = pairs of grain, 2 grain -> 1 capital)
  army G1=hold G2=attack:MARAVIA G3=withdraw                             group ids are on your screen
  build factory=1 merchant=1 group=1 farm=1 mine=1 well=1 [restore=MARAVIA]
 Any phase:
  ready [anyway] | unready | extend (add 30 seconds, once per phase)
  close                         after the clock reaches 0:00, end the phase for everyone (unready players' unsaved choices are skipped)
 After the game:
  debrief "your answers"        answer the facilitator's questions`;

async function main() {
  const v = await view();
  const stage = v.flow!.stage;
  const o = kv(rest);
  let msg = '';
  switch (cmd) {
    case 'help':
      return console.log(HELP);
    case 'rules':
      return console.log(readFileSync(fileURLToPath(new URL('./rules.txt', import.meta.url)), 'utf8'));
    case 'look':
      console.log(render(v, { newTalkOnly: false }));
      saveSeen();
      return;
    case 'wait': {
      const limit = Math.min(110, Math.max(5, Number(rest[0] ?? 90))) * 1000;
      const sig = (x: RoomView) =>
        JSON.stringify([x.projection.round, x.flow?.stage, x.projection.me?.trades.map((t) => [t.id, t.status, t.approvals]), x.seatFlow?.notices.length, x.paused]);
      const t0 = Date.now();
      let cur = v;
      const startSig = sig(v);
      const startTalk = talkLines().filter(visibleTalk).length;
      const startRound = v.projection.round;
      const startStage = stage;
      while (Date.now() - t0 < limit) {
        await new Promise((r) => setTimeout(r, 2000));
        cur = await view();
        const newTalk = talkLines().filter(visibleTalk).slice(startTalk).filter((t) => t.from !== me).length;
        if (sig(cur) !== startSig || newTalk > 0) break;
      }
      const changed = cur.projection.round !== startRound || cur.flow?.stage !== startStage;
      log({ round: cur.projection.round, stage: cur.flow?.stage, kind: 'wait', waitedSeconds: Math.round((Date.now() - t0) / 1000) });
      console.log(changed ? `>>> The phase has changed (now round ${cur.projection.round}, ${STAGE_LABEL[cur.flow!.stage]}).` : `>>> waited ${Math.round((Date.now() - t0) / 1000)}s`);
      console.log(render(cur, { newTalkOnly: true }));
      saveSeen();
      return;
    }
    case 'say':
    case 'whisper': {
      const to = cmd === 'whisper' ? nationOf(rest[0]) : null;
      const text = (cmd === 'whisper' ? rest.slice(1) : rest).join(' ').trim().slice(0, 300);
      if (!text) return console.log('Nothing to say.');
      const t: Talk = { at: new Date().toISOString(), round: v.projection.round, stage, from: me, to, text };
      appendFileSync(`${dir}/talk.jsonl`, JSON.stringify(t) + '\n');
      log({ round: v.projection.round, stage, kind: cmd, to, text });
      return console.log(to ? `(whispered to ${to})` : '(said to the table)');
    }
    case 'note': {
      const text = rest.join(' ').trim();
      appendFileSync(`${dir}/notes-${me}.jsonl`, JSON.stringify({ at: new Date().toISOString(), round: v.projection.round, stage, text }) + '\n');
      return console.log('(noted)');
    }
    case 'debrief': {
      const text = rest.join(' ').trim();
      if (stage !== 'FINAL') return console.log('The game is not over yet.');
      const part = seen.debrief1 ? 2 : 1;
      appendFileSync(`${dir}/debrief-${me}.jsonl`, JSON.stringify({ at: new Date().toISOString(), part, text }) + '\n');
      if (part === 1) seen.debrief1 = true;
      else seen.debrief2 = true;
      saveSeen();
      console.log(part === 1 ? '(answers recorded) The scores are now revealed:\n' : '(answers recorded) Thank you, that is the end of the session.');
      if (part === 1) console.log(render(v, { newTalkOnly: false }));
      return;
    }
    case 'propose': {
      const counterparty = nationOf(rest[0]);
      const payload: Record<string, unknown> = { counterparty, give: goods(o['give']), receive: goods(o['get'] ?? o['receive']) };
      if (o['carrier']) payload['carrier'] = nationOf(o['carrier']);
      if (o['fee']) payload['fee'] = Number(o['fee']);
      if (o['payer']) payload['feePayer'] = nationOf(o['payer']);
      msg = await command('PROPOSE_TRADE', payload, v);
      break;
    }
    case 'accept':
    case 'decline':
    case 'withdraw':
    case 'cancelvote': {
      const type = { accept: 'ACCEPT_TRADE', decline: 'DECLINE_TRADE', withdraw: 'WITHDRAW_TRADE_PROPOSAL', cancelvote: 'VOTE_CANCEL_TRADE' }[cmd];
      msg = await command(type, { tradeId: String(rest[0] ?? '').toUpperCase() }, v);
      break;
    }
    case 'bid':
      msg = await command('SUBMIT_HARBOR_REQUEST', { harbor: String(rest[0]).toUpperCase(), tier: String(rest[1]).toUpperCase(), amount: Number(rest[2]) }, v);
      break;
    case 'unbid':
      msg = await command('WITHDRAW_HARBOR_REQUEST', { harbor: String(rest[0]).toUpperCase() }, v);
      break;
    case 'preview': {
      const orders = economyOrders(o);
      const r = await post('/api/preview/domestic', { orders });
      log({ round: v.projection.round, stage, kind: 'preview', orders, ok: r['ok'] });
      if (!r['ok']) return console.log(`REFUSED: ${String(r['message'])}`);
      const pv = r['preview'] as { ok: boolean; message?: string; before?: Stock; after?: Stock; ledger?: Record<string, unknown>; unpaidGroups?: string[]; unpaidOccupation?: string[] };
      if (!pv.ok) return console.log(`These orders would be refused: ${pv.message}`);
      const L = pv.ledger as Record<string, number> & { market?: { buyCost: number; saleRevenue: number } };
      console.log(`With ${JSON.stringify(orders)}:`);
      console.log(`  goods now:   ${stock(pv.before!)}`);
      console.log(`  goods after: ${stock(pv.after!)}`);
      console.log(`  factories run ${L['factoriesRun']} (+${L['factoryRevenue']}), food +${L['foodRevenue']}, grain sales +${L['grainSaleRevenue']}, harbor income +${L['harborCommercialIncome']}, army upkeep -${L['upkeepPaid']}, occupation -${L['occupationPaid']}` +
        (L.market ? `, market buys -${L.market.buyCost}, market sales +${L.market.saleRevenue}` : ''));
      if (pv.unpaidGroups?.length) console.log(`  WARNING: these groups could not be paid and will be inactive: ${pv.unpaidGroups.join(', ')}`);
      if (pv.unpaidOccupation?.length) console.log(`  WARNING: occupation fee unpaid at ${pv.unpaidOccupation.join(', ')}`);
      return;
    }
    case 'economy':
      msg = await command('SUBMIT_DOMESTIC_ORDERS', economyOrders(o), v);
      break;
    case 'army': {
      const assignments: Record<string, unknown> = {};
      for (const [k, val] of Object.entries(o)) {
        const id = k.toUpperCase();
        const x = val.toLowerCase();
        assignments[id] = x === 'hold' ? 'HOLD' : x === 'withdraw' ? 'WITHDRAW' : x.startsWith('attack:') ? { attack: x.slice(7).toUpperCase() } : val;
      }
      msg = await command('SUBMIT_MILITARY_ORDERS', { assignments }, v);
      break;
    }
    case 'build': {
      const builds: Record<string, number> = {};
      for (const k of ['farm', 'mine', 'well', 'factory', 'merchant', 'group']) if (o[k]) builds[k] = Number(o[k]);
      const restorations = o['restore'] ? o['restore'].split(',').map((h) => h.toUpperCase()) : [];
      msg = await command('SUBMIT_INVESTMENT_ORDERS', { builds, restorations }, v);
      break;
    }
    case 'ready':
    case 'unready': {
      const openTrades = v.projection.me!.trades.filter((t) => t.round === v.projection.round && t.status === 'PROPOSED');
      if (cmd === 'ready' && stage === 'NEGOTIATE' && openTrades.length && rest[0] !== 'anyway') {
        return console.log(`${openTrades.length} trade proposal(s) are still open (${openTrades.map((t) => t.id).join(', ')}). Open proposals expire when the phase ends. Use \`ready anyway\` if that's fine.`);
      }
      const r = await post('/api/ready', { ready: cmd === 'ready', round: v.projection.round, phase: v.projection.phase });
      log({ round: v.projection.round, stage, kind: cmd, ok: r['ok'], message: r['message'] ?? null });
      msg = r['ok'] ? (cmd === 'ready' ? 'OK: you are ready. Use `wait` until the phase changes or someone talks to you.' : 'OK: not ready.') : `REFUSED: ${String(r['message'])}`;
      break;
    }
    case 'close': {
      const r = await post('/api/close-phase', { round: v.projection.round, phase: v.projection.phase });
      log({ round: v.projection.round, stage, kind: 'close', ok: r['ok'], message: r['message'] ?? null });
      msg = r['ok'] ? 'OK: you closed the phase.' : `REFUSED: ${String(r['message'])}`;
      break;
    }
    case 'extend': {
      const r = await post('/api/extend', { round: v.projection.round, phase: v.projection.phase });
      log({ round: v.projection.round, stage, kind: 'extend', ok: r['ok'] });
      msg = r['ok'] ? 'OK: 30 seconds added.' : `REFUSED: ${String(r['message'])}`;
      break;
    }
    default:
      return console.log(`Unknown command "${cmd}".\n\n${HELP}`);
  }
  console.log(msg);
  if (msg.startsWith('OK') && !['ready', 'unready', 'extend', 'close'].includes(cmd)) {
    const after = await view();
    const trades = after.projection.me!.trades.filter((t) => t.round === after.projection.round);
    if (trades.length && ['propose', 'accept', 'decline', 'withdraw', 'cancelvote'].includes(cmd)) for (const t of trades) console.log(tradeLine(t, after.projection.round));
    if (cmd === 'bid' || cmd === 'unbid') console.log(`Your bids: ${after.projection.me!.harborRequests.filter((q) => q.round === after.projection.round).map((q) => `${q.harbor} ${q.tier} ${q.amount} [${q.status}]`).join('; ') || 'none'}`);
  }
}

main().catch((e) => {
  log({ kind: 'error', cmd, message: String((e as Error).message) });
  console.log(`ERROR: ${(e as Error).message}`);
  process.exit(1);
});
