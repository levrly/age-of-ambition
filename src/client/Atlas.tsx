/**
 * The atlas: one zoomable map of the canonical world (src/map). World → Meridian Strait → a harbor, with pan, zoom,
 * breadcrumbs, a minimap and a context panel. Geography is authored; everything live (harbor control, rights,
 * armies, your stock) comes from the Projection. Harbor actions are the real engine requests (HarborCard).
 * Systems that don't exist yet (diplomacy with independent countries, settlement) are labelled as planned.
 */
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type WheelEvent as RWheelEvent } from 'react';
import { momentText } from '../engine/story.js';
import type { OwnNationView, Projection } from '../engine/projection.js';
import type { NationId } from '../engine/types.js';
import { pathOf, worldGeometry } from '../map/geometry.js';
import { detailFor, goToCrumb, goUp, initialNav, moveCamera, openSite, select, zoomToRegion, type NavState, type Selection } from '../map/nav.js';
import { CONTINENTS, COUNTRIES, REGION, SEAS, SITES, WORLD_H, WORLD_W, type Country, type Rect } from '../map/world.js';
import type { HarborId } from '../scenario/meridian-strait.v0_1.js';
import { Harbor, HarborCard, NationCard, Token } from './BoardMap.js';
import { COLOR, HARBORS, NATIONS, SHORT, STOCK_KEYS } from './ui.js';

type Send = (type: never, payload?: unknown) => Promise<{ accepted: boolean; message?: string; code?: string }>;

const COUNTRY = Object.fromEntries(COUNTRIES.map((c) => [c.id, c])) as Record<string, Country>;
const playerOf = (c: Country): NationId | null => (c.sovereignty.kind === 'player' ? c.sovereignty.nation : null);
const siteOf = (c: Country): HarborId | null => (c.id === 'MARAVIA' || c.id === 'ESTORIA' ? c.id : null);

function fill(c: Country): string {
  const n = playerOf(c);
  if (n) return COLOR[n];
  if (c.frontier) return 'url(#atlas-frontier)';
  // Independent countries: parchment tones, so neighbours read apart without looking like players.
  return TONES[COUNTRIES.indexOf(c) % TONES.length]!;
}

const TONES = ['#efe3c6', '#e6d6b0', '#ebe0c8', '#ddd0aa', '#e9dbbd'];

function ease(t: number) {
  return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
}

/** The camera eases toward its target; free pans and zooms set it directly. */
function useCamera(target: Rect) {
  const [cam, setCam] = useState<Rect>(target);
  const camRef = useRef(cam);
  camRef.current = cam;
  useEffect(() => {
    const from = camRef.current;
    if (from.x === target.x && from.y === target.y && from.w === target.w && from.h === target.h) return;
    const t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const k = ease(Math.min(1, (t - t0) / 450));
      setCam({ x: from.x + (target.x - from.x) * k, y: from.y + (target.y - from.y) * k, w: from.w + (target.w - from.w) * k, h: from.h + (target.h - from.h) * k });
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return cam;
}

export function Atlas({
  p,
  me,
  send,
  goTo,
  tradeWith,
  initial,
}: {
  p: Projection;
  me: OwnNationView | null;
  send?: Send;
  goTo?: (t: 'trade' | 'harbors' | 'orders' | 'nation') => void;
  tradeWith?: (n: NationId) => void;
  initial?: NavState;
}) {
  const geo = useMemo(() => worldGeometry(), []);
  const [nav, setNav] = useState<NavState>(initial ?? (() => initialNav('region')));
  const cam = useCamera(nav.camera);
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ x: number; y: number; cam: Rect; moved: boolean } | null>(null);
  const [pxWidth, setPxWidth] = useState(900);
  useEffect(() => {
    const el = svgRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setPxWidth(el.clientWidth || 900));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !(e.target instanceof HTMLInputElement)) setNav((s) => goUp(s));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const detail = detailFor(cam.w);
  /** World units per screen pixel, so text and pieces keep a steady size on screen. */
  const u = Math.max(cam.w / pxWidth, cam.h / Math.max(1, (pxWidth * 9) / 16));
  const sel = nav.selected;
  const selCountry = sel?.kind === 'country' ? sel.id : sel?.kind === 'province' ? geo.byId[sel.id]?.country : sel?.kind === 'site' ? sel.id : null;

  const toWorld = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    const m = svg?.getScreenCTM();
    if (!svg || !m) return null;
    const pt = new DOMPoint(clientX, clientY).matrixTransform(m.inverse());
    return { x: pt.x, y: pt.y };
  };
  const clamp = (r: Rect): Rect => {
    const w = Math.min(WORLD_W, Math.max(120, r.w));
    const h = (w * r.h) / r.w;
    return { w, h, x: Math.min(WORLD_W - w / 2, Math.max(-w / 2, r.x)), y: Math.min(WORLD_H - h / 2, Math.max(-h / 2, r.y)) };
  };
  const zoomBy = (f: number, at?: { x: number; y: number }) => {
    const c = at ?? { x: cam.x + cam.w / 2, y: cam.y + cam.h / 2 };
    const next = clamp({ x: c.x - (c.x - cam.x) * f, y: c.y - (c.y - cam.y) * f, w: cam.w * f, h: cam.h * f });
    setNav((s) => moveCamera(s, next));
  };
  const onWheel = (e: RWheelEvent<SVGSVGElement>) => {
    const at = toWorld(e.clientX, e.clientY);
    if (at) zoomBy(e.deltaY > 0 ? 1.15 : 1 / 1.15, at);
  };
  const onPointerDown = (e: RPointerEvent<SVGSVGElement>) => {
    drag.current = { x: e.clientX, y: e.clientY, cam, moved: false };
  };
  const onPointerMove = (e: RPointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (!d || !(e.buttons & 1)) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 5) return;
    if (!d.moved) svgRef.current?.setPointerCapture?.(e.pointerId);
    d.moved = true;
    const k = d.cam.w / (svgRef.current?.clientWidth || pxWidth);
    setNav((s) => moveCamera(s, clamp({ ...d.cam, x: d.cam.x - dx * k, y: d.cam.y - dy * k })));
  };
  const onPointerUp = () => {
    setTimeout(() => (drag.current = null), 0);
  };
  const click = (fn: () => void) => () => {
    if (drag.current?.moved) return;
    fn();
  };
  const choose = (s: Selection) => setNav((n) => select(n, s));
  const openHarbor = (h: HarborId) => setNav((n) => openSite(n, h));

  const latest = [...p.events].reverse().map((e) => (e.visibility.scope === 'PUBLIC' ? momentText(e) : null)).find(Boolean);

  return (
    <div className="atlas">
      <nav className="atlas-crumbs" aria-label="Map location">
        {nav.path.map((c, i) => (
          <span key={c.label}>
            {i > 0 && <span className="sep">/</span>}
            {i === nav.path.length - 1 ? (
              <b aria-current="location">{c.label}</b>
            ) : (
              <button className="crumb" onClick={() => setNav((s) => goToCrumb(s, i))}>
                {c.label}
              </button>
            )}
          </span>
        ))}
        {nav.path.length > 1 && (
          <button className="btn ghost small up" onClick={() => setNav((s) => goUp(s))} title="Back up one level (Esc)">
            ↑ Back to {nav.path.at(-2)!.label}
          </button>
        )}
      </nav>
      <div className="atlas-body">
        <div className="atlas-map">
          <svg
            ref={svgRef}
            className="atlas-svg"
            viewBox={`${cam.x} ${cam.y} ${cam.w} ${cam.h}`}
            preserveAspectRatio="xMidYMid meet"
            role="img"
            aria-label={`Map: ${nav.path.map((c) => c.label).join(' / ')}`}
            onWheel={onWheel}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onClick={click(() => choose(null))}
          >
            <defs>
              <pattern id="atlas-frontier" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(40)">
                <rect width="14" height="14" fill="#c4c9a2" />
                <line x1="0" y1="0" x2="0" y2="14" stroke="#8f9670" strokeWidth="3" />
              </pattern>
              {CONTINENTS.map((c) => (
                <clipPath key={c.id} id={`coast-${c.id}`}>
                  <path d={pathOf(geo.coasts[c.id]!)} />
                </clipPath>
              ))}
            </defs>
            <rect x={-WORLD_W} y={-WORLD_H} width={WORLD_W * 3} height={WORLD_H * 3} fill="var(--sea-deep)" />
            {CONTINENTS.map((c) => (
              <path key={`shelf-${c.id}`} d={pathOf(geo.coasts[c.id]!)} fill="none" stroke="var(--sea-shallow)" strokeWidth={14 * u} strokeLinejoin="round" opacity=".8" />
            ))}
            {geo.provinces.map((pv) => {
              const c = COUNTRY[pv.country]!;
              const n = playerOf(c);
              const selected = sel?.kind === 'province' ? sel.id === pv.id : selCountry === c.id;
              return (
                <path
                  key={pv.id}
                  d={pathOf(pv.polygon)}
                  className={`province ${c.frontier ? 'frontier' : n ? 'player' : 'independent'} ${selected ? 'selected' : ''}`}
                  fill={fill(c)}
                  fillOpacity={n ? 0.62 : 1}
                  stroke="var(--land-edge)"
                  strokeWidth={0.8 * u}
                  data-province={pv.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (drag.current?.moved) return;
                    const site = siteOf(c);
                    if (site) return openHarbor(site);
                    choose(detail === 'world' ? { kind: 'country', id: c.id } : { kind: 'province', id: pv.id });
                  }}
                >
                  <title>{c.id === pv.country && c.provinces > 1 ? `${pv.name} (${c.name})` : c.name}</title>
                </path>
              );
            })}
            {CONTINENTS.map((c) => (
              <g key={`b-${c.id}`} clipPath={`url(#coast-${c.id})`} pointerEvents="none">
                {geo.countryBorders[c.id]!.map(([a, b], i) => (
                  <line key={i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="var(--ink)" strokeWidth={2 * u} strokeLinecap="round" opacity=".75" />
                ))}
              </g>
            ))}
            {CONTINENTS.map((c) => {
              const frontier = COUNTRIES.some((k) => k.continent === c.id && k.frontier) && !COUNTRIES.some((k) => k.continent === c.id && !k.frontier);
              return <path key={`coast-${c.id}`} d={pathOf(geo.coasts[c.id]!)} fill="none" stroke="var(--ink)" strokeWidth={1.6 * u} strokeDasharray={frontier ? `${6 * u} ${4 * u}` : undefined} pointerEvents="none" />;
            })}
            {/* selection: gold outline plus a dashed ink line, so it does not rely on colour alone */}
            {geo.provinces
              .filter((pv) => (sel?.kind === 'province' ? sel.id === pv.id : selCountry === pv.country))
              .map((pv) => (
                <g key={`sel-${pv.id}`} pointerEvents="none">
                  <path d={pathOf(pv.polygon)} fill="none" stroke="var(--brass)" strokeWidth={4 * u} />
                  <path d={pathOf(pv.polygon)} fill="none" stroke="var(--ink)" strokeWidth={1.4 * u} strokeDasharray={`${5 * u} ${4 * u}`} />
                </g>
              ))}
            {SEAS.map((s) => (
              <text key={s.name} x={s.at[0]} y={s.at[1]} className="atlas-sea" fontSize={(detail === 'world' ? 14 : 12) * u * (s.size ?? 1) * (detail === 'world' ? 1 : 1.4)} textAnchor="middle" pointerEvents="none">
                {s.name}
              </text>
            ))}
            {detail === 'world' && (
              <g className="atlas-region" role="button" tabIndex={0} aria-label="Meridian Strait region" onClick={(e) => (e.stopPropagation(), choose({ kind: 'region' }))}>
                <rect x={REGION.bounds.x} y={REGION.bounds.y} width={REGION.bounds.w} height={REGION.bounds.h} rx={20 * u} fill="none" stroke="var(--brass)" strokeWidth={3 * u} strokeDasharray={`${10 * u} ${6 * u}`} />
                <text x={REGION.bounds.x + 10 * u} y={REGION.bounds.y - 8 * u} fontSize={13 * u} className="atlas-region-label">
                  Meridian Strait · current scenario
                </text>
              </g>
            )}
            {/* capitals of independent countries */}
            {COUNTRIES.filter((c) => c.sovereignty.kind === 'independent' && !siteOf(c)).map((c) => (
              <text key={`cap-${c.id}`} x={c.center[0]} y={c.center[1] + 5 * u} fontSize={14 * u} textAnchor="middle" className="atlas-capital" pointerEvents="none">
                ★
              </text>
            ))}
            {/* country labels */}
            {COUNTRIES.filter((c) => !siteOf(c) && (detail === 'world' || !playerOf(c))).map((c) => (
              <text key={`lbl-${c.id}`} x={c.center[0]} y={c.center[1] - 10 * u} fontSize={(playerOf(c) ? 13 : 11) * u} textAnchor="middle" className={`atlas-label ${c.frontier ? 'frontier' : playerOf(c) ? 'player' : ''}`} pointerEvents="none">
                {playerOf(c) ? SHORT[playerOf(c)!].toUpperCase() : c.frontier ? `${c.name} (frontier)` : c.name}
              </text>
            ))}
            {/* region scale: player provinces and nation names, home task groups, harbor medallions */}
            {detail !== 'world' &&
              NATIONS.map((n) => {
                const c = COUNTRY[n]!;
                const home = p.nations[n].groups.HOME;
                return (
                  <g key={`reg-${n}`} pointerEvents="none">
                    {geo.provinces
                      .filter((pv) => pv.country === n)
                      .map((pv) => (
                        <text key={pv.id} x={pv.seed[0]} y={pv.seed[1]} fontSize={10 * u} textAnchor="middle" className="atlas-province">
                          {pv.name}
                        </text>
                      ))}
                    <text x={c.center[0]} y={c.center[1] - 22 * u} fontSize={15 * u} textAnchor="middle" className="atlas-label player">
                      {c.name.toUpperCase()}
                      {me?.id === n ? ' (YOU)' : ''}
                    </text>
                    {Array.from({ length: home }, (_, k) => (
                      <g key={k} transform={`translate(${c.center[0] + (k * 20 - home * 10) * u} ${c.center[1] - 4 * u}) scale(${u})`}>
                        <Token x={0} y={0} n={n} />
                      </g>
                    ))}
                  </g>
                );
              })}
            {detail === 'site' && HARBORS.map((h) => <SiteDetail key={`d-${h}`} h={h} u={u} />)}
            {detail !== 'world' &&
              HARBORS.map((h) => {
                const s = SITES[h];
                const at = detail === 'site' ? { x: s.at[0], y: s.at[1] - 16 } : { x: s.at[0], y: s.at[1] };
                return <Harbor key={h} p={p} h={h} at={at} scale={(detail === "site" ? 1 : 0.55) * u} selected={sel?.kind === 'site' && sel.id === h} onClick={() => openHarbor(h)} />;
              })}
          </svg>
          <Minimap cam={cam} coasts={geo.coasts} onJump={(x, y) => setNav((s) => moveCamera(s, clamp({ ...cam, x: x - cam.w / 2, y: y - cam.h / 2 })))} />
          <div className="atlas-zoom">
            <button className="btn ghost small" aria-label="Zoom out" onClick={() => zoomBy(1.4)}>
              −
            </button>
            <span>{detail === 'world' ? 'World' : detail === 'region' ? 'Region' : 'Harbor'}</span>
            <button className="btn ghost small" aria-label="Zoom in" onClick={() => zoomBy(1 / 1.4)}>
              +
            </button>
          </div>
        </div>
        <aside className="atlas-panel">
          <ContextPanel p={p} me={me} nav={nav} send={send} goTo={goTo} tradeWith={tradeWith} onRegion={() => setNav((s) => zoomToRegion(select(s, s.selected ?? { kind: 'region' })))} onHarbor={openHarbor} onClear={() => choose(null)} />
        </aside>
      </div>
      <div className="atlas-chronicle">
        <b>Chronicle</b> <span>{latest ?? `Round ${p.round}: no public events yet.`}</span>
      </div>
    </div>
  );
}

/** Close-up miniatures of a harbor town: quays, warehouses and a lighthouse (decorative). */
function SiteDetail({ h, u }: { h: HarborId; u: number }) {
  const [x, y] = SITES[h].at;
  const s = Math.max(0.6, Math.min(1, u * 4));
  const houses: [number, number][] = [[-30, 6], [-20, 12], [-8, 8], [8, 10], [20, 6], [28, 14], [-14, 20], [4, 22]];
  return (
    <g pointerEvents="none" className="site-detail">
      <path d={`M${x - 34} ${y + 24} h68 M${x - 20} ${y + 24} v14 M${x} ${y + 24} v16 M${x + 20} ${y + 24} v14`} stroke="#7a5a35" strokeWidth={2.2 * s} fill="none" />
      {houses.map(([dx, dy], i) => (
        <g key={i} transform={`translate(${x + dx} ${y + dy})`}>
          <rect x={-3.2} y={-2.5} width={6.4} height={5} fill="#f3ead6" stroke="var(--ink)" strokeWidth={0.4} />
          <path d="M-3.8 -2.5 L0 -5.8 L3.8 -2.5 Z" fill={i % 3 ? '#b4583a' : '#8c4a35'} stroke="var(--ink)" strokeWidth={0.4} />
        </g>
      ))}
      <g transform={`translate(${x + 38} ${y - 18})`}>
        <rect x={-2} y={-9} width={4} height={11} fill="#f3ead6" stroke="var(--ink)" strokeWidth={0.4} />
        <rect x={-2} y={-6} width={4} height={1.6} fill="#b4583a" />
        <circle cx={0} cy={-10.5} r={1.8} fill="#f2c94c" stroke="var(--ink)" strokeWidth={0.3} />
      </g>
      {[[-26, 34], [14, 40]].map(([dx, dy], i) => (
        <g key={i} transform={`translate(${x + dx!} ${y + dy!})`}>
          <path d="M-5 0 h10 l-2 2.6 h-6 Z" fill="#6b4a2b" stroke="var(--ink)" strokeWidth={0.3} />
          <path d="M0 0 V-8 L4.5 -1.5 Z" fill="#f6f0e2" stroke="var(--ink)" strokeWidth={0.3} />
        </g>
      ))}
    </g>
  );
}

function Minimap({ cam, coasts, onJump }: { cam: Rect; coasts: Record<string, [number, number][]>; onJump: (x: number, y: number) => void }) {
  return (
    <svg
      className="atlas-minimap"
      viewBox={`0 0 ${WORLD_W} ${WORLD_H}`}
      role="button"
      aria-label="Minimap: click to move the view"
      onClick={(e) => {
        const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
        onJump(((e.clientX - r.left) / r.width) * WORLD_W, ((e.clientY - r.top) / r.height) * WORLD_H);
      }}
    >
      <rect width={WORLD_W} height={WORLD_H} fill="var(--sea-deep)" />
      {Object.entries(coasts).map(([id, c]) => (
        <path key={id} d={pathOf(c)} fill="var(--land)" stroke="var(--ink)" strokeWidth="8" />
      ))}
      <rect x={REGION.bounds.x} y={REGION.bounds.y} width={REGION.bounds.w} height={REGION.bounds.h} fill="none" stroke="var(--brass)" strokeWidth="18" strokeDasharray="40 30" />
      <rect x={cam.x} y={cam.y} width={Math.min(cam.w, WORLD_W)} height={Math.min(cam.h, WORLD_H)} fill="none" stroke="var(--ink)" strokeWidth="24" />
    </svg>
  );
}

function Planned({ children }: { children: string }) {
  return (
    <p className="planned">
      <span className="planned-tag">Planned</span> {children}
    </p>
  );
}

function ContextPanel({
  p,
  me,
  nav,
  send,
  goTo,
  tradeWith,
  onRegion,
  onHarbor,
  onClear,
}: {
  p: Projection;
  me: OwnNationView | null;
  nav: NavState;
  send?: Send;
  goTo?: (t: 'trade' | 'harbors' | 'orders' | 'nation') => void;
  tradeWith?: (n: NationId) => void;
  onRegion: () => void;
  onHarbor: (h: HarborId) => void;
  onClear: () => void;
}) {
  const geo = worldGeometry();
  const sel = nav.selected;
  const inRegion = nav.path.length > 1;
  if (sel?.kind === 'site') {
    return (
      <div className="ctx">
        {nav.path.at(-1)?.level !== 'site' && (
          <button className="btn primary small" onClick={() => onHarbor(sel.id)}>
            Open {SITES[sel.id].name} harbor
          </button>
        )}
        <HarborCard p={p} me={me} h={sel.id} send={send} goTo={goTo} onClose={onClear} />
      </div>
    );
  }
  const countryId = sel?.kind === 'country' ? sel.id : sel?.kind === 'province' ? geo.byId[sel.id]?.country : null;
  const c = countryId ? COUNTRY[countryId] : null;
  if (c) {
    const n = playerOf(c);
    const province = sel?.kind === 'province' ? geo.byId[sel.id]! : null;
    const borders = [...new Set(geo.provinces.filter((pv) => pv.country === c.id).flatMap((pv) => pv.neighbors.map((x) => geo.byId[x]!.country)))].filter((x) => x !== c.id).map((x) => COUNTRY[x]!.name);
    return (
      <div className="ctx">
        {province && c.provinces > 1 && <p className="ctx-kicker">Province of {c.name}</p>}
        {province && c.provinces > 1 && <h3 className="ctx-title">{province.name}</h3>}
        {n ? (
          <NationCard p={p} me={me} n={n} goTo={goTo} tradeWith={tradeWith} onClose={onClear} />
        ) : (
          <div className="card-inner">
            <header>
              <div>
                <h3>{c.name}</h3>
                <small>{c.frontier ? 'Frontier · no state administers it' : `Independent country · ${c.government ?? 'sovereign'}`}</small>
              </div>
              <button className="btn ghost small" onClick={onClear} aria-label="Close">
                ✕
              </button>
            </header>
            <p>{c.blurb}</p>
            {c.frontier && <p>Who lives here: {c.people}.</p>}
            <p className="ctx-meta">
              {c.provinces} province{c.provinces > 1 ? 's' : ''} · {CONTINENTS.find((k) => k.id === c.continent)!.name}
              {borders.length ? ` · borders ${borders.join(', ')}` : ''}
            </p>
            {c.frontier ? <Planned>Exploration and settlement are not part of this scenario yet.</Planned> : <Planned>Diplomacy with independent countries is not part of this scenario yet.</Planned>}
          </div>
        )}
        {!inRegion && n && (
          <button className="btn primary small" onClick={onRegion}>
            Zoom to Meridian Strait
          </button>
        )}
      </div>
    );
  }
  return (
    <div className="ctx">
      {sel?.kind === 'region' || !inRegion ? (
        <div className="card-inner">
          <h3>{REGION.name}</h3>
          <p>{REGION.blurb}</p>
          <button className="btn primary small" onClick={onRegion}>
            Zoom to {REGION.name}
          </button>
        </div>
      ) : null}
      {me && (
        <div className="card-inner ctx-me">
          <p className="ctx-kicker">Your nation</p>
          <h3 style={{ color: COLOR[me.id] }}>{COUNTRY[me.id]!.name}</h3>
          <p className="ctx-stock">
            {STOCK_KEYS.map((k) => (
              <span key={k}>
                {me.inventory[k]} {k}
              </span>
            ))}
          </p>
          <small>
            {SHORT[me.id]}: {me.assets.farm} farms, {me.assets.mine} mines, {me.assets.well} wells, {me.assets.factory} factor{me.assets.factory === 1 ? 'y' : 'ies'}.
          </small>
        </div>
      )}
      <div className="card-inner legend">
        <p className="ctx-kicker">Map key</p>
        <p>
          <span className="sw player" /> Player nation (colour + name in capitals)
        </p>
        <p>
          <span className="sw independent" /> Independent country (★ capital)
        </p>
        <p>
          <span className="sw frontier" /> Frontier (hatched, dashed coast)
        </p>
        <p>
          <span className="sw selected" /> Selected (gold with dashed line)
        </p>
        <small>Click a place to see it here. Drag to pan, scroll to zoom, Esc to go back up.</small>
      </div>
    </div>
  );
}

