/** Facilitator console: full state, phase control, pause, clock, seats, ledger, rejections, journal, export. */
import { setScenario } from '../scenario/active.js';
import { useState } from 'react';
import type { Game, NationId } from '../engine/types.js';
import type { RoomView } from '../server/protocol.js';
import { api, type CommandOutcome, type Session } from './api.js';
import { Board } from './Board.js';
import { STAGE_LABEL, StageTrack } from './Flow.js';
import { FacilitatorWhatNow, HowToPlayButton } from './Guide.js';
import { FinalTab, News } from './SeatView.js';
import { ActionButton, ClockFace, useShownRules, harborName, HARBORS, NationChip, NATIONS, Notice, Panel, PHASE_LABEL, PhaseTrack, SHORT, StockLine } from './ui.js';

type Send = (type: 'ADVANCE_PHASE', payload?: unknown) => Promise<CommandOutcome>;

const NEXT_LABEL: Record<string, string> = {
  BRIEFING: 'Open Diplomacy',
  DIPLOMACY: 'Close Diplomacy: settle trades and harbor bids',
  DOMESTIC: 'Close Domestic: run factories and pay upkeep',
  ORDERS: 'Close Orders: pay and resolve',
  RESOLUTION: 'Next round',
  FINAL: 'Campaign over',
};

/** Seated nations that have not submitted. Nations nobody is playing always take the B12 default, so they are not listed. */
function missing(game: Game, kind: 'domestic' | 'military' | 'investment', submitted: NationId[], seated: NationId[]) {
  return NATIONS.filter((n) => seated.includes(n) && !submitted.includes(n) && (kind !== 'military' || game.nations[n].groups.some((g) => g.upkeepPaidRound === game.round)));
}

export function FacilitatorView({ session, view, send, serverNow, offline, onLeave }: { session: Extract<Session, { kind: 'facilitator' }>; view: RoomView; send: Send; serverNow: () => number; offline: boolean; onLeave: () => void }) {
  const p = view.projection;
  setScenario(p.scenarioVersion); // the numbers below follow this game's ruleset
  useShownRules(p.scenarioVersion);
  const g = p.facilitator!.game;
  const sub = p.facilitator!.submissions;
  const admin = view.admin!;
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [inspect, setInspect] = useState<NationId>('IRON');
  const post = (path: string, body: unknown) => api(path, session.token, body).catch((e: Error) => setMsg({ kind: 'err', text: e.message }));
  const flow = view.flow;
  const FLOW_NEXT: Record<string, string> = {
    LOBBY: 'Start the game',
    NEGOTIATE: 'Close Negotiate: settle trades and harbor bids',
    ORDERS: 'Close Orders: run economies, pay builds, resolve attacks',
    RESULTS: p.round >= 5 ? 'Reveal final scores' : 'Start the next round',
  };
  const label = flow ? (FLOW_NEXT[flow.stage] ?? 'Campaign over') : p.round === 5 && p.phase === 'RESOLUTION' ? 'Reveal final scores' : NEXT_LABEL[p.phase]!;

  const seated = view.seats.filter((s) => s.claimed).map((s) => s.nation);
  const waiting: string[] = [];
  if (p.phase === 'DOMESTIC') {
    const m = missing(g, 'domestic', sub.domestic, seated);
    if (m.length) waiting.push(`Domestic orders missing: ${m.map((n) => SHORT[n]).join(', ')}. They will run as many factories as inputs allow and sell no grain (B12).`);
  }
  if (p.phase === 'ORDERS') {
    const m = missing(g, 'military', sub.military, seated);
    const i = missing(g, 'investment', sub.investment, seated);
    if (m.length) waiting.push(`Military orders missing: ${m.map((n) => SHORT[n]).join(', ')}. Their groups hold (B12).`);
    if (i.length) waiting.push(`Investment orders missing: ${i.map((n) => SHORT[n]).join(', ')}. They build nothing (B12).`);
  }
  if (p.phase === 'DIPLOMACY') {
    const open = g.trades.filter((t) => t.round === g.round && t.status === 'PROPOSED');
    if (open.length) waiting.push(`${open.length} trade proposal${open.length > 1 ? 's are' : ' is'} still unlocked and will expire.`);
  }
  const offlineSeats = view.seats.filter((s) => s.claimed && !s.connected).map((s) => SHORT[s.nation]);

  const advance = async () => {
    setConfirming(false);
    const r = await send('ADVANCE_PHASE');
    setMsg(r.accepted ? { kind: 'ok', text: 'Phase advanced.' } : { kind: 'err', text: r.message ?? r.code ?? 'Rejected' });
  };
  // v0.2: the room's own checks replace the five-phase submission list.
  if (flow) {
    waiting.length = 0;
    const notReady = seated.filter((x) => !flow.ready.includes(x));
    if (flow.stage !== 'LOBBY' && flow.stage !== 'FINAL' && notReady.length) waiting.push(`Not ready yet: ${notReady.map((x) => SHORT[x]).join(', ')}.`);
    if (flow.stage === 'NEGOTIATE') {
      const open = g.trades.filter((t) => t.round === g.round && t.status === 'PROPOSED');
      if (open.length) waiting.push(`${open.length} trade proposal${open.length > 1 ? 's are' : ' is'} still unanswered and will expire.`);
    }
  }

  const exportLog = async () => {
    const r = await api<{ fixture: unknown; stateHash: string; round: number; phase: string }>('/api/facilitator/export', session.token);
    const blob = new Blob([JSON.stringify({ ...r.fixture as object, stateHash: r.stateHash, exportedAt: new Date().toISOString() }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `meridian-room-${admin.roomCode}-r${r.round}-${r.phase.toLowerCase()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const rejections = g.events.filter((e) => e.type === 'COMMAND_REJECTED').slice(-12).reverse();
  const n = g.nations[inspect];
  const [journalFilter, setJournalFilter] = useState('');
  const journal = g.events.filter((e) => !journalFilter || e.type.includes(journalFilter.toUpperCase()) || JSON.stringify(e.data).toUpperCase().includes(journalFilter.toUpperCase())).slice(-60).reverse();

  return (
    <div className="app facilitator">
      <header className="topbar">
        <div className="brand">
          <span className="crest fac" />
          <div>
            <h1>Facilitator</h1>
            <small>
              Room <b>{admin.roomCode}</b> · players join at{' '}
              <span title={admin.joinUrls.length > 1 ? `Also: ${admin.joinUrls.slice(1).join(', ')}` : undefined}>{admin.joinUrls[0] ?? location.origin}</span>
            </small>
          </div>
        </div>
        {flow ? <StageTrack round={p.round} stage={flow.stage} /> : <PhaseTrack round={p.round} phase={p.phase} />}
        <ClockFace clock={view.clock} serverNow={serverNow} />
        <div className="seatmeta">
          <HowToPlayButton rules={p.scenarioVersion} />
          <button className="btn ghost small" onClick={onLeave}>
            Sign out
          </button>
        </div>
      </header>
      {offline && <div className="banner err">Connection to the room server lost. Retrying…</div>}
      {view.paused && <div className="banner warn">Paused: players cannot act.</div>}

      <main className="layout">
        <div className="col-left">
          <Panel title={`${flow ? STAGE_LABEL[flow.stage] : PHASE_LABEL[p.phase]} · round ${p.round}`} className="control">
            {flow ? (
              <div className="facilitator-script">
                <p>
                  <b>Rules {flow.rules}.</b> Players move through Negotiate, Orders and Results. Each phase ends when every seated player presses Ready, or when anyone closes it after the clock reaches 0:00. Each player can add 30 seconds once per phase. You can close a phase early, pause, or add time at any point.
                </p>
                {flow.stage === 'LOBBY' && <p>When everyone has joined, press Start the game. {flow.botsEnabled ? 'Empty seats are played by the computer.' : 'Empty seats stay empty.'}</p>}
              </div>
            ) : (
              <FacilitatorWhatNow phase={p.phase} />
            )}
            {waiting.map((w) => (
              <Notice key={w} kind="warn">
                {w}
              </Notice>
            ))}
            {offlineSeats.length > 0 && p.phase !== 'FINAL' && <Notice kind="info">Not connected: {offlineSeats.join(', ')}. Pause if someone has dropped out.</Notice>}
            <div className="control-row">
              {p.phase !== 'FINAL' &&
                (confirming ? (
                  <>
                    <ActionButton onClick={advance}>Confirm: {label}</ActionButton>
                    <button className="btn ghost" onClick={() => setConfirming(false)}>
                      Not yet
                    </button>
                  </>
                ) : (
                  <ActionButton onClick={async () => (waiting.length ? setConfirming(true) : advance())}>{label} →</ActionButton>
                ))}
              <ActionButton kind="ghost" onClick={() => post('/api/facilitator/pause', { paused: !view.paused })}>
                {view.paused ? 'Resume play' : 'Pause play'}
              </ActionButton>
            </div>
            <div className="control-row">
              <span className="muted">{flow ? 'Timer (starts by itself each phase):' : 'Timer (display only; you close each phase):'}</span>
              <ActionButton kind="ghost" onClick={() => post('/api/facilitator/clock', { action: view.clock.running ? 'stop' : 'start' })}>
                {view.clock.running ? 'Stop' : 'Start'}
              </ActionButton>
              <ActionButton kind="ghost" onClick={() => post('/api/facilitator/clock', { action: 'add', seconds: 30 })}>
                +30s
              </ActionButton>
              <ActionButton kind="ghost" onClick={() => post('/api/facilitator/clock', { action: 'reset' })}>
                Reset
              </ActionButton>
            </div>
            {flow && (
              <div className="control-row">
                <label>
                  <input type="checkbox" checked={flow.botsEnabled} onChange={(e) => post('/api/facilitator/bots', { enabled: e.target.checked })} /> Computer players take empty seats
                </label>
                {flow.stage !== 'LOBBY' && flow.stage !== 'FINAL' && <span className="muted small">Ready: {flow.ready.map((x) => SHORT[x]).join(', ') || 'nobody yet'}</span>}
              </div>
            )}
            {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
          </Panel>
          <Panel title="The board (public view)">
            <Board p={p} />
          </Panel>
          {p.final ? <FinalTab p={p} /> : <News p={{ ...p, events: p.events.filter((e) => e.visibility.scope === 'PUBLIC') }} />}
        </div>

        <div className="col-right">
          <Panel title="Seats">
            <table className="grid compact">
              <thead>
                <tr>
                  <th>Nation</th>
                  <th>Seat</th>
                  <th>Rejoin code</th>
                  <th>This phase</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {view.seats.map((s) => {
                  const done = flow
                    ? s.bot
                      ? 'ready'
                      : flow.ready.includes(s.nation)
                        ? 'ready'
                        : s.claimed
                          ? '…'
                          : ''
                    : p.phase === 'DOMESTIC' ? sub.domestic.includes(s.nation) : p.phase === 'ORDERS' ? `${sub.military.includes(s.nation) ? 'M✓' : 'M…'} ${sub.investment.includes(s.nation) ? 'I✓' : 'I…'}` : '';
                  return (
                    <tr key={s.nation}>
                      <td>
                        <NationChip n={s.nation} short />
                      </td>
                      <td>{s.claimed ? <span className={s.connected ? 'ok' : 'err'}>{s.connected ? '● online' : '○ away'}</span> : s.bot ? <span className="muted">computer</span> : <span className="muted">open</span>}</td>
                      <td>
                        <code>{admin.rejoinCodes[s.nation] ?? '–'}</code>
                      </td>
                      <td>{done === true ? '✓' : done === false ? '…' : done}</td>
                      <td>
                        {s.claimed && (
                          <ActionButton
                            kind="ghost"
                            onClick={async () => {
                              if (confirm(`Free the ${SHORT[s.nation]} seat? Its current tab loses control and anyone with the room code can take it.`)) await post('/api/facilitator/release-seat', { nation: s.nation });
                            }}
                          >
                            Free seat
                          </ActionButton>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="muted small">If a player loses their seat (closed tab, new device), give them the rejoin code for their nation. They choose "I already have a seat" and type it in.</p>
          </Panel>

          <Panel
            title="Ledger inspector"
            aside={
              <select value={inspect} onChange={(e) => setInspect(e.target.value as NationId)}>
                {NATIONS.map((x) => (
                  <option key={x} value={x}>
                    {SHORT[x]}
                  </option>
                ))}
              </select>
            }
          >
            <ul className="facts">
              <li>
                Stores: <StockLine s={n.inventory} />
              </li>
              <li>
                Shipping {n.shipping.used}/{n.shipping.capacity} used · assets: {n.assets.farm} farms, {n.assets.mine} mines, {n.assets.well} wells, {n.assets.factory} factories, {n.assets.merchant} merchants
              </li>
              <li>Groups: {n.groups.map((x) => `${x.id}@${x.location === 'HOME' ? 'home' : harborName(x.location)}${x.upkeepPaidRound === g.round ? '' : ['ORDERS', 'RESOLUTION', 'FINAL'].includes(g.phase) ? ' (unpaid)' : ' (upkeep due)'}`).join(', ') || 'none'}</li>
              <li>
                Round start <StockLine s={n.ledger.start} /> · trade net {n.ledger.tradeNetCapital} · food {n.ledger.foodRevenue} · factories {n.ledger.factoriesRun} → {n.ledger.factoryRevenue} · upkeep {n.ledger.upkeepPaid} · occupation {n.ledger.occupationPaid}
              </li>
              <li>Objective: {n.objective}</li>
              <li>
                Orders: domestic {g.domesticOrders[inspect] ? JSON.stringify(g.domesticOrders[inspect]) : '—'}; military {g.militaryOrders[inspect] ? JSON.stringify(g.militaryOrders[inspect]!.assignments) : '—'}; investment {g.investmentOrders[inspect] ? JSON.stringify(g.investmentOrders[inspect]) : '—'}
              </li>
              <li>Standing harbor requests: {g.harborRequests.filter((q) => q.nation === inspect && q.status === 'STANDING').map((q) => `${q.harbor} ${q.tier} ${q.amount}`).join(', ') || 'none'}</li>
            </ul>
            {g.history.length > 0 && (
              <table className="grid compact">
                <thead>
                  <tr>
                    <th>Rd</th>
                    <th>End stores</th>
                    <th>Util.</th>
                    <th>Net</th>
                    {HARBORS.map((h) => (
                      <th key={h}>{harborName(h).slice(0, 3)}</th>
                    ))}
                    <th>Groups paid</th>
                  </tr>
                </thead>
                <tbody>
                  {g.history.map((h) => {
                    const r = h.nations[inspect];
                    return (
                      <tr key={h.round}>
                        <td>{h.round}</td>
                        <td>
                          <StockLine s={r.endStock} />
                        </td>
                        <td>{r.utilization}</td>
                        <td>{r.netOperatingIncome}</td>
                        {HARBORS.map((hb) => (
                          <td key={hb}>{r.harborPoints[hb]}</td>
                        ))}
                        <td>
                          {r.groupsPaid}/{r.groupsTotal}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </Panel>

          <Panel title="Rejected actions" aside={<small className="muted">latest first</small>}>
            {rejections.length === 0 ? (
              <p className="muted">None.</p>
            ) : (
              <ul className="log">
                {rejections.map((e) => (
                  <li key={e.seq}>
                    <small>
                      R{e.round} {e.phase.toLowerCase()} · {String(e.data['actor'])}
                    </small>{' '}
                    {String(e.data['type'])}: <b>{String(e.data['code'])}</b> {String(e.data['message'])}
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="Debug and export" aside={<small className="muted">{admin.commandCount} commands</small>}>
            <p className="small">
              State fingerprint <code className="hash">{admin.stateHash}</code>
            </p>
            <p className="small muted">The export is a replay fixture. `npm run replay -- &lt;file&gt;` rebuilds this exact state and prints the same fingerprint.</p>
            <ActionButton kind="ghost" onClick={exportLog}>
              Download command log
            </ActionButton>
          </Panel>

          <Panel title="Full journal" aside={<input placeholder="filter" value={journalFilter} onChange={(e) => setJournalFilter(e.target.value)} />}>
            <ul className="log journal">
              {journal.map((e) => (
                <li key={e.seq}>
                  <small>
                    #{e.seq} R{e.round} {e.phase.slice(0, 3)} {e.visibility.scope === 'PRIVATE' ? `→${e.visibility.to.map((x) => SHORT[x]).join('/')}` : e.visibility.scope === 'FACILITATOR' ? '(facilitator)' : ''}
                  </small>{' '}
                  <b>{e.type}</b> {e.headline ?? ''}
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </main>
    </div>
  );
}
