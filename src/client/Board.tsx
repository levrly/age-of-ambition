/** Shared schematic board: public facts only (N2). Same picture for every seat and the facilitator. */
import type { Projection } from '../engine/projection.js';
import type { NationId } from '../engine/types.js';
import { COLOR, harborName, HARBORS, NATIONS, SHORT } from './ui.js';
import type { HarborId } from '../scenario/meridian-strait.v0_1.js';

const POS: Record<NationId, { x: number; y: number }> = {
  IRON: { x: 150, y: 92 },
  MERIDIAN: { x: 750, y: 92 },
  CONTINENTAL: { x: 150, y: 428 },
  AZHAR: { x: 750, y: 428 },
};
const HPOS: Record<HarborId, { x: number; y: number }> = { MARAVIA: { x: 340, y: 260 }, ESTORIA: { x: 560, y: 260 } };
const TIER_SHORT = { ORDINARY: 'ORD', SECURED: 'SEC', PREFERENTIAL: 'PREF', PRIMARY: 'PRIM' } as const;

function Tokens({ n, count, x, y, cols = 5 }: { n: NationId; count: number; x: number; y: number; cols?: number }) {
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <g key={i} transform={`translate(${x + (i % cols) * 17} ${y + Math.floor(i / cols) * 17})`}>
          <rect width="13" height="13" rx="2.5" fill={COLOR[n]} stroke="#1b2230" strokeWidth="1.2" />
          <rect x="2.5" y="2.5" width="8" height="3" rx="1" fill="#fff" opacity=".35" />
        </g>
      ))}
    </>
  );
}

export function Board({ p, me }: { p: Projection; me?: NationId | null }) {
  const thisRound = p.events.filter((e) => e.round === p.round);
  const shipments = thisRound.filter((e) => e.type === 'TRADE_SETTLED');
  const clashes = thisRound.filter((e) => e.type === 'HARBOR_CAPTURED' || e.type === 'ATTACK_REPELLED');
  return (
    <svg className="board" viewBox="0 0 900 520" role="img" aria-label="Meridian Strait board">
      <defs>
        <pattern id="hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="7" height="7" fill="#efe5cf" />
          <line x1="0" y1="0" x2="0" y2="7" stroke="#b9a37a" strokeWidth="2.4" />
        </pattern>
        <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill="#1b2230" />
        </marker>
      </defs>

      {/* the strait */}
      <path d="M0,215 C150,190 260,235 450,222 C640,209 760,240 900,214 L900,306 C760,330 640,296 450,308 C260,320 150,286 0,306 Z" fill="#c9dbe0" />
      <path d="M0,240 C160,222 280,258 450,246 C630,234 760,262 900,240" fill="none" stroke="#a9c3ca" strokeWidth="1.5" strokeDasharray="5 7" />
      <path d="M0,282 C160,268 280,296 450,284 C630,272 760,298 900,280" fill="none" stroke="#a9c3ca" strokeWidth="1.5" strokeDasharray="5 7" />
      <text x="450" y="200" textAnchor="middle" className="strait-label">
        THE MERIDIAN STRAIT
      </text>

      {/* shipments settled this round */}
      {shipments.map((e) => {
        const [a, b] = e.data['parties'] as [NationId, NationId];
        const carrier = e.data['carrier'] as NationId | null;
        const A = POS[a];
        const B = POS[b];
        const mx = (A.x + B.x) / 2 + (A.y === B.y ? 0 : A.x === B.x ? 60 : 0);
        const my = A.y === B.y ? (A.y < 260 ? 160 : 360) : 260;
        return (
          <g key={e.seq} className="shipment">
            <path d={`M${A.x},${A.y} Q${mx},${my} ${B.x},${B.y}`} fill="none" stroke={carrier ? COLOR[carrier] : '#1b2230'} strokeWidth="3" strokeDasharray="10 6" markerStart="url(#arrow)" markerEnd="url(#arrow)" opacity=".85" />
            {carrier && (
              <text x={(A.x + B.x + 2 * mx) / 4} y={(A.y + B.y + 2 * my) / 4 - 6} textAnchor="middle" className="ship-label">
                {SHORT[carrier]} carries {String(e.data['units'] ?? 0)}
              </text>
            )}
          </g>
        );
      })}

      {/* harbors */}
      {HARBORS.map((h) => {
        const hb = p.harbors[h];
        const { x, y } = HPOS[h];
        const occ = hb.control === 'NEUTRAL' ? null : hb.control;
        const live = hb.rights.filter((r) => r.status === 'ACTIVE' || r.status === 'SCHEDULED');
        const groups = NATIONS.map((n) => ({ n, c: p.nations[n].groups[h] })).filter((g) => g.c > 0);
        const clash = clashes.find((e) => e.data['harbor'] === h);
        return (
          <g key={h} className="harbor">
            <circle cx={x} cy={y} r="44" fill={hb.condition === 'DISRUPTED' ? 'url(#hatch)' : '#f7f1e3'} stroke={occ ? COLOR[occ] : '#6d7480'} strokeWidth={occ ? 7 : 3} />
            {/* anchor */}
            <g transform={`translate(${x - 14} ${y - 20})`} stroke="#1b2230" strokeWidth="3" fill="none" strokeLinecap="round">
              <circle cx="14" cy="5" r="4" />
              <line x1="14" y1="9" x2="14" y2="36" />
              <line x1="6" y1="16" x2="22" y2="16" />
              <path d="M2,26 C4,36 24,36 26,26" />
            </g>
            <text x={x} y={y - 54} textAnchor="middle" className="harbor-name">
              {harborName(h)}
            </text>
            <text x={x} y={y + 62} textAnchor="middle" className="harbor-status">
              {occ ? `Held by ${SHORT[occ]}` : 'Neutral'} · {hb.condition === 'DISRUPTED' ? 'Disrupted' : 'Functional'}
            </text>
            {live.map((r, i) => (
              <g key={`${r.holder}-${r.tier}-${r.startRound}`} transform={`translate(${x - 56} ${y + 72 + i * 19})`}>
                <rect width="112" height="16" rx="8" fill={COLOR[r.holder]} opacity={r.status === 'SCHEDULED' ? 0.45 : 1} />
                <text x="56" y="12" textAnchor="middle" className="right-text">
                  {SHORT[r.holder]} {TIER_SHORT[r.tier]} {r.status === 'SCHEDULED' ? `from R${r.startRound}` : `to R${r.endRound}`}
                </text>
              </g>
            ))}
            {groups.map((g, i) => (
              <Tokens key={g.n} n={g.n} count={g.c} x={x + 50} y={y - 28 + i * 18} />
            ))}
            {clash && (
              <text x={x} y={y - 72} textAnchor="middle" className="clash">
                ⚔ {clash.type === 'HARBOR_CAPTURED' ? `taken by ${SHORT[clash.data['by'] as NationId]}` : `${SHORT[clash.data['by'] as NationId]} repelled`}
              </text>
            )}
          </g>
        );
      })}

      {/* nations */}
      {NATIONS.map((n) => {
        const { x, y } = POS[n];
        const nv = p.nations[n];
        const mine = me === n;
        return (
          <g key={n} className={`nation ${mine ? 'mine' : ''}`} transform={`translate(${x - 112} ${y - 52})`}>
            <rect width="224" height="104" rx="10" fill="#fbf8f0" stroke={COLOR[n]} strokeWidth={mine ? 5 : 2.5} />
            <rect width="224" height="30" rx="10" fill={COLOR[n]} />
            <rect y="20" width="224" height="10" fill={COLOR[n]} />
            <text x="12" y="21" className="nation-name">
              {nv.name}
              {mine ? '  · you' : ''}
            </text>
            <text x="12" y="52" className="nation-sub">
              Task groups at home
            </text>
            <Tokens n={n} count={nv.groups.HOME} x={12} y={60} cols={10} />
            {nv.groups.HOME === 0 && (
              <text x="12" y="72" className="nation-sub muted">
                none
              </text>
            )}
            {p.standings.length > 0 && (
              <text x="212" y="52" textAnchor="end" className={`standing s-${p.standings.at(-1)!.labels[n]}`}>
                {p.standings.at(-1)!.labels[n]}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
