/** A player's private seat: own nation panel and phase actions. Shows only what the server sent this seat. */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { DomesticPreview, OwnNationView, Projection } from '../engine/projection.js';
import type { BuildKind, DomesticOrders, FeePayer, GameEvent, GroupAssignment, HarborId, MilitaryOrders, NationId, PaymentToken, Stock, Tier, Trade } from '../engine/types.js';
import type { RoomView, SeatFlow } from '../server/protocol.js';
import { BUILD_KINDS, TIERS } from '../scenario/meridian-strait.v0_1.js';
import { S, setScenario } from '../scenario/active.js';
import { rulesFor } from '../scenario/rulesets.js';
import { api, type CommandOutcome, type Session } from './api.js';
import { Board } from './Board.js';
import { DraftBaseline, matching, schedule, type Keyed } from './drafts.js';
import { feeTransfers, goodsUnits } from '../engine/util.js';
import { FlowBar, FlowWhatNow, harborWindow, OutlookPanel, StageTrack } from './Flow.js';
import { HowToPlay, HowToPlayButton, WhatNow } from './Guide.js';
import { StoryPanels } from './Story.js';
import { FirstMovesPanel, FlagMoment, RewindControl } from './Solo.js';
import { BoardMap } from './BoardMap.js';
import { Atlas } from './Atlas.js';
import { AnalystPanel } from './Analyst.js';
import { Newspaper } from './Newspaper.js';
import { Receipt, signed, useConfirmedChanges } from './Delivery.js';
import {
  ActionButton, addStock, ClockFace, COLOR, harborName, HARBORS, NationChip, NATIONS, nationName, Notice, Panel, PHASE_LABEL, PhaseTrack,
  RES_GLYPH, RES_LABEL, SHORT, Stepper, STOCK_KEYS, StockLine, TIER_LABEL, useShownRules,
} from './ui.js';

type Send = (type: Parameters<ReturnType<typeof import('./api.js').useRoom>['send']>[0], payload?: unknown) => Promise<CommandOutcome>;
type Tab = 'nation' | 'trade' | 'harbors' | 'domestic' | 'orders' | 'final';

const ZERO: Stock = { capital: 0, grain: 0, iron: 0, fuel: 0 };
const TAB_FOR_PHASE: Record<string, Tab> = { BRIEFING: 'nation', DIPLOMACY: 'trade', DOMESTIC: 'domestic', ORDERS: 'orders', RESOLUTION: 'nation', FINAL: 'final' };
/** v0.2: the Orders phase covers the engine's DOMESTIC step, so its tab opens then. */
const FLOW_TAB_FOR_PHASE: Record<string, Tab> = { BRIEFING: 'nation', DIPLOMACY: 'trade', DOMESTIC: 'orders', ORDERS: 'orders', RESOLUTION: 'nation', FINAL: 'final' };

function useOutcome() {
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const show = (r: CommandOutcome, okText: string) => setMsg(r.accepted ? { kind: 'ok', text: okText } : { kind: 'err', text: r.message ?? r.code ?? 'Rejected' });
  return { msg, show, clear: () => setMsg(null) };
}

/** One line on what the current stage is for, shown under the stage track. */
const OBJECTIVE: Record<string, string> = {
  LOBBY: 'Waiting for the game to start',
  NEGOTIATE: 'Trade, and bid for harbor rights',
  ORDERS: 'Run factories, build, move your army',
  RESULTS: 'See what happened, then go on',
  FINAL: 'The game is over',
};

type Win = 'guide' | 'position' | 'analyst' | 'news' | 'nation' | 'trade' | 'harbors' | 'orders' | 'final';

export function SeatView({ session, view, send, serverNow, offline, onLeave }: { session: Extract<Session, { kind: 'seat' }>; view: RoomView; send: Send; serverNow: () => number; offline: boolean; onLeave: () => void }) {
  const p = view.projection;
  setScenario(p.scenarioVersion); // the numbers below follow this game's ruleset
  useShownRules(p.scenarioVersion);
  const me = p.me!;
  const flow = view.flow;
  const solo = !!flow?.solo;
  const tabFor = (ph: string) => (flow ? FLOW_TAB_FOR_PHASE : TAB_FOR_PHASE)[ph] ?? 'nation';
  const [tab, setTab] = useState<Tab>(tabFor(p.phase));
  useEffect(() => setTab(tabFor(p.phase)), [p.phase, p.round]);
  // Links in the instructions open a tab and bring it into view (on a phone the tabs sit below the instructions).
  const tabsRef = useRef<HTMLElement>(null);
  const goTo = (t: Tab) => {
    setTab(t);
    setWin(t as Win);
    requestAnimationFrame(() => {
      const nav = tabsRef.current;
      if (!nav) return;
      const top = nav.getBoundingClientRect().top;
      // Only scroll when the tabs are out of sight (always on a phone; rarely on a wide screen).
      if (top < 0 || top > window.innerHeight * 0.6) nav.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };
  const [showCode, setShowCode] = useState(false);
  // Full-screen game: which floating window is open on the left, and whether the map's selection card shows.
  const [win, setWin] = useState<Win | null>('guide');
  const [mapCard, setMapCard] = useState(false);
  // The round newspaper opens by itself once at the start of each round (the Negotiate stage).
  const [paperOpen, setPaperOpen] = useState(false);
  useEffect(() => {
    if (p.phase !== 'DIPLOMACY') return;
    const key = `meridian.paper.${session.token}`;
    if (Number(localStorage.getItem(key) ?? 0) >= p.round) return;
    localStorage.setItem(key, String(p.round));
    setPaperOpen(true);
  }, [p.round, p.phase, session.token]);
  useEffect(() => setWin((w) => (w === null || w === 'guide' ? 'guide' : w)), [p.phase, p.round]);
  const [helpOpen, setHelpOpen] = useState(false);
  // The bar's real height (it wraps on small screens): windows and the dock sit just below it.
  const hudRef = useRef<HTMLElement>(null);
  const [hudH, setHudH] = useState(60);
  useEffect(() => {
    const el = hudRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setHudH(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  });
  // Count changes the engine confirmed (never drafts): shown beside the HUD counts, plus a receipt after delivery.
  const changes = useConfirmedChanges(p.events, me.id);
  // Keyboard: a window's title takes focus when it opens; closing it returns focus to the icon that opened it.
  const launchers = useRef<Partial<Record<Win, HTMLButtonElement | null>>>({});
  const winTitle = useRef<HTMLElement>(null);
  const lastWin = useRef<Win | null>(null);
  const firstFocus = useRef(true);
  useEffect(() => {
    if (win) {
      if (!firstFocus.current) winTitle.current?.focus();
      lastWin.current = win;
    } else if (lastWin.current) {
      launchers.current[lastWin.current]?.focus();
    }
    firstFocus.current = false;
  }, [win]);
  // A click on a nation on the board opens the trade form with that nation chosen.
  const [tradeWith, setTradeWith] = useState<{ n: NationId; at: number } | null>(null);
  const [boardView, setBoardViewState] = useState<'atlas' | 'classic'>(() => (localStorage.getItem('meridian.board') === 'classic' ? 'classic' : 'atlas'));
  const setBoardView = (v: 'atlas' | 'classic') => {
    setBoardViewState(v);
    localStorage.setItem('meridian.board', v);
  };
  // Esc closes the topmost thing: the newspaper, then the open window, then the map card; only then does the map go up a level.
  const fullScreen = !!flow && boardView === 'atlas';
  useEffect(() => {
    if (!fullScreen) return;
    const k = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || helpOpen) return;
      const close = paperOpen ? () => setPaperOpen(false) : win ? () => setWin(null) : mapCard ? () => setMapCard(false) : null;
      if (!close) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      close();
    };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, [fullScreen, paperOpen, win, mapCard, helpOpen]);
  // Unsaved Orders-phase changes, so Ready and Close can offer to save them first.
  const [ordersDirty, setOrdersDirty] = useState(false);
  const saveOrdersRef = useRef<(() => Promise<boolean>) | null>(null);
  const registerOrders = (dirty: boolean, save: () => Promise<boolean>) => {
    saveOrdersRef.current = save;
    setOrdersDirty(dirty);
  };
  // Nations someone (a person, or in v0.2 the computer) is playing.
  const seated = view.seats.filter((x) => x.claimed || x.bot).map((x) => x.nation);
  const bots = view.seats.filter((x) => x.bot).map((x) => x.nation);

  const tabs: [Tab, string, boolean][] = [
    ['nation', 'Nation', true],
    ['trade', 'Trade', true],
    ['harbors', 'Harbors', true],
    ['domestic', 'Domestic', !flow],
    ['orders', 'Orders', true],
    ['final', 'Final scores', p.phase === 'FINAL'],
  ];
  const active = (t: Tab) =>
    t === 'trade' || t === 'harbors' ? p.phase === 'DIPLOMACY' : t === 'domestic' ? p.phase === 'DOMESTIC' : t === 'orders' ? p.phase === (flow ? 'DOMESTIC' : 'ORDERS') : false;

  if (flow && boardView === 'atlas') {
    const tradeWithFn = (n: NationId) => {
      setTradeWith({ n, at: Date.now() });
      goTo('trade');
    };
    const dock: [Win, string, string, boolean][] = [
      ['guide', '✦', 'What now', true],
      ['position', '◎', 'Position', true],
      ['nation', '⚑', 'Nation', true],
      ['trade', '⇄', 'Trade', true],
      ['harbors', '⚓', 'Harbors', true],
      ['orders', '✎', 'Orders', true],
      ['analyst', '?', 'Analyst', solo && p.phase !== 'FINAL'],
      ['news', '☷', 'News', true],
      ['final', '★', 'Scores', p.phase === 'FINAL'],
    ];
    const live = (w: Win) => (w === 'trade' || w === 'harbors' || w === 'orders' || w === 'nation' ? active(w) : false);
    const title = dock.find(([w]) => w === win)?.[2] ?? '';
    // Offers waiting for this player's answer, and Orders changes not yet saved: the bar counts both.
    const waitingTrades = me.trades.filter((t) => t.round === p.round && t.status === 'PROPOSED' && t.requiredApprovers.includes(me.id) && !t.approvals.includes(me.id)).length;
    const unsavedOrders = ordersDirty && p.phase === 'DOMESTIC';
    const alerts = waitingTrades + (unsavedOrders ? 1 : 0);
    const badge = (w: Win) => (w === 'trade' ? waitingTrades : w === 'orders' && unsavedOrders ? 1 : 0);
    const inv = me.inventory;
    const power = me.outlook?.provisional?.total ?? me.outlook?.final?.total ?? null;
    return (
      <div className="app seat game" style={{ ['--me' as string]: COLOR[me.id], ['--hud-h' as string]: `${hudH}px` }}>
        <Atlas p={p} me={me} queuedMilitary={view.seatFlow?.queued.military ?? null} send={send as never} goTo={goTo} tradeWith={tradeWithFn} fullscreen panelOpen={mapCard} onPanel={setMapCard} />
        <header className="hud" ref={hudRef}>
          <div className="hud-brand">
            <span className="crest" />
            <b>{me.name}</b>
          </div>
          <div className="hud-stage">
            <StageTrack round={p.round} stage={flow.stage} />
            <small className="hud-objective">{OBJECTIVE[flow.stage]}</small>
          </div>
          <ul className="hud-stock" aria-label="Your stock">
            {(['capital', 'grain', 'iron', 'fuel'] as const).map((k) => (
              <li key={k} className={`res-${k}`} title={`${RES_LABEL[k]} you hold`}>
                {RES_GLYPH[k]} <b>{inv[k]}</b> <small>{RES_LABEL[k]}</small>
                {changes.flash && changes.flash.delta[k] !== 0 && (
                  <span key={changes.flash.at} className={`hud-delta ${changes.flash.delta[k] > 0 ? 'up' : 'down'}`} aria-hidden="true">
                    {signed(changes.flash.delta[k])}
                  </span>
                )}
              </li>
            ))}
            <li title="Task groups">
              ⚔ <b>{me.groups.length}</b> <small>groups</small>
            </li>
            {power !== null && (
              <li title="National Power if scored now">
                ◎ <b>{Math.round(power)}</b> <small>power</small>
              </li>
            )}
          </ul>
          {alerts > 0 && (
            <button className="hud-alert" onClick={() => setWin(waitingTrades ? 'trade' : 'orders')} aria-label={`${alerts} thing${alerts === 1 ? '' : 's'} need you`}>
              <b>{alerts}</b> need{alerts === 1 ? 's' : ''} you
              <small>{waitingTrades ? `${waitingTrades} offer${waitingTrades === 1 ? '' : 's'} to answer` : 'unsaved orders'}</small>
            </button>
          )}
          <div className="hud-flow">
            <FlowBar view={view} token={session.token} serverNow={serverNow} me={me.id} unsaved={ordersDirty && p.phase === 'DOMESTIC' ? () => saveOrdersRef.current?.() ?? Promise.resolve(true) : null} />
          </div>
          <div className="hud-menu">
            <button className="btn ghost small" onClick={() => setHelpOpen(true)}>
              How to play
            </button>
            {solo && <FlagMoment token={session.token} />}
            {solo && p.phase !== 'FINAL' && <RewindControl token={session.token} unsaved={ordersDirty && p.phase === 'DOMESTIC'} />}
            <button className="btn ghost small" title="The older board with panels below it" onClick={() => setBoardView('classic')}>
              Strait board
            </button>
            {solo ? (
              <button className="btn ghost small" title="Your game is saved. Continue it from the home screen." onClick={onLeave}>
                Home
              </button>
            ) : (
              <>
                <button className="btn ghost small" onClick={() => setShowCode((x) => !x)}>
                  {showCode ? session.rejoinCode : 'Rejoin code'}
                </button>
                <button className="btn ghost small" onClick={() => confirm('Leave this seat on this tab? You can come back with your rejoin code.') && onLeave()}>
                  Leave
                </button>
              </>
            )}
          </div>
        </header>
        {paperOpen && <Newspaper p={p} onClose={() => setPaperOpen(false)} />}
        {changes.receipt && !paperOpen && <Receipt r={changes.receipt} onClose={changes.closeReceipt} />}
        <div className="sr-only" aria-live="polite">
          {changes.announce}
        </div>
        {(view.paused || offline) && <div className={`banner toast ${offline ? 'err' : 'warn'}`}>{offline ? 'Connection lost. Retrying…' : 'The facilitator has paused the game. Actions are on hold.'}</div>}
        <nav className="dock" aria-label="Panels">
          {dock
            .filter(([, , , show]) => show)
            .map(([w, icon, label]) => (
              <button
                key={w}
                ref={(el) => {
                  launchers.current[w] = el;
                }}
                className={`dock-btn ${win === w ? 'on' : ''} ${live(w) ? 'live' : ''}`}
                title={label}
                aria-label={badge(w) ? `${label}, ${w === 'trade' ? `${badge(w)} waiting for you` : 'unsaved changes'}` : label}
                aria-pressed={win === w}
                onClick={() => setWin(win === w ? null : w)}
              >
                <span className="dock-icon" aria-hidden="true">
                  {icon}
                </span>
                <span className="dock-label">{label}</span>
                {badge(w) > 0 && (
                  <span className="dock-badge" aria-hidden="true">
                    {w === 'trade' ? badge(w) : '!'}
                  </span>
                )}
              </button>
            ))}
          <button className="dock-btn" title="How to play" aria-label="Help: how to play" onClick={() => setHelpOpen(true)}>
            <span className="dock-icon" aria-hidden="true">
              ⓘ
            </span>
            <span className="dock-label">Help</span>
          </button>
        </nav>
        {helpOpen && <HowToPlay rules={p.scenarioVersion} onClose={() => setHelpOpen(false)} />}
        <section className="window win-left" hidden={!win} aria-labelledby="win-left-title">
          <header className="window-head">
            <b id="win-left-title" className="window-title" tabIndex={-1} ref={winTitle}>
              {title}
            </b>
            <button className="win-x" aria-label="Close" onClick={() => setWin(null)}>
              ✕
            </button>
          </header>
          <div className="window-body">
            {win === 'guide' && (
              <>
                <FlowWhatNow view={view} me={me} goTo={goTo} />
                {p.phase === 'DIPLOMACY' && <FirstMovesPanel p={p} goTo={goTo} />}
                {solo && p.phase === 'FINAL' && (
                  <div className="banner ok play-again">
                    <span>The game is over. Open Scores for your result.</span>
                    <span className="play-again-actions">
                      <RewindControl token={session.token} unsaved={false} label="↺ Replay from a round" />
                      <button className="btn primary small" onClick={onLeave}>
                        Play again
                      </button>
                    </span>
                  </div>
                )}
              </>
            )}
            {win === 'position' && <OutlookPanel me={me} round={p.round} over={p.phase === 'FINAL'} />}
            {win === 'analyst' && <AnalystPanel p={p} resultsStage={flow.stage === 'RESULTS'} />}
            {win === 'news' && (
              <>
                <button className="btn small" onClick={() => setPaperOpen(true)}>
                  📰 Read this round's paper
                </button>
                <News p={p} />
              </>
            )}
            {win === 'nation' && <NationTab p={p} me={me} />}
            {win === 'trade' && <TradeTab p={p} me={me} send={send} seated={seated} bots={bots} preset={tradeWith} />}
            {win === 'harbors' && <HarborsTab p={p} me={me} send={send} />}
            {win === 'final' && p.final && <FinalTab p={p} me={me.id} />}
            {/* Orders stay mounted so a half-made plan survives looking at another window. */}
            <div style={{ display: win === 'orders' ? undefined : 'none' }}>
              <OrdersStage key={`${p.round}-${p.phase}`} p={p} me={me} send={send} token={session.token} seatFlow={view.seatFlow} register={registerOrders} />
            </div>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="app seat" style={{ ['--me' as string]: COLOR[me.id] }}>
      <header className="topbar">
        <div className="brand">
          <span className="crest" />
          <div>
            <h1>{me.name}</h1>
            <small>Meridian Strait · private seat</small>
          </div>
        </div>
        {flow ? <StageTrack round={p.round} stage={flow.stage} /> : <PhaseTrack round={p.round} phase={p.phase} />}
        {!flow && <ClockFace clock={view.clock} serverNow={serverNow} />}
        <div className="seatmeta">
          {flow && boardView === 'classic' && (
            <button className="btn primary small" onClick={() => setBoardView('atlas')}>
              Full-screen map
            </button>
          )}
          <HowToPlayButton rules={p.scenarioVersion} />
          {solo ? (
            <>
              <FlagMoment token={session.token} />
              {p.phase !== 'FINAL' && <RewindControl token={session.token} unsaved={ordersDirty && p.phase === 'DOMESTIC'} />}
              <button className="btn ghost small" title="Your game is saved. Continue it from the home screen." onClick={onLeave}>
                Home
              </button>
            </>
          ) : (
            <>
              <button className="btn ghost small" onClick={() => setShowCode((s) => !s)}>
                {showCode ? session.rejoinCode : 'Rejoin code'}
              </button>
              <button
                className="btn ghost small"
                onClick={() => {
                  if (confirm('Leave this seat on this tab? You can come back with your rejoin code.')) onLeave();
                }}
              >
                Leave
              </button>
            </>
          )}
        </div>
      </header>
      {solo && p.phase === 'FINAL' && (
        <div className="banner ok play-again">
          <span>The game is over. Your result and the story of the game are below.</span>
          <span className="play-again-actions">
            <RewindControl token={session.token} unsaved={false} label="↺ Replay from a round" />
            <button className="btn primary small" onClick={onLeave}>
              Play again
            </button>
          </span>
        </div>
      )}
      {view.paused && <div className="banner warn">The facilitator has paused the game. Actions are on hold.</div>}
      {offline && <div className="banner err">Connection lost. Retrying…</div>}
      {flow ? (
        <>
          <FlowBar view={view} token={session.token} serverNow={serverNow} me={me.id} unsaved={ordersDirty && p.phase === 'DOMESTIC' ? () => saveOrdersRef.current?.() ?? Promise.resolve(true) : null} />
          <FlowWhatNow view={view} me={me} goTo={goTo} />
        </>
      ) : (
        <WhatNow p={p} me={me} seated={seated} goTo={goTo} />
      )}

      {flow && (
        <section className="board-row">
          <div className="board-switch" role="group" aria-label="Board view">
            <button className={`btn small ${boardView === 'atlas' ? 'primary' : 'ghost'}`} onClick={() => setBoardView('atlas')}>
              Full-screen map
            </button>
            <button className={`btn small ${boardView === 'classic' ? 'primary' : 'ghost'}`} onClick={() => setBoardView('classic')}>
              Strait board
            </button>
          </div>
          {boardView === 'atlas' ? (
            <Atlas
              p={p}
              me={me}
              queuedMilitary={view.seatFlow?.queued.military ?? null}
              send={send as never}
              goTo={goTo}
              tradeWith={(n) => {
                setTradeWith({ n, at: Date.now() });
                goTo('trade');
              }}
            />
          ) : (
          <BoardMap
            p={p}
            me={me}
            send={send as never}
            goTo={goTo}
            tradeWith={(n) => {
              setTradeWith({ n, at: Date.now() });
              goTo('trade');
            }}
          />
          )}
        </section>
      )}
      {flow && p.phase === 'DIPLOMACY' && <FirstMovesPanel p={p} goTo={goTo} />}
      <main className="layout">
        <div className="col-left">
          {!flow && (
            <Panel title="The board">
              <Board p={p} me={me.id} />
            </Panel>
          )}
          {flow && <OutlookPanel me={me} round={p.round} over={p.phase === 'FINAL'} />}
          {solo && p.phase !== 'FINAL' && <AnalystPanel p={p} resultsStage={flow?.stage === 'RESULTS'} />}
          <News p={p} />
        </div>
        <div className="col-right">
          <nav className="tabs" ref={tabsRef}>
            {tabs
              .filter(([, , show]) => show)
              .map(([t, label]) => (
                <button key={t} className={`${tab === t ? 'on' : ''} ${active(t) ? 'live' : ''}`} onClick={() => setTab(t)}>
                  {label}
                  {active(t) && <i className="dot" />}
                </button>
              ))}
          </nav>
          {tab === 'nation' && <NationTab p={p} me={me} />}
          {tab === 'trade' && <TradeTab p={p} me={me} send={send} seated={seated} bots={bots} preset={tradeWith} />}
          {tab === 'harbors' && <HarborsTab p={p} me={me} send={send} />}
          {/* Order screens stay mounted while another tab is open, so a half-made plan survives a look at the trade
              or harbor tabs. Each phase starts fresh (key), from the stock the player holds then. */}
          {!flow && (
            <div style={{ display: tab === 'domestic' ? undefined : 'none' }}>
              <DomesticTab key={`${p.round}-${p.phase}`} p={p} me={me} send={send} token={session.token} />
            </div>
          )}
          <div style={{ display: tab === 'orders' ? undefined : 'none' }}>
            {flow ? (
              <OrdersStage key={`${p.round}-${p.phase}`} p={p} me={me} send={send} token={session.token} seatFlow={view.seatFlow} register={registerOrders} />
            ) : (
              <OrdersTab key={`${p.round}-${p.phase}`} p={p} me={me} send={send} />
            )}
          </div>
          {tab === 'final' && p.final && <FinalTab p={p} me={me.id} />}
        </div>
      </main>
    </div>
  );
}

// ---------------- Nation ----------------

function NationTab({ p, me }: { p: Projection; me: OwnNationView }) {
  const r = p.round;
  const abroad = me.groups.filter((g) => g.location !== 'HOME').length;
  const home = me.groups.length - abroad;
  const occupied = HARBORS.filter((h) => p.harbors[h].control === me.id);
  const upkeep = home * S.military.homeUpkeep + abroad * S.military.foreignUpkeep + occupied.length * S.occupation.upkeep;
  const factoriesNow = Math.min(me.assets.factory, me.inventory.iron, me.inventory.fuel);
  const commerce = HARBORS.reduce((sum, h) => {
    const hb = p.harbors[h];
    if (hb.condition !== 'FUNCTIONAL') return sum;
    if (hb.control === me.id) return sum + S.occupation.restored.commerce;
    if (hb.control !== 'NEUTRAL') return sum;
    const best = hb.rights.filter((x) => x.holder === me.id && x.status === 'ACTIVE').reduce((m, x) => Math.max(m, S.tiers[x.tier].commerce), 0);
    return sum + best;
  }, 0);
  const pending = me.pendingAssets;
  return (
    <div className="stack">
      <Panel title="Stores" aside={<small className="muted">free = held − committed</small>}>
        <table className="grid">
          <thead>
            <tr>
              <th />
              <th>Held</th>
              <th>Committed</th>
              <th>Free</th>
            </tr>
          </thead>
          <tbody>
            {STOCK_KEYS.map((k) => (
              <tr key={k}>
                <th className={`res-${k}`}>
                  {RES_GLYPH[k]} {RES_LABEL[k]}
                </th>
                <td>{me.inventory[k]}</td>
                <td className="muted">{me.reserved[k] || '–'}</td>
                <td>
                  <b>{me.available[k]}</b>
                </td>
              </tr>
            ))}
            <tr>
              <th>⛴ Shipping</th>
              <td>{me.shipping.capacity}</td>
              <td className="muted">{me.shipping.capacity - me.shipping.available || '–'}</td>
              <td>
                <b>{me.shipping.available}</b>
              </td>
            </tr>
          </tbody>
        </table>
      </Panel>

      {!me.outlook && <Panel title="This round's outlook" aside={<small className="muted">estimates from current stores</small>}>
        <ul className="facts">
          <li>
            Food: eat {Math.min(2, me.inventory.grain)} grain → <b>+{Math.min(2, me.inventory.grain)}</b> capital
          </li>
          <li>
            Factories: inputs for <b>{factoriesNow}</b> of {me.assets.factory} → up to <b>+{factoriesNow * S.factory.capital}</b> capital
          </li>
          {commerce > 0 && (
            <li>
              Harbor commerce: <b>+{commerce}</b> capital
            </li>
          )}
          <li>
            Upkeep due in Domestic: <b>−{upkeep}</b> capital ({home} at home × 1{abroad ? `, ${abroad} abroad × 2` : ''}
            {occupied.length ? `, occupation ${occupied.map(harborName).join(', ')} × 2` : ''})
          </li>
          {pending.length > 0 && <li>Building: {pending.map((a) => `${a.kind} (active round ${a.activatesRound})`).join(', ')}</li>}
          {r === S.rounds && <li className="warn">Final round: anything built now never activates.</li>}
        </ul>
      </Panel>}

      <Panel title="Assets">
        <div className="assets">
          {(['farm', 'mine', 'well', 'factory', 'merchant'] as const).map((k) => (
            <div key={k} className="asset">
              <b>{me.assets[k]}</b>
              <span>{ASSET_PLURAL[k]}</span>
            </div>
          ))}
        </div>
        <table className="grid compact">
          <thead>
            <tr>
              <th>Group</th>
              <th>Location</th>
              <th>Status this round</th>
            </tr>
          </thead>
          <tbody>
            {me.groups.map((g) => (
              <tr key={g.id}>
                <td>{g.id}</td>
                <td>{g.location === 'HOME' ? 'Home' : harborName(g.location)}</td>
                <td>{g.upkeepPaidRound === r ? <span className="ok">active (upkeep paid)</span> : PHASE_ORDER_AFTER_DOMESTIC.includes(p.phase) ? <span className="err">inactive (unpaid)</span> : <span className="muted">upkeep due in Domestic</span>}</td>
              </tr>
            ))}
            {me.groups.length === 0 && (
              <tr>
                <td colSpan={3} className="muted">
                  No task groups.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Panel>

      <Panel title="Private national objective" aside={<small className="muted">hidden from others until the end; not scored</small>}>
        <p className="objective">{me.objective}</p>
      </Panel>

      {me.history.length > 0 && (
        <Panel title="Your round records">
          <table className="grid compact">
            <thead>
              <tr>
                <th>Round</th>
                <th>End stores</th>
                <th>Net operating income</th>
              </tr>
            </thead>
            <tbody>
              {me.history.map((h) => (
                <tr key={h.round}>
                  <td>{h.round}</td>
                  <td>
                    <StockLine s={h.endStock} />
                  </td>
                  <td>{h.netOperatingIncome >= 0 ? `+${h.netOperatingIncome}` : h.netOperatingIncome}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}
    </div>
  );
}
const PHASE_ORDER_AFTER_DOMESTIC = ['ORDERS', 'RESOLUTION', 'FINAL'];
const ASSET_PLURAL = { farm: 'farms', mine: 'mines', well: 'oil wells', factory: 'factories', merchant: 'merchant fleets' } as const;

// ---------------- Trade ----------------

/** Who pays a trade's carrier fee, in words. */
const payerName = (f: FeePayer) => (f === 'SPLIT' ? 'both sides, half each' : SHORT[f]);

/** Where a locked trade's fee goes, for every party to read the same way. */
const feeLine = (t: Trade): string => {
  if (!t.fee || !t.feePayer || (!t.carrier && !t.carriage)) return '';
  const to = feeTransfers(t);
  return to.length ? ` → ${to.map((x) => `${SHORT[x.from]} pays ${SHORT[x.to]} ${x.amount}`).join(', ')}.` : ` → the payer carries it, so nobody is paid.`;
};

function TradeCard({ t, me, send, live, spare, onCounter }: { t: Trade; me: NationId; send: Send; live: boolean; spare?: { available: Stock; held: Stock; ship: number }; onCounter?: (t: Trade) => void }) {
  const { msg, show } = useOutcome();
  const [a, b] = t.parties;
  const approved = t.approvals.includes(me);
  // Before accepting: what this player can still give, after everything already promised.
  const mine = t.outbound[me] ?? ZERO;
  const short = spare ? STOCK_KEYS.filter((k) => (mine[k] ?? 0) > spare.available[k]) : [];
  const lacking = spare ? short.filter((k) => (mine[k] ?? 0) > spare.held[k]) : [];
  const promised = short.filter((k) => !lacking.includes(k));
  return (
    <div className={`trade status-${t.status}`}>
      <div className="trade-head">
        <code>{t.id}</code>
        <span className={`tag ${t.status}`}>{t.status.toLowerCase()}</span>
        <span className="muted">proposed by {SHORT[t.proposer]}</span>
      </div>
      <div className="trade-body">
        <div>
          <NationChip n={a} short /> sends <StockLine s={t.outbound[a] ?? ZERO} hideZero />
        </div>
        <div>
          <NationChip n={b} short /> sends <StockLine s={t.outbound[b] ?? ZERO} hideZero />
        </div>
        <div className="muted">
          {t.carrier ? (
            <>
              Carried by {SHORT[t.carrier]} ({t.units} unit{t.units === 1 ? '' : 's'} of capacity)
              {t.fee > 0 && t.feePayer && `, fee ${t.fee} paid by ${payerName(t.feePayer)}`}
              {feeLine(t)}
            </>
          ) : t.carriage ? (
            <>
              Shipping: {t.carriage.map((c) => `${SHORT[c.nation]} ${c.units}`).join(', ')} unit{t.units === 1 ? '' : 's'}
              {t.fee > 0 && t.feePayer && `, fee ${t.fee} paid by ${payerName(t.feePayer)}`}
              {feeLine(t)}
            </>
          ) : t.autoShip ? (
            <>
              Shipping picked when it locks: {t.units} unit{t.units === 1 ? '' : 's'}, sender first, then receiver
              {t.fee > 0 && t.feePayer && `, fee ${t.fee} paid by ${payerName(t.feePayer)}`}
            </>
          ) : (
            'Capital only; no shipping needed'
          )}
        </div>
        <div className="approvals">
          {t.requiredApprovers.map((n) => (
            <span key={n} className={t.approvals.includes(n) ? 'yes' : 'no'}>
              {t.approvals.includes(n) ? '✓' : '…'} {SHORT[n]}
            </span>
          ))}
          {t.status === 'LOCKED' && t.cancelVotes.length > 0 && <span className="muted"> · cancel votes: {t.cancelVotes.map((n) => SHORT[n]).join(', ')}</span>}
        </div>
      </div>
      {live && spare && t.status === 'PROPOSED' && !approved && t.parties.includes(me) && (
        <div className={`muted small spare ${short.length ? 'warn' : ''}`}>
          You can still spare: <StockLine s={spare.available} hideZero /> · {spare.ship} free shipping.
          {lacking.length > 0 && <> You don't have enough {lacking.join(' or ')} for this trade.</>}
          {promised.length > 0 && <> Your {promised.join(' and ')} for this trade is already promised in another trade.</>}
          {t.units > 0 && !t.carrier && <> This trade needs {t.units} shipping between the two of you.</>}
        </div>
      )}
      {live && (
        <div className="trade-actions">
          {t.status === 'PROPOSED' && !approved && (
            <>
              <ActionButton onClick={async () => show(await send('ACCEPT_TRADE', { tradeId: t.id }), 'Accepted')}>{t.carrier === me && !t.parties.includes(me) ? 'Agree to carry' : 'Accept'}</ActionButton>
              {onCounter && t.parties.includes(me) && (
                <ActionButton kind="ghost" onClick={() => onCounter(t)}>
                  Counter
                </ActionButton>
              )}
              <ActionButton kind="ghost" onClick={async () => show(await send('DECLINE_TRADE', { tradeId: t.id }), 'Declined')}>
                Decline
              </ActionButton>
            </>
          )}
          {t.status === 'PROPOSED' && t.proposer === me && (
            <ActionButton kind="ghost" onClick={async () => show(await send('WITHDRAW_TRADE_PROPOSAL', { tradeId: t.id }), 'Withdrawn')}>
              Withdraw
            </ActionButton>
          )}
          {t.status === 'LOCKED' && !t.cancelVotes.includes(me) && (
            <ActionButton kind="ghost" onClick={async () => show(await send('VOTE_CANCEL_TRADE', { tradeId: t.id }), 'You asked to cancel. It is cancelled only if the others ask too.')}>
              Ask to cancel
            </ActionButton>
          )}
          {t.status === 'LOCKED' && <small className="muted">✓ Agreed. It is delivered when this phase ends; nothing more to do. It is cancelled only if every party{t.carrier && !t.parties.includes(t.carrier) ? ' and the carrier' : ''} asks to cancel.</small>}
        </div>
      )}
      {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
    </div>
  );
}

function StockEditor({ value, onChange, max, label }: { value: Stock; onChange: (s: Stock) => void; max?: Stock; label: string }) {
  return (
    <div className="stock-editor">
      <h4>{label}</h4>
      {STOCK_KEYS.map((k) => (
        <label key={k} className="row">
          <span className={`res-${k}`}>
            {RES_GLYPH[k]} {RES_LABEL[k]}
          </span>
          <Stepper value={value[k]} max={max?.[k]} step={k === 'capital' ? capitalStep() : 1} label={`${label} ${k}`} onChange={(v) => onChange({ ...value, [k]: v })} />
          {max && (
            <small className="muted">
              {value[k] > 0 ? (
                <>
                  free now {max[k]} · <span className="draft-figure">if agreed {max[k] - value[k]}</span>
                </>
              ) : (
                `free now ${max[k]}`
              )}
            </small>
          )}
        </label>
      ))}
    </div>
  );
}

/** Capital steppers move in 50s once capital is counted in hundreds (v0.3); typing any amount still works. */
const capitalStep = () => (S.capitalUnit >= 100 ? 50 : 1);

/** v0.3 carrier fee quote: the standard rate times the goods shipped, the surcharge, the total, who pays and who is paid. */
function FeeQuote({ rate, units, extra, payer, me, carrier, cp }: { rate: number; units: number; extra: number; payer: FeePayer; me: NationId; carrier: NationId | null; cp: NationId | null }) {
  const base = rate * units;
  const total = base + extra;
  const who = (n: NationId) => (n === me ? 'You' : SHORT[n]);
  if (payer === 'SPLIT' && cp) {
    const mine = total - Math.floor(total / 2);
    return (
      <div className="fee-quote" aria-label="Carrier fee">
        <div className="fee-row">
          <span>Standard rate</span>
          <span>
            {rate} a unit × {units} unit{units === 1 ? '' : 's'} of goods
          </span>
          <b>{base}</b>
        </div>
        <div className="fee-row">
          <span>Surcharge</span>
          <span className="muted">optional, set with the stepper</span>
          <b>{extra}</b>
        </div>
        <div className="fee-row total">
          <span>Total fee</span>
          <span>
            split: <b>you {mine}</b>, {SHORT[cp]} {total - mine}
            {total % 2 ? ' (you proposed, so you pay the odd 1)' : ''}
          </span>
          <b>{total}</b>
        </div>
        <div className="fee-row">
          <span>Goes to</span>
          <span>{carrier ? `${who(carrier)}${carrier === me || carrier === cp ? `, so ${carrier === me ? 'your' : 'its'} own half stays put: only the other half is paid.` : ` receive${carrier === me ? '' : 's'} both halves.`}` : 'Whoever carries the goods: the sender first, then the receiver. A half paid by the side that carries stays with it.'}</span>
          <span />
        </div>
        <small className="muted">Capital is not cargo. Nothing is paid until everyone accepts; the fee moves when Negotiate ends, with the goods.</small>
      </div>
    );
  }
  if (payer === 'SPLIT') return null;
  const other = payer === me ? cp : me;
  const goesTo = carrier
    ? carrier === payer
      ? `${who(carrier)} carry${carrier === me ? '' : 'ies'} the goods, so the fee stays with ${carrier === me ? 'you' : SHORT[carrier]}: nobody is paid.`
      : `${who(carrier)} receive${carrier === me ? '' : 's'} ${total}.`
    : `Whoever carries the goods: the sender first, then the receiver, split by units. A share ${who(payer).toLowerCase() === 'you' ? 'you carry' : `${SHORT[payer]} carries`} on ${payer === me ? 'your' : 'its'} own ships stays with ${payer === me ? 'you' : 'them'}.`;
  return (
    <div className="fee-quote" aria-label="Carrier fee">
      <div className="fee-row">
        <span>Standard rate</span>
        <span>
          {rate} a unit × {units} unit{units === 1 ? '' : 's'} of goods
        </span>
        <b>{base}</b>
      </div>
      <div className="fee-row">
        <span>Surcharge</span>
        <span className="muted">optional, set with the stepper</span>
        <b>{extra}</b>
      </div>
      <div className="fee-row total">
        <span>Total fee</span>
        <span>
          paid by <b>{who(payer)}</b>
          {other ? ` (not ${who(other).toLowerCase() === 'you' ? 'you' : SHORT[other]})` : ''}
        </span>
        <b>{total}</b>
      </div>
      <div className="fee-row">
        <span>Goes to</span>
        <span>{goesTo}</span>
        <span />
      </div>
      <small className="muted">Capital is not cargo. Nothing is paid until everyone accepts; the fee moves when Negotiate ends, with the goods.</small>
    </div>
  );
}

/** What this offer would do to your stock: a preview only. Nothing is reserved until every party accepts. */
function TradePreview({ me, give, receive, myFee }: { me: OwnNationView; give: Stock; receive: Stock; myFee: number }) {
  const out = { ...give, capital: give.capital + myFee };
  return (
    <div className="trade-preview" aria-label="Preview of this offer">
      <div className="preview-tag">PREVIEW · nothing changes until everyone accepts</div>
      <table className="grid compact">
        <thead>
          <tr>
            <th />
            <th>Current</th>
            <th>Available now</th>
            <th>Available once agreed</th>
            <th>After delivery</th>
          </tr>
        </thead>
        <tbody>
          {STOCK_KEYS.map((k) => {
            const after = me.inventory[k] - out[k] + receive[k];
            const delta = after - me.inventory[k];
            return (
              <tr key={k}>
                <td className={`res-${k}`}>
                  {RES_GLYPH[k]} {RES_LABEL[k]}
                </td>
                <td>{me.inventory[k]}</td>
                <td>{me.available[k]}</td>
                <td className={me.available[k] - out[k] < 0 ? 'short' : ''}>{me.available[k] - out[k]}</td>
                <td>
                  {after}{' '}
                  {delta !== 0 && (
                    <small className="muted">
                      ({delta > 0 ? '+' : '−'}
                      {Math.abs(delta)}
                      {receive[k] > 0 ? ', incoming not usable until delivered' : ''})
                    </small>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** v0.6: offers posted to everyone. Take one and it is a locked trade at once; post your own to sell or buy. */
function OpenMarket({ p, me, send, live }: { p: Projection; me: OwnNationView; send: Send; live: boolean }) {
  const goods = ['grain', 'iron', 'fuel'] as const;
  const rules = rulesFor(p.scenarioVersion);
  const price = (g: (typeof goods)[number]) => rules.market?.buyPrice[g] ?? 300;
  const [side, setSide] = useState<'sell' | 'buy'>('sell');
  const [good, setGood] = useState<(typeof goods)[number]>('grain');
  const [qty, setQty] = useState(1);
  const [cash, setCash] = useState(price('grain') - 50);
  const out = useOutcome();
  const fee = rules.carrierFee ?? 0;
  const half = (units: number) => Math.floor((fee * units) / 2);
  const open = me.offers.filter((o) => o.status === 'OPEN');
  const done = me.offers.filter((o) => o.status === 'TAKEN');
  const describe = (s: Partial<Stock>) => (['capital', 'grain', 'iron', 'fuel'] as const).filter((k) => (s[k] ?? 0) > 0).map((k) => `${s[k]} ${k}`).join(', ');
  return (
    <Panel title="Open market" aside={<small className="muted">offers to everyone · first to take it trades</small>}>
      {open.length === 0 && <p className="muted">No open offers right now.</p>}
      {open.length > 0 && (
        <table className="grid compact">
          <tbody>
            {open.map((o) => {
              const units = goodsUnits(o.give) + goodsUnits(o.want);
              const mine = o.by === me.id;
              return (
                <tr key={o.id}>
                  <td>{mine ? 'You' : SHORT[o.by]}</td>
                  <td>
                    {mine ? 'give' : 'gives'} <strong>{describe(o.give)}</strong> for <strong>{describe(o.want)}</strong>
                    <small className="muted"> · fee {half(units)} each</small>
                  </td>
                  <td>
                    {live &&
                      (mine ? (
                        <ActionButton kind="ghost" onClick={async () => out.show(await send('WITHDRAW_OFFER', { offerId: o.id }), 'Offer withdrawn')}>
                          Withdraw
                        </ActionButton>
                      ) : (
                        <ActionButton onClick={async () => out.show(await send('TAKE_OFFER', { offerId: o.id }), `Deal: you get ${describe(o.give)} for ${describe(o.want)}`)}>Take</ActionButton>
                      ))}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {done.map((o) => (
        <p key={o.id} className="muted small">
          ✓ {o.by === me.id ? 'You' : SHORT[o.by]} traded {describe(o.give)} for {describe(o.want)} with {o.takenBy === me.id ? 'you' : SHORT[o.takenBy!]}.
        </p>
      ))}
      {live && (
        <div className="form-row market-post">
          <select value={side} onChange={(e) => setSide(e.target.value as 'sell' | 'buy')} aria-label="sell or buy">
            <option value="sell">I sell</option>
            <option value="buy">I buy</option>
          </select>
          <Stepper value={qty} onChange={(v) => { setQty(v); setCash(Math.max(0, v * price(good) - 50)); }} min={1} max={9} label="market quantity" />
          <select
            value={good}
            onChange={(e) => {
              const g = e.target.value as (typeof goods)[number];
              setGood(g);
              setCash(qty * price(g) - 50);
            }}
            aria-label="good"
          >
            {goods.map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>
          <span>for</span>
          <Stepper value={cash} onChange={setCash} min={0} step={50} label="market price in capital" />
          <span className="muted small">capital · outside market {qty * price(good)} · your fee {half(qty)}</span>
          <ActionButton
            onClick={async () => {
              const g = { [good]: qty };
              const c = { capital: cash };
              out.show(await send('POST_OFFER', side === 'sell' ? { give: g, want: c } : { give: c, want: g }), 'Offer posted to everyone');
            }}
          >
            Post offer
          </ActionButton>
        </div>
      )}
      {out.msg && <Notice kind={out.msg.kind}>{out.msg.text}</Notice>}
      <p className="muted small">The carrier fee ({fee} a unit of goods) is split half each. Nothing is held for an offer until someone takes it; offers nobody takes end with Negotiate.</p>
    </Panel>
  );
}

/**
 * Each nation's yearly surplus and shortfall of goods, from its buildings (live for you, and for rivals when buildings
 * are public; otherwise their starting table), with who wants what you have. Shows public facts only: stocks stay secret.
 */
function WhoHasWhat({ p, me, onPick }: { p: Projection; me: OwnNationView; onPick: (n: NationId) => void }) {
  const goods = ['grain', 'iron', 'fuel'] as const;
  const net = (n: NationId) => {
    const a = n === me.id ? me.assets : p.nations[n].assets;
    const st = S.nations[n];
    const farm = a?.farm ?? st.farms, mine = a?.mine ?? st.mines, well = a?.well ?? st.wells, factory = a?.factory ?? st.factories;
    return {
      live: !!a,
      v: { grain: farm * S.output.farm - S.food.demand, iron: mine * S.output.mine - factory * S.factory.iron, fuel: well * S.output.well - factory * S.factory.fuel },
    };
  };
  const mine = net(me.id).v;
  const fmt = (x: number) => (x > 0 ? `+${x}` : String(x));
  return (
    <Panel title="Who has what" aside={<small className="muted">each round, from buildings · stocks stay secret</small>}>
      <table className="grid compact who-has-what">
        <thead>
          <tr>
            <th>Nation</th>
            {goods.map((g) => (
              <th key={g}>{g}</th>
            ))}
            <th>Deal for you</th>
          </tr>
        </thead>
        <tbody>
          {NATIONS.map((n) => {
            const { v, live } = net(n);
            const gives = goods.filter((g) => v[g] > 0 && mine[g] < 0);
            const wants = goods.filter((g) => v[g] < 0 && mine[g] > 0);
            return (
              <tr key={n} className={n === me.id ? 'me' : undefined}>
                <td>
                  {SHORT[n]}
                  {n === me.id ? ' (you)' : ''}
                  {!live && <small className="muted"> · start</small>}
                </td>
                {goods.map((g) => (
                  <td key={g} className={v[g] > 0 ? 'ok' : v[g] < 0 ? 'warn-text' : 'muted'}>
                    {v[g] > 0 ? `${fmt(v[g])} spare` : v[g] < 0 ? `needs ${-v[g]}` : '—'}
                  </td>
                ))}
                <td>
                  {n !== me.id && (gives.length || wants.length) ? (
                    <button type="button" className="link-btn" onClick={() => onPick(n)}>
                      {[gives.length ? `buy ${gives.join(', ')}` : '', wants.length ? `sell ${wants.join(', ')}` : ''].filter(Boolean).join(' · ')} →
                    </button>
                  ) : n !== me.id ? (
                    <span className="muted small">no clear match</span>
                  ) : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="muted small">Spare = made each round beyond its own factories and food. Clicking a deal starts a trade with that nation.</p>
    </Panel>
  );
}

/** v0.5: raids announced against you this round, and the escorts you send with your exports. */
function EscortPanel({ p, me, send, live }: { p: Projection; me: OwnNationView; send: Send; live: boolean }) {
  const threats = p.events.filter((e) => e.type === 'RAID_DECLARED' && e.data['round'] === p.round);
  const mine = threats.filter((e) => e.data['target'] === me.id);
  const home = me.groups.filter((g) => g.location === 'HOME').length;
  const [n, setN] = useState(me.escorts);
  const out = useOutcome();
  const fuelPer = S.military.fuelPerAttackingGroup;
  return (
    <Panel title="Escorts and raids" className={mine.length ? 'attention' : undefined}>
      {threats.length === 0 && <p className="muted">No raids are declared for this round.</p>}
      {threats.map((e) => (
        <p key={e.seq} className={e.data['target'] === me.id ? 'warn-text' : 'muted'}>
          {SHORT[e.data['nation'] as NationId]} will raid {e.data['target'] === me.id ? 'your' : `${SHORT[e.data['target'] as NationId]}'s`} shipping past {harborName(e.data['harbor'] as HarborId)} this round, with strength {String(e.data['strength'])}.
        </p>
      ))}
      <div className="form-row">
        <label>
          Escort groups
          <Stepper value={n} onChange={setN} max={home} label="escort groups" disabled={!live} />
        </label>
        <span className="muted small">
          {home} at home · {n * fuelPer} fuel, burned when the ships sail
        </span>
        {live && (
          <ActionButton kind="ghost" disabled={n === me.escorts} onClick={async () => out.show(await send('SET_ESCORTS', { groups: n }), n ? `${n} escort${n === 1 ? '' : 's'} ready` : 'No escorts')}>
            Set escorts
          </ActionButton>
        )}
      </div>
      <p className="muted small">
        Escorts guard your goods exports this round, whoever carries them. Stronger than the raid: it is driven off. Equal: the cargo sinks. Weaker: the raider takes the goods. Escorts are secret until a raid meets them. Capital is never at risk: it is paid, not shipped.
      </p>
      {out.msg && <Notice kind={out.msg.kind}>{out.msg.text}</Notice>}
    </Panel>
  );
}

function TradeTab({ p, me, send, seated, bots, preset }: { p: Projection; me: OwnNationView; send: Send; seated: NationId[]; bots: NationId[]; preset?: { n: NationId; at: number } | null }) {
  const live = p.phase === 'DIPLOMACY';
  const auto = rulesFor(p.scenarioVersion).autoShipping;
  const others = NATIONS.filter((n) => n !== me.id);
  const [cp, setCp] = useState<NationId | ''>(preset?.n ?? '');
  useEffect(() => {
    if (preset) setCp(preset.n);
  }, [preset]);
  const noPlayer = (n: NationId) => !seated.includes(n);
  const tag = (n: NationId) => (noPlayer(n) ? ' (no player)' : bots.includes(n) ? ' (computer)' : '');
  const [give, setGive] = useState<Stock>(ZERO);
  const [receive, setReceive] = useState<Stock>(ZERO);
  const [carrier, setCarrier] = useState<NationId | ''>('');
  const [extraFee, setFee] = useState(0);
  const [feePayer, setFeePayer] = useState<FeePayer>(me.id);
  const canSplit = rulesFor(p.scenarioVersion).feeSplit;
  const { msg, show, clear } = useOutcome();
  // A counter-offer starts from the trade you were sent, seen from your side; sending it declines the original.
  const [countering, setCountering] = useState<Trade | null>(null);
  const formRef = useRef<HTMLDivElement>(null);
  const counter = (t: Trade) => {
    const other = t.parties[0] === me.id ? t.parties[1] : t.parties[0];
    const r = rulesFor(p.scenarioVersion).carrierFee;
    setCp(other);
    setGive({ ...ZERO, ...t.outbound[me.id] });
    setReceive({ ...ZERO, ...t.outbound[other] });
    setCarrier(t.carrier ?? '');
    setFee(r !== null ? Math.max(0, t.fee - r * t.units) : t.fee);
    setFeePayer(t.feePayer ?? me.id);
    setCountering(t);
    clear();
    setTimeout(() => formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);
  };
  const units = give.grain + give.iron + give.fuel + receive.grain + receive.iron + receive.fuel;
  // v0.3: every shipment of goods pays the standard rate per unit; the stepper adds a surcharge on top.
  const rate = rulesFor(p.scenarioVersion).carrierFee;
  const baseFee = rate !== null ? rate * units : 0;
  const fee = rate !== null ? (units > 0 ? baseFee + extraFee : 0) : extraFee;
  const payerShown = rate !== null ? units > 0 : fee > 0;
  const empty = units === 0 && give.capital === 0 && receive.capital === 0;
  const third = carrier && carrier !== me.id && carrier !== cp;
  const problems: string[] = [];
  if (!cp) problems.push('Choose who to trade with.');
  if (cp && noPlayer(cp)) problems.push(`Nobody is playing ${SHORT[cp]}, so they can never accept.`);
  if (third && noPlayer(carrier)) problems.push(`Nobody is playing ${SHORT[carrier]}, so they can never agree to carry it.`);
  if (units > 0 && !carrier && !auto) problems.push('Goods must have one carrier.');
  if (carrier === me.id && units > me.shipping.available) problems.push(`You have ${me.shipping.available} free shipping capacity; this needs ${units}.`);
  if (rate === null && fee > 0 && !carrier) problems.push('A fee needs a carrier.');
  if (rate === null && fee > 0 && feePayer === carrier) problems.push('The carrier cannot pay its own fee.');
  // You propose, so on a split you pay the odd 1.
  const myFee = fee <= 0 ? 0 : feePayer === me.id ? fee : feePayer === 'SPLIT' ? fee - Math.floor(fee / 2) : 0;
  if (give.capital + myFee > me.available.capital) problems.push('Not enough free capital for this trade and fee.');

  const roundTrades = me.trades.filter((t) => t.round === p.round);
  const waitingMe = roundTrades.filter((t) => t.status === 'PROPOSED' && !t.approvals.includes(me.id));
  const waitingOthers = roundTrades.filter((t) => t.status === 'PROPOSED' && t.approvals.includes(me.id));
  const locked = roundTrades.filter((t) => t.status === 'LOCKED');
  const closed = roundTrades.filter((t) => !['PROPOSED', 'LOCKED'].includes(t.status));

  return (
    <div className="stack">
      {!live && <Notice kind="info">Trades are proposed and locked during Diplomacy. Showing this round's trades.</Notice>}
      {waitingMe.length > 0 && (
        <Panel title={`Waiting for you (${waitingMe.length})`} className="attention">
          {waitingMe.map((t) => (
            <TradeCard key={t.id} t={t} me={me.id} send={send} live={live} spare={{ available: me.available, held: me.inventory, ship: me.shipping.available }} onCounter={counter} />
          ))}
        </Panel>
      )}
      <WhoHasWhat p={p} me={me} onPick={(n) => setCp(n)} />
      {rulesFor(p.scenarioVersion).openMarket && <OpenMarket p={p} me={me} send={send} live={live} />}
      {rulesFor(p.scenarioVersion).seaRaids && <EscortPanel p={p} me={me} send={send} live={live} />}
      {live && (
        <div ref={formRef}>
        <Panel title={countering ? `Counter-offer to ${SHORT[countering.proposer]}` : 'Propose a trade'} className={countering ? 'attention' : undefined}>
          {countering && (
            <Notice kind="info">
              Their terms are filled in. Change what you like and send it: their original offer is declined and yours goes to them.{' '}
              <button type="button" className="link-btn" onClick={() => setCountering(null)}>
                Cancel counter
              </button>
            </Notice>
          )}
          <div className="form-row">
            <label>
              With
              <select value={cp} onChange={(e) => setCp(e.target.value as NationId | '')}>
                <option value="">— choose a nation —</option>
                {others.map((n) => (
                  <option key={n} value={n}>
                    {nationName(n)}
                    {tag(n)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="two">
            <StockEditor label="You send" value={give} onChange={setGive} max={me.available} />
            <StockEditor label={cp ? `${SHORT[cp]} sends` : 'They send'} value={receive} onChange={setReceive} />
          </div>
          <div className="form-row">
            <label>
              Carrier
              <select value={carrier} onChange={(e) => setCarrier(e.target.value as NationId | '')}>
                <option value="">{units === 0 ? 'none (capital only)' : auto ? 'Automatic: sender first, then receiver' : '— choose —'}</option>
                {NATIONS.map((n) => (
                  <option key={n} value={n}>
                    {n === me.id ? `You (${me.shipping.available} free)` : n === cp ? `${SHORT[n]} (counterparty)` : `${SHORT[n]} (third party, must agree)${tag(n)}`}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {rate !== null ? 'Surcharge' : 'Carrier fee'}
              <Stepper value={extraFee} onChange={setFee} step={rate ?? 1} label={rate !== null ? 'surcharge' : 'fee'} disabled={rate !== null ? units === 0 : !carrier} />
            </label>
            {payerShown && (
              <label>
                Paid by
                <select value={feePayer} onChange={(e) => setFeePayer(e.target.value as FeePayer)}>
                  <option value={me.id}>You</option>
                  {cp && <option value={cp}>{SHORT[cp]}</option>}
                  {cp && canSplit && <option value="SPLIT">Split, half each</option>}
                </select>
              </label>
            )}
          </div>
          {rate !== null && units > 0 && <FeeQuote rate={rate} units={units} extra={extraFee} payer={feePayer} me={me.id} carrier={carrier || null} cp={cp || null} />}
          {cp && !empty && <TradePreview me={me} give={give} receive={receive} myFee={myFee} />}
          <p className="muted small">
            {auto && !carrier && units > 0 ? `Uses ${units} unit${units === 1 ? '' : 's'} of shipping: the nation sending goods carries what it can, the other side the rest. Name a third nation (with a fee) only if you both run out.` : `Uses ${units} unit${units === 1 ? '' : 's'} of the carrier's capacity.`} Nothing is reserved until every party{third ? ' and the carrier' : ''} accepts; then it locks and is delivered when this phase ends. Incoming goods can't be pledged
            this phase.
          </p>
          {problems.map((x) => (
            <Notice key={x} kind="warn">
              {x}
            </Notice>
          ))}
          <ActionButton
            disabled={empty || problems.length > 0}
            onClick={async () => {
              clear();
              const r = await send('PROPOSE_TRADE', { counterparty: cp, give, receive, carrier: carrier || null, fee, feePayer: fee > 0 ? feePayer : null });
              // Decline the original only once the counter is in, so a refused counter leaves their offer standing.
              if (r.accepted && countering && countering.status === 'PROPOSED') await send('DECLINE_TRADE', { tradeId: countering.id });
              show(r, countering ? 'Counter-offer sent; their original offer is declined' : 'Proposal sent');
              if (r.accepted) {
                setCountering(null);
                setGive(ZERO);
                setReceive(ZERO);
                setFee(0);
              }
            }}
          >
            {countering ? 'Send counter-offer' : 'Propose trade'}
          </ActionButton>
          {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
        </Panel>
        </div>
      )}
      {locked.length > 0 && (
        <Panel title="Agreed: delivered when this phase ends">
          {locked.map((t) => (
            <TradeCard key={t.id} t={t} me={me.id} send={send} live={live} spare={{ available: me.available, held: me.inventory, ship: me.shipping.available }} />
          ))}
        </Panel>
      )}
      {waitingOthers.length > 0 && (
        <Panel title="Waiting for others">
          {waitingOthers.map((t) => (
            <TradeCard key={t.id} t={t} me={me.id} send={send} live={live} spare={{ available: me.available, held: me.inventory, ship: me.shipping.available }} />
          ))}
        </Panel>
      )}
      {closed.length > 0 && (
        <Panel title="Finished this round">
          {closed.map((t) => (
            <TradeCard key={t.id} t={t} me={me.id} send={send} live={false} />
          ))}
        </Panel>
      )}
    </div>
  );
}

// ---------------- Harbors ----------------

function HarborCard({ h, p, me, send }: { h: HarborId; p: Projection; me: OwnNationView; send: Send }) {
  const hb = p.harbors[h];
  const live = p.phase === 'DIPLOMACY';
  const neutral = hb.control === 'NEUTRAL';
  const slotOpen = !hb.rights.some((r) => S.tiers[r.tier].exclusive && (r.status === 'ACTIVE' || r.status === 'SCHEDULED') && r.endRound >= p.round + 1);
  const standing = me.harborRequests.find((q) => q.harbor === h && q.status === 'STANDING' && q.round === p.round);
  const decided = me.harborRequests.filter((q) => q.harbor === h && ['GRANTED', 'WON', 'LOST'].includes(q.status));
  const [tier, setTier] = useState<Tier>('ORDINARY');
  const terms = S.tiers[tier];
  const [amount, setAmount] = useState<number>(terms.price ?? terms.minBid ?? 0);
  useEffect(() => setAmount(S.tiers[tier].price ?? S.tiers[tier].minBid ?? 0), [tier]);
  const { msg, show } = useOutcome();
  const free = me.available.capital + (standing?.amount ?? 0);
  const live_rights = hb.rights.filter((r) => r.status === 'ACTIVE' || r.status === 'SCHEDULED');
  return (
    <Panel title={harborName(h)} aside={<span className="muted">{neutral ? 'Neutral' : `Held by ${SHORT[hb.control as NationId]}`} · {hb.condition === 'DISRUPTED' ? 'Disrupted' : 'Functional'}</span>}>
      {live_rights.length > 0 ? (
        <ul className="facts">
          {live_rights.map((r) => (
            <li key={`${r.holder}${r.tier}${r.startRound}`}>
              <NationChip n={r.holder} short /> {TIER_LABEL[r.tier]} · rounds {r.startRound}–{r.endRound} {r.status === 'SCHEDULED' ? '(starts next round)' : ''}
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">No agreements in force.</p>
      )}
      <table className="grid compact tiers">
        <thead>
          <tr>
            <th>Agreement</th>
            <th>Cost</th>
            <th>Rounds</th>
            <th>Capacity</th>
            <th>Commerce</th>
            <th>Score</th>
          </tr>
        </thead>
        <tbody>
          {TIERS.map((t) => {
            const x = S.tiers[t];
            return (
              <tr key={t} className={t === tier ? 'sel' : ''} onClick={() => setTier(t)}>
                <td>{TIER_LABEL[t]}</td>
                <td>{x.price !== null ? `${x.price} fixed` : `bid ≥ ${x.minBid}`}</td>
                <td>
                  {p.round + 1}–{p.round + x.term}
                </td>
                <td>+{x.capacity}</td>
                <td>{x.commerce ? `+${x.commerce}/rd` : '–'}</td>
                <td>{x.score}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="muted small">Capacity and commerce apply while the harbor stays neutral and functional. Score counts your best tier there, averaged over rounds 4 and 5. Only your highest tier at a harbor counts.</p>
      {standing && (
        <div className="standing-req">
          Your standing {S.tiers[standing.tier].exclusive ? 'bid' : 'request'}: <b>{TIER_LABEL[standing.tier]}</b> for <b>{standing.amount}</b> capital (reserved).
          {live && (
            <ActionButton kind="ghost" onClick={async () => show(await send('WITHDRAW_HARBOR_REQUEST', { harbor: h }), 'Withdrawn; capital released')}>
              Withdraw
            </ActionButton>
          )}
        </div>
      )}
      {decided.map((q) => (
        <div key={q.id} className="muted small">
          Round {q.round}: {TIER_LABEL[q.tier]} for {q.amount} — {q.status === 'LOST' ? 'outbid, nothing paid' : q.status === 'WON' ? 'won' : 'granted'}
        </div>
      ))}
      {live &&
        (neutral ? (
          <div className="form-row">
            <label>
              {TIER_LABEL[tier]}
              {terms.exclusive ? <Stepper value={amount} min={terms.minBid!} max={Math.max(terms.minBid!, free)} onChange={setAmount} step={S.capitalUnit} label="bid" /> : <b className="fixed">{terms.price}</b>}
            </label>
            {terms.exclusive && !slotOpen && <Notice kind="warn">The exclusive slot is taken beyond this round.</Notice>}
            <ActionButton
              disabled={amount > free}
              onClick={async () => show(await send('SUBMIT_HARBOR_REQUEST', { harbor: h, tier, amount }), standing ? 'Replaced your earlier request' : terms.exclusive ? 'Bid locked' : 'Request locked')}
            >
              {terms.exclusive ? `Bid ${amount}` : `Request for ${terms.price}`}
            </ActionButton>
            <small className="muted">{free} capital free</small>
          </div>
        ) : (
          <Notice kind="info">No new agreements while the harbor is occupied.</Notice>
        ))}
      {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
    </Panel>
  );
}

function HarborsTab({ p, me, send }: { p: Projection; me: OwnNationView; send: Send }) {
  return (
    <div className="stack">
      {p.phase !== 'DIPLOMACY' && <Notice kind="info">Harbor requests and bids are made during Diplomacy.</Notice>}
      {p.phase === 'DIPLOMACY' && <Notice kind="info">Exclusive slots go to the highest bid at phase close (on a tie, the bid locked in first wins). Bids stay secret until then. Losing bids pay nothing. A new request at the same harbor replaces your earlier one.</Notice>}
      {p.phase === 'DIPLOMACY' && (
        <Notice kind={p.round === S.rounds ? 'warn' : 'info'}>
          {harborWindow(p.round)}
          {p.round < S.rounds && ` Ordinary access lasts 1 round (round ${p.round + 1}).`}
        </Notice>
      )}
      {HARBORS.map((h) => (
        <HarborCard key={h} h={h} p={p} me={me} send={send} />
      ))}
    </div>
  );
}

// ---------------- Domestic ----------------

const tokenKey = (t: PaymentToken) => (t.kind === 'HOME_GROUPS' ? 'HOME_GROUPS' : `${t.kind}:${t.harbor}`);
const DEFAULT_PRIORITY: PaymentToken[] = [
  { kind: 'HARBOR_GROUPS', harbor: 'MARAVIA' },
  { kind: 'HARBOR_GROUPS', harbor: 'ESTORIA' },
  { kind: 'OCCUPATION', harbor: 'MARAVIA' },
  { kind: 'OCCUPATION', harbor: 'ESTORIA' },
  { kind: 'HOME_GROUPS' },
];
function tokenLabel(t: PaymentToken) {
  if (t.kind === 'HOME_GROUPS') return 'Groups at home (1 each)';
  if (t.kind === 'HARBOR_GROUPS') return `Groups at ${harborName(t.harbor)} (2 each)`;
  return `Occupation fee, ${harborName(t.harbor)} (2)`;
}

type Goods3 = { grain: number; iron: number; fuel: number };

function DomesticTab({ p, me, send, token, onDraft }: { p: Projection; me: OwnNationView; send: Send; token: string; onDraft?: (o: DomesticOrders, preview: DomesticPreview | null) => void }) {
  const live = p.phase === 'DOMESTIC';
  const market = rulesFor(p.scenarioVersion).market;
  const submitted = me.orders.domestic;
  const [buy, setBuy] = useState<Goods3>({ grain: 0, iron: 0, fuel: 0, ...submitted?.marketBuy });
  const [sellLots, setSellLots] = useState<{ iron: number; fuel: number }>({ iron: 0, fuel: 0, ...submitted?.marketSellLots });
  const maxF = Math.min(me.assets.factory, me.inventory.iron + buy.iron, me.inventory.fuel + buy.fuel);
  const grainHeld = me.inventory.grain + buy.grain;
  const surplus = grainHeld - Math.min(2, grainHeld);
  const maxPairs = Math.floor(surplus / 2);
  const [factories, setFactories] = useState(submitted?.factoriesToRun ?? Math.min(me.assets.factory, me.inventory.iron, me.inventory.fuel));
  const [pairs, setPairs] = useState(submitted?.grainPairsToSell ?? 0);
  const [priority, setPriority] = useState<PaymentToken[]>(submitted?.paymentPriority ?? DEFAULT_PRIORITY);
  // Each preview is stored with the plan it was computed for. An answer for an older plan is never shown as current.
  const [previewFor, setPreviewFor] = useState<Keyed<DomesticPreview> | null>(null);
  const { msg, show } = useOutcome();
  const relevant = (t: PaymentToken) =>
    t.kind === 'HOME_GROUPS' ? me.groups.some((g) => g.location === 'HOME') : t.kind === 'HARBOR_GROUPS' ? me.groups.some((g) => g.location === t.harbor) : p.harbors[t.harbor].control === me.id;
  const runF = Math.min(factories, maxF);
  const buyCost = market ? buy.grain * market.buyPrice.grain + buy.iron * market.buyPrice.iron + buy.fuel * market.buyPrice.fuel : 0;
  const lotMax = (k: 'iron' | 'fuel') => (market ? Math.max(0, Math.floor((me.inventory[k] + buy[k] - runF) / market.sellLot[k])) : 0);
  const orders: DomesticOrders = useMemo(
    () => ({
      factoriesToRun: runF,
      grainPairsToSell: Math.min(pairs, maxPairs),
      paymentPriority: priority,
      ...(market ? { marketBuy: buy, marketSellLots: { iron: Math.min(sellLots.iron, lotMax('iron')), fuel: Math.min(sellLots.fuel, lotMax('fuel')) } } : {}),
    }),
    [runF, pairs, maxPairs, priority, buy, sellLots, market],
  );
  const planKey = JSON.stringify([orders, p.round, p.phase, me.inventory]);
  const preview = matching(previewFor, planKey);
  useEffect(() => onDraft?.(orders, preview), [orders, preview]);

  useEffect(() => {
    if (!live) return;
    // Cancelled when the plan changes again, so a slow answer for an older plan is dropped.
    return schedule(planKey, () => api<{ preview: DomesticPreview }>('/api/preview/domestic', token, { orders }).then((r) => r.preview), setPreviewFor);
  }, [planKey, live, token]);

  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= priority.length) return;
    const next = [...priority];
    [next[i], next[j]] = [next[j]!, next[i]!];
    setPriority(next);
  };
  const L = preview?.ledger;
  return (
    <div className="stack">
      {!live && <Notice kind="info">Domestic orders are given during the Domestic phase.</Notice>}
      {market && (
        <Panel title="Outside market" aside={<small className="muted">always available · trading with players is cheaper</small>}>
          <table className="grid compact">
            <thead>
              <tr>
                <th />
                <th>Buy (capital each)</th>
                <th>Sell</th>
              </tr>
            </thead>
            <tbody>
              {(['iron', 'fuel', 'grain'] as const).map((k) => (
                <tr key={k}>
                  <th className={`res-${k}`}>
                    {RES_GLYPH[k]} {RES_LABEL[k]}
                  </th>
                  <td>
                    <Stepper value={buy[k]} onChange={(v) => setBuy({ ...buy, [k]: v })} label={`buy ${k}`} disabled={!live} /> <small className="muted">at {market.buyPrice[k]}</small>
                  </td>
                  <td>
                    {k === 'grain' ? (
                      <small className="muted">below: {S.grainMarket.grainPerSale} grain → {S.grainMarket.capitalPerSale} capital</small>
                    ) : (
                      <>
                        <Stepper value={Math.min(sellLots[k], lotMax(k))} max={lotMax(k)} onChange={(v) => setSellLots({ ...sellLots, [k]: v })} label={`sell ${k} lots`} disabled={!live} />{' '}
                        <small className="muted">lots of {market.sellLot[k]} → {market.lotPrice} capital each</small>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className={buyCost > me.available.capital ? 'err' : 'muted'}>
            Buying costs {buyCost} capital of your {me.available.capital}. Bought goods arrive before your people eat and your factories run.
          </p>
        </Panel>
      )}
      <Panel title="Factories and grain">
        <div className="form-row">
          <label>
            Factories to run
            <Stepper value={runF} max={maxF} onChange={setFactories} label="factories" disabled={!live} />
            <small className="muted">
              each: 1 iron + 1 fuel → {S.factory.capital} capital · inputs for {maxF} of {me.assets.factory}
            </small>
          </label>
        </div>
        <div className="form-row">
          <label>
            Grain pairs to sell
            <Stepper value={Math.min(pairs, maxPairs)} max={maxPairs} onChange={setPairs} label="grain pairs" disabled={!live} />
            <small className="muted">{S.grainMarket.grainPerSale} grain → {S.grainMarket.capitalPerSale} capital · population eats {Math.min(2, grainHeld)} first (+{S.food.capitalPerGrain} capital each)</small>
          </label>
        </div>
      </Panel>
      {live && (
        <Panel title="Exact result if the phase closed now" aside={<small className="muted">computed by the rules engine</small>}>
          {preview?.ok && L ? (
            <>
              <div className="beforeafter">
                <StockLine s={preview.before!} /> <span className="arrow">→</span> <StockLine s={preview.after!} />
              </div>
              <ul className="facts">
                {L.market && L.market.buyCost > 0 && <li>Market purchases −{L.market.buyCost}</li>}
                <li>Food +{L.foodRevenue}</li>
                <li>
                  Factories {L.factoriesRun} → +{L.factoryRevenue}
                </li>
                {L.grainSaleRevenue > 0 && <li>Grain sales +{L.grainSaleRevenue}</li>}
                {L.market && L.market.saleRevenue > 0 && <li>Market sales +{L.market.saleRevenue}</li>}
                {L.harborCommercialIncome > 0 && <li>Harbor commerce +{L.harborCommercialIncome}</li>}
                <li>Group upkeep −{L.upkeepPaid}</li>
                {L.occupationPaid > 0 && <li>Occupation −{L.occupationPaid}</li>}
              </ul>
              {preview.unpaidGroups!.length > 0 && <Notice kind="err">Unpaid, so inactive this round and sent home: {preview.unpaidGroups!.join(', ')}</Notice>}
              {preview.unpaidOccupation!.length > 0 && <Notice kind="err">Occupation unpaid at {preview.unpaidOccupation!.map(harborName).join(', ')}: the harbor reverts to neutral at resolution.</Notice>}
            </>
          ) : preview && !preview.ok ? (
            <Notice kind="warn">{preview.message}</Notice>
          ) : (
            <p className="muted">Calculating…</p>
          )}
        </Panel>
      )}
      <details className="advanced">
        <summary>Advanced: which costs to pay first if you run short of capital</summary>
      <Panel title="Payment order" aside={<small className="muted">costs are paid top to bottom; payment stops at the first item you can't afford</small>}>
        <ol className="priority">
          {priority.map((t, i) => (
            <li key={tokenKey(t)} className={relevant(t) ? '' : 'muted'}>
              <span>{tokenLabel(t)}</span>
              {live && (
                <span>
                  <button className="btn ghost small" disabled={i === 0} onClick={() => move(i, -1)} aria-label="move up">
                    ↑
                  </button>
                  <button className="btn ghost small" disabled={i === priority.length - 1} onClick={() => move(i, 1)} aria-label="move down">
                    ↓
                  </button>
                </span>
              )}
            </li>
          ))}
        </ol>
      </Panel>
      </details>
      {live && !onDraft && (
        <div className="submit-bar">
          <ActionButton onClick={async () => show(await send('SUBMIT_DOMESTIC_ORDERS', orders), 'Domestic orders submitted. You can change them until the phase closes.')}>{submitted ? 'Update domestic orders' : 'Submit domestic orders'}</ActionButton>
          <span className={submitted ? 'ok' : 'muted'}>{submitted ? `✓ Submitted: ${submitted.factoriesToRun} factories, ${submitted.grainPairsToSell} grain pairs` : 'Not submitted. Default: run as many factories as inputs allow, sell no grain.'}</span>
        </div>
      )}
      {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
    </div>
  );
}

// ---------------- Orders ----------------

interface Embedded {
  queued: SeatFlow['queued'];
  /** Stores after this round's domestic operations, from the engine preview. */
  budget: Stock | null;
  /** Groups whose upkeep the preview leaves unpaid (they cannot act this round). */
  unpaid: string[];
  onDraft: (military: MilitaryOrders, investment: { builds: Partial<Record<BuildKind, number>>; restorations: HarborId[] }) => void;
}

function OrdersTab({ p, me, send, embedded }: { p: Projection; me: OwnNationView; send: Send; embedded?: Embedded }) {
  const live = embedded ? p.phase === 'DOMESTIC' : p.phase === 'ORDERS';
  const subM = embedded ? embedded.queued.military : me.orders.military;
  const subI = embedded ? embedded.queued.investment : me.orders.investment;
  const isActive = (g: OwnNationView['groups'][number]) => (embedded ? !embedded.unpaid.includes(g.id) : g.upkeepPaidRound === p.round);
  const activeGroups = me.groups.filter(isActive);
  const [assign, setAssign] = useState<Record<string, GroupAssignment>>(() => subM?.assignments ?? {});
  // v0.5: raid passing ships from a harbor you hold.
  const [raid, setRaid] = useState<MilitaryOrders['raid']>(() => subM?.raid ?? null);
  const seaRaids = rulesFor(p.scenarioVersion).seaRaids;
  const raidFrom = seaRaids && p.round < S.rounds ? HARBORS.filter((h) => p.harbors[h].control === me.id && me.groups.some((g) => g.location === h)) : [];
  const [builds, setBuilds] = useState<Partial<Record<BuildKind, number>>>(subI?.builds ?? {});
  const [restore, setRestore] = useState<HarborId[]>(subI?.restorations ?? []);
  const mil = useOutcome();
  const inv = useOutcome();

  const submittedFuel = subM ? Object.values(subM.assignments).filter((a) => typeof a === 'object').length * S.military.fuelPerAttackingGroup : 0;
  const submittedCost = subI
    ? addStock(
        BUILD_KINDS.reduce((acc, k) => addStock(acc, { capital: S.investments[k].capital * (subI.builds[k] ?? 0), iron: S.investments[k].iron * (subI.builds[k] ?? 0) }), ZERO),
        { capital: S.occupation.restoration.capital * subI.restorations.length, iron: S.occupation.restoration.iron * subI.restorations.length },
      )
    : ZERO;
  const base = embedded?.budget ?? null;
  const freeFuel = embedded ? (base?.fuel ?? 0) : me.available.fuel + (live ? submittedFuel : 0);
  const freeCap = embedded ? (base?.capital ?? 0) : me.available.capital + (live ? submittedCost.capital : 0);
  const freeIron = embedded ? (base?.iron ?? 0) : me.available.iron + (live ? submittedCost.iron : 0);
  useEffect(() => embedded?.onDraft({ assignments: assign, ...(raid ? { raid } : {}) }, { builds, restorations: restore }), [assign, raid, builds, restore]);
  const fuel = Object.values(assign).filter((a) => typeof a === 'object').length * S.military.fuelPerAttackingGroup;
  const cost = addStock(
    BUILD_KINDS.reduce((acc, k) => addStock(acc, { capital: S.investments[k].capital * (builds[k] ?? 0), iron: S.investments[k].iron * (builds[k] ?? 0) }), ZERO),
    { capital: S.occupation.restoration.capital * restore.length, iron: S.occupation.restoration.iron * restore.length },
  );
  const restorable = HARBORS.filter((h) => {
    const hb = p.harbors[h];
    return hb.control === me.id && hb.condition === 'DISRUPTED' && hb.capturedRound !== null && p.round > hb.capturedRound;
  });
  const optionValue = (a: GroupAssignment | undefined) => (a === undefined || a === 'HOLD' ? 'HOLD' : a === 'WITHDRAW' ? 'WITHDRAW' : `ATTACK:${a.attack}`);

  return (
    <div className="stack">
      {!live && <Notice kind="info">Military and investment orders are given during the Orders phase.</Notice>}
      <Panel title="Military orders" aside={<small className="muted">1 fuel per attacking group · each group has one order</small>}>
        <table className="grid compact">
          <thead>
            <tr>
              <th>Group</th>
              <th>Now at</th>
              <th>Order</th>
            </tr>
          </thead>
          <tbody>
            {me.groups.map((g) => {
              const active = isActive(g);
              return (
                <tr key={g.id}>
                  <td>{g.id}</td>
                  <td>{g.location === 'HOME' ? 'Home' : harborName(g.location)}</td>
                  <td>
                    {active ? (
                      <select
                        disabled={!live}
                        value={optionValue(assign[g.id])}
                        onChange={(e) => {
                          const v = e.target.value;
                          const next = { ...assign };
                          if (v === 'HOLD') delete next[g.id];
                          else next[g.id] = v === 'WITHDRAW' ? 'WITHDRAW' : { attack: v.split(':')[1] as HarborId };
                          setAssign(next);
                        }}
                      >
                        <option value="HOLD">{g.location === 'HOME' ? 'Stay home' : 'Hold position'}</option>
                        {g.location !== 'HOME' && <option value="WITHDRAW">Withdraw home</option>}
                        {HARBORS.filter((h) => p.harbors[h].control !== me.id).map((h) => (
                          <option key={h} value={`ATTACK:${h}`}>
                            Attack {harborName(h)} ({p.harbors[h].control === 'NEUTRAL' ? 'neutral, defence 1' : `held by ${SHORT[p.harbors[h].control as NationId]}, ${p.nations[p.harbors[h].control as NationId].groups[h]} defending`})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="muted">{embedded ? 'cannot act: its upkeep will not be paid this round' : 'inactive (upkeep unpaid)'}</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {activeGroups.length === 0 && <p className="muted">No active groups this round.</p>}
        {!seaRaids && <p className="muted small">Raids at sea come with the v0.5 rules. This game started on older rules: start a new game to use them.</p>}
        {seaRaids && raidFrom.length === 0 && (
          <div className="raid-order">
            <strong>Raid ships</strong>
            <p className="muted small">
              {p.round >= S.rounds
                ? 'No raids in the last round: a raid strikes the next round.'
                : 'To raid, first capture Maravia or Estoria (attack it with a group above) and keep at least one group there. Next round you can raid a rival\'s shipping from it.'}
            </p>
          </div>
        )}
        {raidFrom.length > 0 && (
          <div className="raid-order">
            <label>
              Raid ships
              <select
                disabled={!live}
                value={raid ? `${raid.harbor}:${raid.target}` : ''}
                onChange={(e) => {
                  const [harbor, target] = e.target.value.split(':') as [HarborId, NationId];
                  setRaid(e.target.value ? { harbor, target } : null);
                }}
              >
                <option value="">No raid</option>
                {raidFrom.flatMap((h) =>
                  NATIONS.filter((n) => n !== me.id).map((n) => (
                    <option key={`${h}:${n}`} value={`${h}:${n}`}>
                      From {harborName(h)}: raid {SHORT[n]}'s shipping
                    </option>
                  )),
                )}
              </select>
            </label>
            <p className="muted small">
              Strikes next round's deliveries of that nation's goods on lanes past the harbor (Maravia guards the west, Estoria the east, cross-strait trades pass both). It is announced to everyone when this round ends, so they can send escorts. Your groups at the harbor are the raid's strength: stronger than the escort captures the goods, equal sinks them, weaker is driven off. Keep at least one group there.
            </p>
          </div>
        )}
        <p className={fuel > freeFuel ? 'err' : 'muted'}>
          Fuel needed {fuel} of {freeFuel} free. A captured harbor costs 2 capital a round to hold, plus 2 upkeep for each group stationed there.
        </p>
        {live && !embedded && (
          <div className="submit-bar">
            <ActionButton disabled={fuel > freeFuel} onClick={async () => mil.show(await send('SUBMIT_MILITARY_ORDERS', { assignments: assign, ...(raid ? { raid } : {}) }), 'Military orders submitted')}>
              {subM ? 'Update military orders' : 'Submit military orders'}
            </ActionButton>
            <span className={subM ? 'ok' : 'muted'}>{subM ? '✓ Submitted' : 'Not submitted. Default: every group holds.'}</span>
          </div>
        )}
        {mil.msg && <Notice kind={mil.msg.kind}>{mil.msg.text}</Notice>}
      </Panel>

      <Panel title="Investment orders" aside={<small className="muted">paid when the phase closes · active from round {p.round + 1}</small>}>
        <table className="grid compact">
          <thead>
            <tr>
              <th>Build</th>
              <th>Cost each</th>
              <th>Effect</th>
              <th>Number</th>
            </tr>
          </thead>
          <tbody>
            {BUILD_KINDS.map((k) => {
              const eligible = k === 'mine' ? me.canBuild.mine : k === 'well' ? me.canBuild.well : true;
              return (
                <tr key={k} className={eligible ? '' : 'muted'}>
                  <td>{k === 'well' ? 'Oil well' : k === 'group' ? 'Task group' : k === 'merchant' ? 'Merchant fleet' : k[0]!.toUpperCase() + k.slice(1)}</td>
                  <td>
                    {S.investments[k].capital} capital + {S.investments[k].iron} iron
                  </td>
                  <td className="small">{BUILD_EFFECT[k]}</td>
                  <td>{eligible ? <Stepper value={builds[k] ?? 0} onChange={(v) => setBuilds({ ...builds, [k]: v })} label={k} disabled={!live} /> : <small>not available to you</small>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {restorable.length > 0 && (
          <div className="restore">
            {restorable.map((h) => (
              <label key={h}>
                <input type="checkbox" disabled={!live} checked={restore.includes(h)} onChange={(e) => setRestore(e.target.checked ? [...restore, h] : restore.filter((x) => x !== h))} />
                Restore {harborName(h)} ({S.occupation.restoration.capital} capital + {S.occupation.restoration.iron} iron). Succeeds if uncontested this round and you keep paying for the occupation.
              </label>
            ))}
          </div>
        )}
        <p className={cost.capital > freeCap || cost.iron > freeIron ? 'err' : 'muted'}>
          Total {cost.capital} capital and {cost.iron} iron · {embedded ? 'you will have' : 'free'} {freeCap} capital and {freeIron} iron{embedded ? ' after this round\'s income and upkeep' : ''}
        </p>
        {p.round === S.rounds && <Notice kind="warn">This is the final round: builds ordered now never activate.</Notice>}
        {live && !embedded && (
          <div className="submit-bar">
            <ActionButton disabled={cost.capital > freeCap || cost.iron > freeIron} onClick={async () => inv.show(await send('SUBMIT_INVESTMENT_ORDERS', { builds, restorations: restore }), 'Investment orders submitted')}>
              {subI ? 'Update investment orders' : 'Submit investment orders'}
            </ActionButton>
            <span className={subI ? 'ok' : 'muted'}>{subI ? '✓ Submitted' : 'Not submitted. Default: build nothing.'}</span>
          </div>
        )}
        {inv.msg && <Notice kind={inv.msg.kind}>{inv.msg.text}</Notice>}
      </Panel>
    </div>
  );
}

// ---------------- v0.2 Orders phase: economy, builds and army on one screen ----------------

function OrdersStage({ p, me, send, token, seatFlow, register }: { p: Projection; me: OwnNationView; send: Send; token: string; seatFlow: SeatFlow | null; register: (dirty: boolean, save: () => Promise<boolean>) => void }) {
  const live = p.phase === 'DOMESTIC';
  const [dom, setDom] = useState<{ orders: DomesticOrders; preview: DomesticPreview | null } | null>(null);
  const [draft, setDraft] = useState<{ military: MilitaryOrders; investment: { builds: Partial<Record<BuildKind, number>>; restorations: HarborId[] } } | null>(null);
  const [msgs, setMsgs] = useState<{ kind: 'ok' | 'err'; text: string }[]>([]);
  const queued = seatFlow?.queued ?? { military: null, investment: null };
  const after = dom?.preview?.ok ? dom.preview.after! : null;
  // What is on screen now, and what it was when last saved (or when the screen opened, if nothing changed since).
  const current = dom && draft ? JSON.stringify([dom.orders, draft]) : null;
  const baseline = useRef(new DraftBaseline()).current;
  baseline.observe(current);
  const dirty = live && baseline.dirty(current);
  const save = async (andReady: boolean): Promise<boolean> => {
    if (!dom) return false;
    const snapshot = current;
    const out: { kind: 'ok' | 'err'; text: string }[] = [];
    const r1 = await send('SUBMIT_DOMESTIC_ORDERS', dom.orders);
    if (!r1.accepted) out.push({ kind: 'err', text: `Economy: ${r1.message ?? r1.code}` });
    if (draft) {
      if (Object.keys(draft.military.assignments).length || draft.military.raid || queued.military) {
        const r2 = await send('SUBMIT_MILITARY_ORDERS', draft.military);
        if (!r2.accepted) out.push({ kind: 'err', text: `Army: ${r2.message ?? r2.code}` });
      }
      if (Object.values(draft.investment.builds).some((v) => v) || draft.investment.restorations.length || queued.investment) {
        const r3 = await send('SUBMIT_INVESTMENT_ORDERS', draft.investment);
        if (!r3.accepted) out.push({ kind: 'err', text: `Builds: ${r3.message ?? r3.code}` });
      }
    }
    const ok = !out.length;
    if (ok) {
      baseline.saved(snapshot); // later edits made while this was saving still count as unsaved
      out.push({ kind: 'ok', text: andReady ? "Orders saved. You are ready." : 'Orders saved. You can change them until the phase ends.' });
      if (andReady) await api('/api/ready', token, { ready: true, round: p.round, phase: p.phase }).catch((e: Error) => out.push({ kind: 'err', text: e.message }));
    }
    setMsgs(out);
    return ok;
  };
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => register(dirty, () => saveRef.current(false)), [dirty]);
  const saved = me.orders.domestic;
  return (
    <div className="stack">
      {!live && <Notice kind="info">Orders are given in the Orders phase.</Notice>}
      <h3 className="stage-h">1 · Economy this round</h3>
      <DomesticTab p={p} me={me} send={send} token={token} onDraft={(orders, preview) => setDom({ orders, preview })} />
      <h3 className="stage-h">2 · Builds and army</h3>
      <OrdersTab p={p} me={me} send={send} embedded={{ queued, budget: after, unpaid: dom?.preview?.unpaidGroups ?? [], onDraft: (military, investment) => setDraft({ military, investment }) }} />
      {live && (
        <div className="submit-bar sticky">
          <ActionButton onClick={() => save(false)}>Save orders</ActionButton>
          <ActionButton kind="ghost" onClick={() => save(true)}>
            Save and I'm ready
          </ActionButton>
          <span className={dirty ? 'warn-text' : saved ? 'ok' : 'muted'}>
            {dirty
              ? saved
                ? 'You have changes that are not saved yet. Your last saved orders still stand.'
                : 'Your changes are not saved yet.'
              : saved
                ? '✓ Saved'
                : 'Not saved yet. If you save nothing: every factory you can supply runs, nothing is bought, sold or built, and your army holds.'}
          </span>
        </div>
      )}
      {msgs.map((m, i) => (
        <Notice key={i} kind={m.kind}>
          {m.text}
        </Notice>
      ))}
    </div>
  );
}

const BUILD_EFFECT: Record<BuildKind, string> = {
  farm: '+2 grain a round',
  mine: '+2 iron a round',
  well: '+2 fuel a round',
  get factory() {
    return `turns 1 iron + 1 fuel into ${S.factory.capital} capital`;
  },
  merchant: '+2 shipping capacity',
  get group() {
    return `+1 task group (${S.military.homeUpkeep} capital upkeep a round at home)`;
  },
};

// ---------------- News and final ----------------

export function News({ p }: { p: Projection }) {
  const digests = p.events.filter((e) => e.type === 'ROUND_DIGEST').reverse();
  const notes = p.events.filter((e) => e.visibility.scope === 'PRIVATE').slice(-14).reverse();
  return (
    <Panel title="News">
      {p.standings.length > 0 && (
        <div className="standings">
          {p.standings.map((s) => (
            <div key={s.round}>
              <small>After round {s.round}:</small>{' '}
              {NATIONS.map((n) => (
                <span key={n} className={`standing-pill s-${s.labels[n]}`} style={{ ['--c' as string]: COLOR[n] }}>
                  {SHORT[n]} {s.labels[n].toLowerCase()}
                </span>
              ))}
            </div>
          ))}
          <small className="muted">Broad standings only. Exact scores are revealed at the end.</small>
        </div>
      )}
      {digests.length === 0 && <p className="muted">The first digest is published after round 1 resolves.</p>}
      {digests.map((d) => (
        <div key={d.seq} className="digest">
          <h4>Round {String(d.data['round'])}</h4>
          <ul>
            {(d.data['headlines'] as string[]).map((h, i) => (
              <li key={i}>{h}</li>
            ))}
            {battleLines(p.events, Number(d.data['round'])).map((b, i) => (
              <li key={`b${i}`} className="muted">
                {b}
              </li>
            ))}
          </ul>
        </div>
      ))}
      {notes.length > 0 && (
        <details className="private-log">
          <summary>Your private log ({notes.length} latest)</summary>
          <ul>
            {notes.map((e) => (
              <li key={e.seq}>
                <small>
                  R{e.round} {e.phase.toLowerCase()}
                </small>{' '}
                {describe(e)}
              </li>
            ))}
          </ul>
        </details>
      )}
    </Panel>
  );
}

const sideName = (n: unknown) => (n === 'NEUTRAL' ? 'its neutral garrison' : SHORT[n as NationId] ?? String(n));

/** Battle details for one round, from the public battle events: strength against defence, and any task group lost. */
function battleLines(events: GameEvent[], round: number): string[] {
  return events
    .filter((e) => e.round === round && (e.type === 'ATTACK_REPELLED' || e.type === 'HARBOR_CAPTURED'))
    .map((e) => {
      const d = e.data;
      const by = SHORT[d['by'] as NationId];
      const odds = `strength ${String(d['strength'])} against defence ${String(d['defense'])}`;
      if (e.type === 'ATTACK_REPELLED') {
        const lost = d['attackerLost'] ? ` ${by} lost task group ${String(d['attackerLost'])}.` : '';
        return `${harborName(d['harbor'] as HarborId)}: ${by} attacked (${odds}) and was repelled.${lost}`;
      }
      const lost = d['defenderLost'] ? ` ${sideName(d['from'])} lost task group ${String(d['defenderLost'])}.` : '';
      return `${harborName(d['harbor'] as HarborId)}: ${by} captured it from ${sideName(d['from'])} (${odds}).${lost}`;
    });
}

function describe(e: GameEvent): string {
  const d = e.data;
  switch (e.type) {
    case 'PRODUCTION':
      return `Produced ${String(d['grain'])} grain, ${String(d['iron'])} iron, ${String(d['fuel'])} fuel; shipping capacity ${String(d['shippingCapacity'])}.`;
    case 'TRADE_PROPOSED':
      return `Trade ${(d['trade'] as Trade).id} proposed.`;
    case 'TRADE_LOCKED':
      return `Trade ${String(d['tradeId'])} locked.`;
    case 'TRADE_EXPIRED':
      return `Trade ${String(d['tradeId'])} expired unlocked.`;
    case 'HARBOR_REQUEST_LOCKED':
      return `${String(d['tier'])} request at ${String(d['harbor'])} for ${String(d['amount'])} locked.`;
    case 'BID_LOST':
      return `Outbid at ${String(d['harbor'])}; nothing paid.`;
    case 'UPKEEP_SETTLED':
      return `Upkeep paid ${String(d['upkeepPaid'])}${(d['unpaidGroups'] as string[]).length ? `; unpaid: ${(d['unpaidGroups'] as string[]).join(', ')}` : ''}.`;
    case 'DOMESTIC_ORDERS_SUBMITTED':
      return 'Domestic orders submitted.';
    case 'MILITARY_ORDERS_SUBMITTED':
      return `Military orders submitted (fuel ${String(d['fuel'])}).`;
    case 'INVESTMENT_ORDERS_SUBMITTED':
      return 'Investment orders submitted.';
    case 'INVESTMENTS_PAID':
      return `Investments paid: ${String((d['cost'] as Stock).capital)} capital, ${String((d['cost'] as Stock).iron)} iron.`;
    case 'ASSETS_ACTIVATED':
      return `New assets active: ${(d['kinds'] as string[]).join(', ')}.`;
    default:
      return e.type.toLowerCase().replace(/_/g, ' ');
  }
}

export function FinalTab({ p, me }: { p: Projection; me?: NationId }) {
  const f = p.final!;
  const rows = f.result.ranking;
  const one = (x: number) => (Math.round(x * 10) / 10).toFixed(1).replace(/\.0$/, '');
  return (
    <div className="stack">
      <Panel title="National Power">
        <p className="winner">
          {f.result.winners.length > 1 ? 'Shared victory: ' : 'Victory: '}
          {f.result.winners.map((n) => nationName(n)).join(' and ')}
        </p>
        <table className="grid scores">
          <thead>
            <tr>
              <th>#</th>
              <th>Nation</th>
              <th title="Utilized infrastructure">Infra</th>
              <th title="Net operating income points">Income</th>
              <th>Reserves</th>
              <th>Economic</th>
              <th>Maravia</th>
              <th>Estoria</th>
              <th>Strategic</th>
              <th>Military</th>
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((n) => {
              const s = f.result.scores[n];
              return (
                <tr key={n} className={n === me ? 'me' : ''}>
                  <td>{s.rank}</td>
                  <td>
                    <NationChip n={n} />
                  </td>
                  <td>{one(s.utilizedInfrastructure)}</td>
                  <td>{one(s.netIncomePoints)}</td>
                  <td>{one(s.reserves)}</td>
                  <td>{one(s.economic)}</td>
                  <td>{one(s.harbors.MARAVIA)}</td>
                  <td>{one(s.harbors.ESTORIA)}</td>
                  <td>{one(s.strategic)}</td>
                  <td>{one(s.military)}</td>
                  <td>
                    <b>{one(s.total)}</b>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Panel>
      {f.story && <StoryPanels story={f.story} me={me} />}
      <Panel title="National objectives revealed" aside={<small className="muted">for the debrief; not scored</small>}>
        <ul className="facts">
          {NATIONS.map((n) => (
            <li key={n}>
              <NationChip n={n} short /> {f.result.objectives[n]}
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
