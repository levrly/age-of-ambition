/**
 * The board (Milestone 2): designed in Figma ("Meridian Strait — Board"), drawn here as one scalable SVG.
 * It shows public facts for everyone (harbors, rights, armies, settled shipments, the starting table) and, on your
 * own plaque only, your stock and shortages. Clicking a harbor or a nation opens an action card with costs and timing
 * taken from the rules; requests go through the same validated commands as the Harbors and Trade screens.
 */
import { useState, type ReactElement } from 'react';
import type { OwnNationView, Projection } from '../engine/projection.js';
import type { NationId, Stock, Tier } from '../engine/types.js';
import { MERIDIAN_STRAIT_V0_1 as S, type HarborId, type Resource } from '../scenario/meridian-strait.v0_1.js';
import anchorUrl from './assets/anchor.svg';
import capitalUrl from './assets/capital.svg';
import factoryUrl from './assets/factory.svg';
import fuelUrl from './assets/fuel.svg';
import grainUrl from './assets/grain.svg';
import ironUrl from './assets/iron.svg';
import { COLOR, HARBORS, NATIONS, Notice, SHORT } from './ui.js';

type Send = (type: never, payload?: unknown) => Promise<{ accepted: boolean; message?: string; code?: string }>;
const ICON: Record<Resource | 'capital', string> = { grain: grainUrl, iron: ironUrl, fuel: fuelUrl, capital: capitalUrl };
const W = 1200;
const H = 580;
const PLAQUE_W = 262;
/** Plaques are drawn at 262 wide and shown 20% larger, so they read at laptop size. */
const PS = 1.2;
const PW = PLAQUE_W * PS;

const SEA_TOP = 'M0 0 H1200 V236 C1090 262 980 222 860 248 C740 274 640 230 540 252 C420 278 320 232 200 256 C120 272 60 244 0 258 Z';
const SEA_BOTTOM = 'M0 660 H1200 V430 C1090 410 980 452 860 426 C740 400 640 446 540 422 C420 396 320 444 200 420 C120 404 60 438 0 422 Z';
const HPOS: Record<HarborId, { x: number; y: number }> = { MARAVIA: { x: 470, y: 292 }, ESTORIA: { x: 760, y: 298 } };
/** Where routes start and end on each plaque: the edge facing the strait. */
const DOCK: Record<NationId, { x: number; y: number }> = {
  IRON: { x: 24 + PW / 2, y: 196 },
  MERIDIAN: { x: W - 24 - PW / 2, y: 196 },
  CONTINENTAL: { x: 24 + PW / 2, y: 404 },
  AZHAR: { x: W - 24 - PW / 2, y: 404 },
};
const PRODUCER: [Resource, 'farms' | 'mines' | 'wells', string, string][] = [
  ['grain', 'farms', 'farm', 'farms'],
  ['iron', 'mines', 'mine', 'mines'],
  ['fuel', 'wells', 'well', 'wells'],
];

function Chip({ x, y, icon, n }: { x: number; y: number; icon: Resource | 'capital'; n: number }) {
  const w = 26 + String(n).length * 8 + 8;
  return (
    <g transform={`translate(${x} ${y})`} className="chip-svg">
      <rect width={w} height="24" rx="12" fill="var(--card)" stroke="var(--ink)" strokeWidth="1.5" />
      <image href={ICON[icon]} x="3" y="2" width="20" height="20" />
      <text x="25" y="16.5" className="chip-n">
        {n}
      </text>
    </g>
  );
}
const chipWidth = (n: number) => 26 + String(n).length * 8 + 8;

function Token({ x, y, n }: { x: number; y: number; n: NationId }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect x="2" y="2" width="16" height="16" rx="3.5" fill="var(--ink)" />
      <rect width="16" height="16" rx="3.5" fill={COLOR[n]} stroke="var(--ink)" strokeWidth="1.3" />
      <rect x="3" y="3" width="10" height="3" rx="1.5" fill="#fff" opacity=".35" />
    </g>
  );
}

/** One nation's plaque. Rivals show public facts only; your own adds your stock and shortages. */
function Plaque({ p, n, me, onClick, selected }: { p: Projection; n: NationId; me: OwnNationView | null; onClick: () => void; selected: boolean }) {
  const mine = me?.id === n;
  const start = S.nations[n];
  const prod = PRODUCER.filter(([, k]) => (mine ? me!.assets[k === 'farms' ? 'farm' : k === 'mines' ? 'mine' : 'well'] : start[k]) > 0);
  const factories = mine ? me!.assets.factory : start.factories;
  const short = mine ? (me!.outlook?.shortages ?? []) : [];
  const h = 30 + 36 + 34 + (mine ? 66 + (short.length ? 16 : 0) : 22) + 8;
  const top = n === 'IRON' || n === 'MERIDIAN';
  const x = n === 'IRON' || n === 'CONTINENTAL' ? 24 : W - 24 - PW;
  const y = top ? 14 : H - 14 - h * PS;
  let cx = 76;
  const home = p.nations[n].groups.HOME;
  return (
    <g transform={`translate(${x} ${y}) scale(${PS})`} className={`plaque ${selected ? 'selected' : ''}`} role="button" tabIndex={0} aria-label={`${start.name}${mine ? ' (you)' : ''}`} onClick={onClick} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onClick()}>
      <rect x="4" y="4" width={PLAQUE_W} height={h} rx="10" fill="var(--ink)" />
      <rect width={PLAQUE_W} height={h} rx="10" fill="var(--land)" stroke="var(--ink)" strokeWidth="2" />
      <path d={`M0 10 a10 10 0 0 1 10 -10 H${PLAQUE_W - 10} a10 10 0 0 1 10 10 V30 H0 Z`} fill={COLOR[n]} stroke="var(--ink)" strokeWidth="2" />
      <text x="12" y="20.5" className="plaque-name">
        {start.name}
      </text>
      {mine && (
        <g transform={`translate(${PLAQUE_W - 46} 7)`}>
          <rect width="36" height="16" rx="4" fill="var(--card)" />
          <text x="18" y="12" textAnchor="middle" className="you-tag">
            YOU
          </text>
        </g>
      )}
      {/* what it produces */}
      <text x="12" y="54" className="plaque-label">
        {mine ? 'Produces' : 'Started with'}
      </text>
      {prod.map(([g, k, one, many]) => {
        const count = mine ? me!.assets[k === 'farms' ? 'farm' : k === 'mines' ? 'mine' : 'well'] : start[k];
        const at = cx;
        cx += chipWidth(count) + 4 + (count === 1 ? one : many).length * 6 + 8;
        return (
          <g key={g}>
            <Chip x={at} y={38} icon={g} n={count} />
            <text x={at + chipWidth(count) + 4} y="54" className="plaque-small">
              {count === 1 ? one : many}
            </text>
          </g>
        );
      })}
      {/* industry and army */}
      <image href={factoryUrl} x="10" y="72" width="22" height="22" />
      <text x="36" y="88" className="plaque-strong">
        {factories ? `${factories} factor${factories > 1 ? 'ies' : 'y'}` : 'no factory'}
      </text>
      {Array.from({ length: Math.min(home, 6) }, (_, i) => (
        <Token key={i} x={130 + i * 20} y={75} n={n} />
      ))}
      <text x={130 + Math.min(home, 6) * 20 + (home ? 4 : 0)} y="88" className="plaque-small">
        {home ? 'at home' : 'no groups at home'}
      </text>
      {mine ? (
        <g transform="translate(10 104)">
          <rect width={PLAQUE_W - 20} height={58 + (short.length ? 16 : 0)} rx="6" fill="var(--card)" />
          <text x="8" y="15" className="plaque-tiny">
            YOUR STOCK · only you see this
          </text>
          {(['grain', 'iron', 'fuel', 'capital'] as const).reduce<{ x: number; els: ReactElement[] }>(
            (acc, g) => {
              acc.els.push(<Chip key={g} x={acc.x} y={24} icon={g} n={me!.inventory[g]} />);
              acc.x += chipWidth(me!.inventory[g]) + 4;
              return acc;
            },
            { x: 8, els: [] },
          ).els}
          {short.length > 0 && (
            <text x="8" y="66" className="plaque-warn">
              ⚠ Short of {short.map((s) => `${s.need - s.have} ${s.good}`).join(', ')}
            </text>
          )}
        </g>
      ) : (
        <text x="12" y={h - 12} className="plaque-tiny">
          Starting table · click to trade
        </text>
      )}
    </g>
  );
}

function rightLabel(t: Tier) {
  return { ORDINARY: 'ORDINARY', SECURED: 'SECURED', PREFERENTIAL: 'PREFERENTIAL', PRIMARY: 'PRIMARY' }[t];
}

function Harbor({ p, h, onClick, selected }: { p: Projection; h: HarborId; onClick: () => void; selected: boolean }) {
  const hb = p.harbors[h];
  const { x, y } = HPOS[h];
  const occ = hb.control === 'NEUTRAL' ? null : hb.control;
  const damaged = hb.condition === 'DISRUPTED';
  const live = hb.rights.filter((r) => r.status === 'ACTIVE' || r.status === 'SCHEDULED');
  const stationed = NATIONS.map((n) => ({ n, c: p.nations[n].groups[h] })).filter((g) => g.c > 0);
  const face = damaged ? 'var(--damaged)' : occ ? COLOR[occ] : 'var(--brass-light)';
  return (
    <g className={`harbor-piece ${selected ? 'selected' : ''}`} role="button" tabIndex={0} aria-label={`${hb.name} harbor`} onClick={onClick} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onClick()}>
      {selected && <circle cx={x} cy={y} r="48" fill="none" stroke="var(--ink)" strokeWidth="3" strokeDasharray="7 5" />}
      <circle cx={x} cy={y} r="38" fill="var(--brass)" stroke="var(--ink)" strokeWidth="2" />
      <circle cx={x} cy={y} r="30" fill={face} stroke="var(--ink)" strokeWidth="1.5" />
      <image href={anchorUrl} x={x - 17} y={y - 18} width="34" height="34" className={occ || damaged ? 'invert' : ''} />
      {damaged && <path d={`M${x - 16} ${y - 12} l8 8 l-4 6 l8 8 M${x + 14} ${y - 8} l-6 6 l4 6`} stroke="var(--paper)" strokeWidth="2.5" fill="none" strokeLinecap="round" />}
      <text x={x} y={y + 58} textAnchor="middle" className="harbor-title">
        {hb.name}
      </text>
      <text x={x} y={y + 73} textAnchor="middle" className="harbor-sub">
        {occ ? `Held by ${SHORT[occ]}` : 'Neutral'}
        {damaged ? ' · damaged' : ''}
      </text>
      {live.map((r, i) => {
        const label = `${SHORT[r.holder]} ${rightLabel(r.tier)} · ${r.status === 'SCHEDULED' ? `from round ${r.startRound}` : `to round ${r.endRound}`}`;
        const w = label.length * 5.6 + 14;
        return (
          <g key={`${r.holder}-${r.tier}-${r.startRound}`} transform={`translate(${x - w / 2} ${y + 80 + i * 19})`} opacity={r.status === 'SCHEDULED' ? 0.6 : 1}>
            <rect width={w} height="16" rx="4" fill={COLOR[r.holder]} />
            <text x={w / 2} y="11.5" textAnchor="middle" className="right-tag">
              {label}
            </text>
          </g>
        );
      })}
      {stationed.map((g, i) => (
        <g key={g.n}>
          {Array.from({ length: g.c }, (_, k) => (
            <Token key={k} x={x + 44 + k * 18} y={y - 24 + i * 22} n={g.n} />
          ))}
        </g>
      ))}
    </g>
  );
}

/** Settled shipments of this round (public), or of last round while this one is still being negotiated. */
function Routes({ p }: { p: Projection }) {
  let round = p.round;
  let list = p.events.filter((e) => e.type === 'TRADE_SETTLED' && e.round === round);
  if (!list.length && p.phase === 'DIPLOMACY') {
    round = p.round - 1;
    list = p.events.filter((e) => e.type === 'TRADE_SETTLED' && e.round === round);
  }
  const old = round !== p.round;
  return (
    <g className="routes" opacity={old ? 0.55 : 1}>
      {list.map((e, i) => {
        const [a, b] = e.data['parties'] as [NationId, NationId];
        const out = e.data['outbound'] as Record<NationId, Partial<Stock>>;
        const A = DOCK[a];
        const B = DOCK[b];
        const bend = (i % 2 ? -1 : 1) * 40;
        const mx = (A.x + B.x) / 2 + bend;
        const my = (A.y + B.y) / 2 + bend / 2;
        const goods = (n: NationId) => (['grain', 'iron', 'fuel', 'capital'] as const).filter((g) => (out[n]?.[g] ?? 0) > 0).map((g) => ({ g, n: out[n]![g]! }));
        const tags = [...goods(a).map((x) => ({ ...x, from: a })), ...goods(b).map((x) => ({ ...x, from: b }))];
        const lx = (A.x + 2 * mx + B.x) / 4;
        const ly = (A.y + 2 * my + B.y) / 4;
        return (
          <g key={e.seq}>
            <path d={`M${A.x},${A.y} Q${mx},${my} ${B.x},${B.y}`} fill="none" stroke={COLOR[a]} strokeWidth="4" strokeDasharray="12 8" strokeLinecap="round" />
            <circle cx={A.x} cy={A.y} r="5" fill={COLOR[a]} stroke="var(--ink)" strokeWidth="2" />
            <circle cx={B.x} cy={B.y} r="5" fill={COLOR[b]} stroke="var(--ink)" strokeWidth="2" />
            {tags.map((t, k) => (
              <g key={k}>
                <Chip x={lx - 40 + k * 0} y={ly - 14 + k * 26} icon={t.g} n={t.n} />
                <text x={lx - 40 + chipWidth(t.n) + 4} y={ly + 2 + k * 26} className="route-label">
                  {SHORT[t.from]} → {SHORT[t.from === a ? b : a]}
                </text>
              </g>
            ))}
          </g>
        );
      })}
      {old && list.length > 0 && (
        <text x={W / 2} y={H / 2 + 112} textAnchor="middle" className="route-note">
          Shipments last round
        </text>
      )}
    </g>
  );
}

export type BoardTarget = { kind: 'harbor'; id: HarborId } | { kind: 'nation'; id: NationId } | null;

export function BoardMap({
  p,
  me,
  send,
  goTo,
  tradeWith,
}: {
  p: Projection;
  me: OwnNationView | null;
  send?: Send;
  goTo?: (t: 'trade' | 'harbors' | 'orders' | 'nation') => void;
  tradeWith?: (n: NationId) => void;
}) {
  const [sel, setSel] = useState<BoardTarget>(null);
  const toggle = (t: NonNullable<BoardTarget>) => setSel((s) => (s && s.kind === t.kind && s.id === t.id ? null : t));
  return (
    <div className="board-map">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Meridian Strait board" className="board-svg">
        <rect width={W} height={H} fill="var(--sea-deep)" />
        <g transform="translate(0 -26)">
          <path d={SEA_TOP} fill="var(--land)" stroke="var(--land-edge)" strokeWidth="3" />
          <path d="M600 0 C590 90 612 170 600 246" stroke="var(--land-edge)" strokeWidth="2" strokeDasharray="6 6" fill="none" />
        </g>
        <g transform="translate(0 -50)">
          <path d={SEA_BOTTOM} fill="var(--land)" stroke="var(--land-edge)" strokeWidth="3" />
          <path d="M600 430 C586 520 610 590 600 660" stroke="var(--land-edge)" strokeWidth="2" strokeDasharray="6 6" fill="none" />
        </g>
        <g transform="translate(0 -38)">
          <path d="M0 304 C260 286 520 322 800 306 C960 298 1100 316 1200 308" stroke="var(--sea-shallow)" strokeWidth="2" strokeDasharray="4 8" fill="none" />
          <path d="M0 382 C260 368 520 402 800 386 C960 378 1100 396 1200 388" stroke="var(--sea-shallow)" strokeWidth="2" strokeDasharray="4 8" fill="none" />
        </g>
        <text x="36" y="306" className="strait-name">
          THE MERIDIAN STRAIT
        </text>
        <Routes p={p} />
        {HARBORS.map((h) => (
          <Harbor key={h} p={p} h={h} selected={sel?.kind === 'harbor' && sel.id === h} onClick={() => toggle({ kind: 'harbor', id: h })} />
        ))}
        {NATIONS.map((n) => (
          <Plaque key={n} p={p} n={n} me={me} selected={sel?.kind === 'nation' && sel.id === n} onClick={() => toggle({ kind: 'nation', id: n })} />
        ))}
      </svg>
      {sel && (
        <div className={`action-card at-${sel.kind === 'harbor' ? 'center' : NATIONS.indexOf(sel.id as NationId) % 2 ? 'left' : 'right'}`}>
          {sel.kind === 'harbor' ? (
            <HarborCard p={p} me={me} h={sel.id} send={send} goTo={goTo} onClose={() => setSel(null)} />
          ) : (
            <NationCard p={p} me={me} n={sel.id} goTo={goTo} tradeWith={tradeWith} onClose={() => setSel(null)} />
          )}
        </div>
      )}
    </div>
  );
}

/** Rounds a right bought this round covers, and how many of them score. */
export function rightTiming(round: number, tier: Tier) {
  const from = round + 1;
  const to = round + S.tiers[tier].term;
  const scored = (S.scoring.sustainedRounds as readonly number[]).filter((r) => r >= from && r <= to).length;
  const rounds = from === to ? `round ${from}` : `rounds ${from} and ${to}`;
  if (from > S.rounds) return { text: 'Would start after the game ends: scores nothing.', scored: 0 };
  const s = scored === 2 ? 'both scored rounds: counts in full' : scored === 1 ? 'one scored round: counts half' : 'not a scored round: no points';
  return { text: `Active ${rounds}, ${s}.`, scored };
}

function HarborCard({ p, me, h, send, goTo, onClose }: { p: Projection; me: OwnNationView | null; h: HarborId; send?: Send; goTo?: (t: 'harbors' | 'orders') => void; onClose: () => void }) {
  const hb = p.harbors[h];
  const [bid, setBid] = useState<number>(S.tiers.PREFERENTIAL.minBid!);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const occ = hb.control === 'NEUTRAL' ? null : hb.control;
  const live = hb.rights.filter((r) => r.status === 'ACTIVE' || r.status === 'SCHEDULED');
  const diplomacy = p.phase === 'DIPLOMACY';
  const slotOpen = !hb.rights.some((r) => S.tiers[r.tier].exclusive && (r.status === 'ACTIVE' || r.status === 'SCHEDULED') && r.endRound > p.round);
  const inForce = (t: Tier) => live.find((r) => r.holder === me?.id && r.endRound >= p.round + 1 && S.tiers[r.tier].rank >= S.tiers[t].rank);
  const standing = me?.harborRequests.find((q) => q.status === 'STANDING' && q.harbor === h && q.round === p.round);
  // A new request replaces the standing one here (rule B15), so its reserved capital counts as free for the new one.
  const cap = (me?.available.capital ?? 0) + (standing?.amount ?? 0);
  const verb = standing ? 'Replace request' : 'Request';
  const status = [occ ? `Held by ${SHORT[occ]}` : 'Neutral', hb.condition === 'DISRUPTED' ? 'damaged' : null, ...live.map((r) => `${SHORT[r.holder]} ${r.tier.toLowerCase()} to round ${r.endRound}`)].filter(Boolean).join(' · ');

  const request = async (tier: Tier, amount: number) => {
    if (!send) return;
    const r = await send('SUBMIT_HARBOR_REQUEST' as never, { harbor: h, tier, amount });
    setMsg(r.accepted ? { ok: true, text: `Request saved: ${tier.toLowerCase()} for ${amount} capital. It is decided when Negotiate ends.` } : { ok: false, text: r.message ?? 'Refused' });
  };
  const withdraw = async () => {
    if (!send) return;
    const r = await send('WITHDRAW_HARBOR_REQUEST' as never, { harbor: h });
    setMsg(r.accepted ? { ok: true, text: 'Request withdrawn.' } : { ok: false, text: r.message ?? 'Refused' });
  };

  const why = (tier: Tier, price: number): string | null => {
    if (!me) return 'Only players can request rights.';
    if (!diplomacy) return 'Rights are requested during Negotiate.';
    if (occ) return 'No new agreements while the harbor is occupied.';
    const held = inForce(tier);
    if (held) return `You already hold ${held.tier.toLowerCase()} here through round ${held.endRound}.`;
    if (S.tiers[tier].exclusive && !slotOpen) return 'The concession is taken and not expiring.';
    if (cap < price) return `Needs ${price} free capital; you have ${cap}.`;
    if (standing && standing.tier === tier && (!S.tiers[tier].exclusive || standing.amount === price)) return 'This is your current request.';
    return null;
  };
  const defense = occ ? p.nations[occ].groups[h] * S.military.strengthPerGroup : S.neutralDefense;
  const needGroups = Math.floor(defense / S.military.strengthPerGroup) + 1;
  const homeGroups = me ? me.groups.filter((g) => g.location === 'HOME').length : 0;

  const rows: { title: string; cost: string; when: string; block: string | null; action: ReactElement | null }[] = [];
  for (const tier of ['ORDINARY', 'SECURED'] as const) {
    const price = S.tiers[tier].price!;
    const block = why(tier, price);
    rows.push({
      title: `${tier === 'ORDINARY' ? 'Ordinary' : 'Secured'} access`,
      cost: `${price} capital`,
      when: rightTiming(p.round, tier).text,
      block,
      action: !block && send ? <button className="btn primary small" onClick={() => request(tier, price)}>{verb}</button> : null,
    });
  }
  const minBid = S.tiers.PREFERENTIAL.minBid!;
  const bidTier: Tier = bid >= S.tiers.PRIMARY.minBid! ? 'PRIMARY' : 'PREFERENTIAL';
  const bidBlock = why(bidTier, bid);
  rows.push({
    title: `Concession bid: ${bidTier.toLowerCase()}`,
    cost: `Your bid: ${bid} capital (preferential from ${minBid}, primary from ${S.tiers.PRIMARY.minBid})`,
    when: `${rightTiming(p.round, bidTier).text} Exclusive: one concession per harbor; the highest bid wins, ties go to the earlier bid.`,
    block: bidBlock,
    action:
      !bidBlock && send ? (
        <span className="bid">
          <button className="btn ghost small" disabled={bid <= minBid} onClick={() => setBid(bid - 1)}>−</button>
          <button className="btn ghost small" disabled={bid >= cap} onClick={() => setBid(bid + 1)}>+</button>
          <button className="btn primary small" onClick={() => request(bidTier, bid)}>{standing ? 'Replace with bid' : 'Bid'}</button>
        </span>
      ) : null,
  });
  const atkBlock = !me
    ? 'Only players can attack.'
    : occ === me.id
      ? 'You hold this harbor.'
      : homeGroups < needGroups
        ? `Needs ${needGroups} task groups at home (you have ${homeGroups}).`
        : me.available.fuel < needGroups * S.military.fuelPerAttackingGroup
          ? `Needs ${needGroups * S.military.fuelPerAttackingGroup} fuel (you have ${me.available.fuel}).`
          : null;
  rows.push({
    title: `Attack with ${needGroups} task group${needGroups > 1 ? 's' : ''}`,
    cost: `${needGroups * S.military.fuelPerAttackingGroup} fuel, then ${S.military.foreignUpkeep} capital upkeep a group each round abroad`,
    when: `Defence here is ${defense}; you need more than that. Planned in the Orders phase, resolved at the end of the round.`,
    block: atkBlock,
    action: !atkBlock && goTo ? <button className="btn ghost small" onClick={() => goTo('orders')}>Plan in Orders</button> : null,
  });

  return (
    <div className="card-inner">
      <header>
        <div>
          <b className="card-title">{hb.name} harbor</b>
          <small>{status}</small>
        </div>
        <button className="btn ghost small" aria-label="Close" onClick={onClose}>✕</button>
      </header>
      {standing && (
        <div className="card-standing">
          Your request here: {standing.tier.toLowerCase()} for {standing.amount} capital, decided when Negotiate ends. A new request replaces it.{' '}
          {send && diplomacy && (
            <button className="btn ghost small" onClick={withdraw}>
              Withdraw
            </button>
          )}
        </div>
      )}
      {rows.map((r) => (
        <div key={r.title} className={`card-row ${r.block ? 'blocked' : ''}`}>
          <div>
            <b>{r.title}</b>
            <span className="cost">{r.cost}</span>
            <small>{r.when}</small>
            {r.block && <small className="why">{r.block}</small>}
          </div>
          {r.action}
        </div>
      ))}
      {msg && <Notice kind={msg.ok ? 'ok' : 'err'}>{msg.text}</Notice>}
      <footer>Costs and timing come from the rules. Nothing is spent until a request is decided.</footer>
    </div>
  );
}

function NationCard({ p, me, n, goTo, tradeWith, onClose }: { p: Projection; me: OwnNationView | null; n: NationId; goTo?: (t: 'trade' | 'nation') => void; tradeWith?: (n: NationId) => void; onClose: () => void }) {
  const start = S.nations[n];
  const mine = me?.id === n;
  const g = p.nations[n].groups;
  const lacks = PRODUCER.filter(([, k]) => start[k] === 0).map(([r]) => r);
  const has = PRODUCER.filter(([, k]) => start[k] > 0).map(([r]) => r);
  return (
    <div className="card-inner">
      <header>
        <div>
          <b className="card-title" style={{ color: COLOR[n] }}>
            {start.name}
            {mine ? ' (you)' : ''}
          </b>
          <small>
            Army: {g.HOME} at home{g.MARAVIA ? `, ${g.MARAVIA} at Maravia` : ''}
            {g.ESTORIA ? `, ${g.ESTORIA} at Estoria` : ''}
          </small>
        </div>
        <button className="btn ghost small" aria-label="Close" onClick={onClose}>✕</button>
      </header>
      {mine ? (
        <div className="card-row">
          <div>
            <b>Your nation</b>
            <small>Your full position, income and opportunities are on the Nation screen.</small>
          </div>
          {goTo && <button className="btn ghost small" onClick={() => goTo('nation')}>Open</button>}
        </div>
      ) : (
        <>
          <div className="card-row">
            <div>
              <b>From the starting table (public)</b>
              <small>
                Started with {has.length ? has.join(' and ') + ' production' : 'no farms, mines or wells'}, {start.factories ? `${start.factories} factor${start.factories > 1 ? 'ies' : 'y'}` : 'no factory'} and a fleet of {start.shipping}.
                {lacks.length ? ` Produces no ${lacks.join(' or ')}.` : ''} Its current stock is private.
              </small>
            </div>
          </div>
          <div className="card-row">
            <div>
              <b>Propose a trade</b>
              <small>{p.phase === 'DIPLOMACY' ? 'A locked trade is delivered when Negotiate ends.' : 'Trades are proposed during Negotiate.'}</small>
            </div>
            {tradeWith && p.phase === 'DIPLOMACY' && me && (
              <button className="btn primary small" onClick={() => tradeWith(n)}>
                Trade with {SHORT[n]}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
