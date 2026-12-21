/**
 * The atlas: one zoomable map of the canonical world (src/map). World → Meridian Strait → a harbor, with pan, zoom,
 * breadcrumbs, a minimap and a context panel. Geography is authored; everything live (harbor control, rights,
 * armies, your stock) comes from the Projection. Harbor actions are the real engine requests (HarborCard).
 * Systems that don't exist yet (diplomacy with independent countries, settlement) are labelled as planned.
 */
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type WheelEvent as RWheelEvent } from 'react';
import { momentText } from '../engine/story.js';
import { attackCheck } from '../engine/analyst.js';
import type { OwnNationView, Projection } from '../engine/projection.js';
import type { MilitaryOrders, NationId, Stock } from '../engine/types.js';
import { pathOf, terrainMarks, worldGeometry } from '../map/geometry.js';
import { detailFor, goToCrumb, goUp, initialNav, moveCamera, openSite, provinceView, select, zoomToProvince, zoomToRegion, type NavState, type Selection } from '../map/nav.js';
import { S } from '../scenario/active.js';
import { CONTINENTS, COUNTRIES, REGION, SEAS, SITES, WORLD_H, WORLD_W, type Country, type Rect } from '../map/world.js';
import type { HarborId } from '../scenario/meridian-strait.v0_1.js';
import { Harbor, HarborCard, NationCard, Token } from './BoardMap.js';
import { COLOR, HARBORS, NATIONS, SHORT, STOCK_KEYS } from './ui.js';
import factoryUrl from './assets/factory.svg';
import fuelUrl from './assets/fuel.svg';
import grainUrl from './assets/grain.svg';
import ironUrl from './assets/iron.svg';

type Send = (type: never, payload?: unknown) => Promise<{ accepted: boolean; message?: string; code?: string }>;

const COUNTRY = Object.fromEntries(COUNTRIES.map((c) => [c.id, c])) as Record<string, Country>;
const playerOf = (c: Country): NationId | null => (c.sovereignty.kind === 'player' ? c.sovereignty.nation : null);
/**
 * Each free port faces the strait: Maravia's east shore, Estoria's west shore, where the island ends in bluffs over
 * deep water. The port is the coast point furthest toward the strait, a little inland.
 */
const FACING: Record<HarborId, 1 | -1> = { MARAVIA: 1, ESTORIA: -1 };
const portCache: Partial<Record<HarborId, P2>> = {};
function portAt(h: HarborId): P2 {
  if (portCache[h]) return portCache[h]!;
  const coast = worldGeometry().coasts[SITES[h].island]!;
  const [cx, cy] = SITES[h].at;
  const f = FACING[h];
  // Furthest toward the strait, preferring points near the island's middle latitude.
  const best = coast.reduce((a, q) => ((q[0] - cx) * f - Math.abs(q[1] - cy) * 0.6 > (a[0] - cx) * f - Math.abs(a[1] - cy) * 0.6 ? q : a), coast[0]!);
  const out: P2 = [best[0] - f * 6, best[1]];
  portCache[h] = out;
  return out;
}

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
  queuedMilitary,
  fullscreen = false,
  panelOpen = true,
  onPanel,
}: {
  p: Projection;
  me: OwnNationView | null;
  send?: Send;
  goTo?: (t: 'trade' | 'harbors' | 'orders' | 'nation') => void;
  tradeWith?: (n: NationId) => void;
  initial?: NavState;
  /** Army orders saved during the Orders stage, not yet in the engine. */
  queuedMilitary?: MilitaryOrders | null;
  /** Fill the screen as the game's background; the selection card becomes a floating window. */
  fullscreen?: boolean;
  /** Full screen only: whether the selection card is showing, and a way to show or hide it. */
  panelOpen?: boolean;
  onPanel?: (open: boolean) => void;
}) {
  const geo = useMemo(() => worldGeometry(), []);
  const marks = useMemo(() => terrainMarks(), []);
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
  const choose = (s: Selection) => {
    setNav((n) => select(n, s));
    if (s) onPanel?.(true);
  };
  const openHarbor = (h: HarborId) => {
    setNav((n) => openSite(n, h));
    onPanel?.(true);
  };

  const latest = [...p.events].reverse().map((e) => (e.visibility.scope === 'PUBLIC' ? momentText(e) : null)).find(Boolean);

  return (
    <div className={`atlas ${fullscreen ? 'fullscreen' : ''}`}>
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
              <radialGradient id="atlas-sea" cx="50%" cy="48%" r="70%">
                <stop offset="0" stopColor="#a9ccd3" />
                <stop offset="1" stopColor="#6f98a6" />
              </radialGradient>
              <pattern id="atlas-waves" width="90" height="46" patternUnits="userSpaceOnUse">
                <path d="M6 14 q8 -7 16 0 t16 0 M50 36 q8 -7 16 0 t16 0" fill="none" stroke="#e9f3f4" strokeWidth="1.6" opacity=".45" />
              </pattern>
              <filter id="atlas-grain" x="0" y="0" width="100%" height="100%">
                <feTurbulence type="fractalNoise" baseFrequency="0.012" numOctaves="3" seed="7" />
                <feColorMatrix values="0 0 0 0 0.42  0 0 0 0 0.31  0 0 0 0 0.16  0 0 0 0.55 -0.12" />
              </filter>
              <clipPath id="atlas-land">
                {CONTINENTS.map((c) => (
                  <path key={c.id} d={pathOf(geo.coasts[c.id]!)} />
                ))}
              </clipPath>
              <symbol id="t-peak" viewBox="-1 -9 20 20">
                <path d="M0 10 L7 -7 L11 0 L13 -3 L18 10 Z" fill="#b8ab90" stroke="#3b3428" strokeWidth="1" strokeLinejoin="round" />
                <path d="M5 -2.5 L7 -7 L9 -2.5 L7.5 -1.5 Z" fill="#fbf8f0" />
                <path d="M7 -7 L8 10" stroke="#8d8068" strokeWidth=".8" />
              </symbol>
              <symbol id="t-tree" viewBox="-1 -9 20 20">
                <path d="M4 8 L9 -6 L14 8 Z" fill="#5d7a3e" stroke="#2f3b22" strokeWidth=".9" strokeLinejoin="round" />
                <path d="M9 8 v2.5" stroke="#5b4330" strokeWidth="1.6" />
                <path d="M-1 9 L3 0 L7 9 Z M11 9 L15 1 L19 9 Z" fill="#6f8b48" stroke="#2f3b22" strokeWidth=".7" strokeLinejoin="round" />
              </symbol>
              <symbol id="t-field" viewBox="-1 -9 20 20">
                <path d="M0 0 L18 -3 L18 8 L0 10 Z" fill="#d9c27a" stroke="#7e6a33" strokeWidth=".8" />
                <path d="M0 3.5 L18 1 M0 7 L18 4.5" stroke="#9a8440" strokeWidth=".7" />
              </symbol>
              <symbol id="t-dune" viewBox="-1 -9 20 20">
                <path d="M0 8 Q5 -1 10 8 M8 6 Q13 -3 19 6" fill="none" stroke="#9a6d2e" strokeWidth="1.3" strokeLinecap="round" />
              </symbol>
              <symbol id="t-hill" viewBox="-1 -9 20 20">
                <path d="M1 8 Q9 -4 17 8" fill="#c9bc93" stroke="#5f5440" strokeWidth="1" />
              </symbol>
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
            <rect x={-WORLD_W} y={-WORLD_H} width={WORLD_W * 3} height={WORLD_H * 3} fill="#6f98a6" />
            <rect width={WORLD_W} height={WORLD_H} fill="url(#atlas-sea)" />
            <rect x={-WORLD_W} y={-WORLD_H} width={WORLD_W * 3} height={WORLD_H * 3} fill="url(#atlas-waves)" pointerEvents="none" />
            {CONTINENTS.map((c) => (
              <g key={`shelf-${c.id}`} pointerEvents="none">
                <path d={pathOf(geo.coasts[c.id]!)} fill="none" stroke="#bfdbdf" strokeWidth={Math.max(26, 18 * u)} strokeLinejoin="round" opacity=".55" />
                <path d={pathOf(geo.coasts[c.id]!)} fill="none" stroke="#e7f2f2" strokeWidth={Math.max(12, 8 * u)} strokeLinejoin="round" opacity=".5" />
                <path d={pathOf(geo.coasts[c.id]!)} fill="#efe3c6" />
              </g>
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
                    if (detail === 'world') return choose({ kind: 'country', id: c.id });
                    // In the region a click zooms into the province; a second click on it just keeps it selected.
                    const last = nav.path.at(-1);
                    if (last?.level === 'province' && last.id === pv.id) return choose({ kind: 'province', id: pv.id });
                    setNav((s) => zoomToProvince(s, pv.id, c.provinces > 1 ? pv.name : c.name, provinceView(pv.polygon)));
                    onPanel?.(true);
                  }}
                >
                  <title>{c.id === pv.country && c.provinces > 1 ? `${pv.name} (${c.name})` : c.name}</title>
                </path>
              );
            })}
            {detail !== 'site' && (
              <g pointerEvents="none" className="atlas-terrain">
                {marks
                  .filter((m) => m.x > cam.x - 30 && m.x < cam.x + cam.w + 30 && m.y > cam.y - 30 && m.y < cam.y + cam.h + 30)
                  .map((m, i) => (
                    <use key={i} href={`#t-${m.kind}`} x={m.x - 13} y={m.y - 13} width={26} height={26} opacity={COUNTRY[geo.byId[m.province]!.country]!.sovereignty.kind === 'player' ? 0.8 : 0.9} />
                  ))}
              </g>
            )}
            <rect x={cam.x} y={cam.y} width={cam.w} height={cam.h} filter="url(#atlas-grain)" clipPath="url(#atlas-land)" pointerEvents="none" />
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
                        <text key={pv.id} x={pv.seed[0]} y={pv.seed[1]} fontSize={(cam.w < 1100 ? 15 : 10) * u} textAnchor="middle" className="atlas-province">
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
            {detail === 'site' && HARBORS.map((h) => <SiteDetail key={`d-${h}`} h={h} coast={geo.coasts[SITES[h].island]!} />)}
            {detail !== 'world' && <NationAssets p={p} me={me} u={u} close={cam.w < 1100} />}
            {detail !== 'world' && <TradeRoutes p={p} me={me} u={u} />}
            {detail !== 'world' && <Battles p={p} u={u} />}
            {detail !== 'world' && <RaidFlags p={p} u={u} />}
            {detail !== 'world' && me && <ArmyPlans p={p} me={me} u={u} queued={queuedMilitary} />}
            {detail !== 'world' &&
              HARBORS.map((h) => {
                const pa = portAt(h);
                const at = detail === 'site' ? { x: pa[0] - FACING[h] * 30, y: pa[1] - 30 } : { x: pa[0], y: pa[1] };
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
        {(!fullscreen || panelOpen) && (
          <aside className={`atlas-panel ${fullscreen ? 'window win-right' : ''}`}>
            {fullscreen && (
              <header className="window-head">
                <b>Map</b>
                <button className="win-x" aria-label="Close" onClick={() => onPanel?.(false)}>
                  ✕
                </button>
              </header>
            )}
            <ContextPanel p={p} me={me} nav={nav} send={send} goTo={goTo} tradeWith={tradeWith} onRegion={() => setNav((s) => zoomToRegion(select(s, s.selected ?? { kind: 'region' })))} onHarbor={openHarbor} onClear={() => choose(null)} queuedMilitary={queuedMilitary} />
          </aside>
        )}
      </div>
      <div className="atlas-chronicle">
        <b>Chronicle</b> <span>{latest ?? `Round ${p.round}: no public events yet.`}</span>
      </div>
    </div>
  );
}

type P2 = [number, number];
const HUB = (n: NationId): P2 => COUNTRY[n]!.center;
const goodsText = (s: Partial<Stock> | undefined) =>
  (['capital', 'grain', 'iron', 'fuel'] as const)
    .filter((k) => (s?.[k] ?? 0) > 0)
    .map((k) => `${s![k]} ${k}`)
    .join(', ') || 'nothing';

export interface AtlasTrade {
  key: string;
  a: NationId;
  b: NationId;
  kind: 'shipped' | 'offer';
  status: string;
  text: string;
  /** Goods each side shipped (capital is paid, not shipped), for the sailing ships. */
  cargo?: { a: Partial<Stock>; b: Partial<Stock> };
  /** v0.5: what raiders did to each side's goods. */
  fates?: Partial<Record<NationId, { outcome: 'CAPTURED' | 'SUNK' | 'REPELLED'; raider: NationId; harbor: HarborId }>>;
}

/**
 * Trades to draw: shipments settled this round (or last round while this one is still being negotiated), which are
 * public, and your own open offers this round, which only you (and the other party) can see.
 */
export function atlasTrades(p: Projection, me: OwnNationView | null): AtlasTrade[] {
  let round = p.round;
  let settled = p.events.filter((e) => e.type === 'TRADE_SETTLED' && e.round === round);
  if (!settled.length && p.phase === 'DIPLOMACY') {
    round = p.round - 1;
    settled = p.events.filter((e) => e.type === 'TRADE_SETTLED' && e.round === round);
  }
  const out: AtlasTrade[] = settled.map((e) => {
    const [a, b] = e.data['parties'] as [NationId, NationId];
    const o = e.data['outbound'] as Partial<Record<NationId, Partial<Stock>>>;
    const goods = (x: Partial<Stock> | undefined) => ({ grain: x?.grain ?? 0, iron: x?.iron ?? 0, fuel: x?.fuel ?? 0 });
    const fates: AtlasTrade['fates'] = {};
    for (const r of p.events) {
      if (r.round !== round || r.data['tradeId'] !== e.data['tradeId']) continue;
      const outcome = r.type === 'SHIPMENT_CAPTURED' ? 'CAPTURED' : r.type === 'SHIPMENT_SUNK' ? 'SUNK' : r.type === 'RAID_REPELLED' ? 'REPELLED' : null;
      if (outcome) fates[r.data['from'] as NationId] = { outcome, raider: r.data['raider'] as NationId, harbor: r.data['harbor'] as HarborId };
    }
    return { key: `s${e.seq}`, a, b, kind: 'shipped', status: round === p.round ? 'shipped this round' : `shipped in round ${round}`, text: `${SHORT[a]} sent ${goodsText(o[a])}; ${SHORT[b]} sent ${goodsText(o[b])}`, cargo: { a: goods(o[a]), b: goods(o[b]) }, fates };
  });
  for (const t of me?.trades ?? []) {
    if (t.round !== p.round || (t.status !== 'PROPOSED' && t.status !== 'LOCKED')) continue;
    const [a, b] = t.parties;
    out.push({ key: t.id, a, b, kind: 'offer', status: t.status === 'LOCKED' ? 'agreed, ships when Negotiate ends' : t.proposer === me!.id ? 'your offer, waiting' : 'offer to you', text: `${SHORT[a]} sends ${goodsText(t.outbound[a])}; ${SHORT[b]} sends ${goodsText(t.outbound[b])}` });
  }
  return out;
}

/** v0.5: a black flag at a harbor whose holder has declared a raid for this round or the next. */
function RaidFlags({ p, u }: { p: Projection; u: number }) {
  const raids = p.events.filter((e) => e.type === 'RAID_DECLARED' && Number(e.data['round']) >= p.round);
  return (
    <g pointerEvents="none" className="raid-flags">
      {raids.map((e, i) => {
        const at = portAt(e.data['harbor'] as HarborId);
        return (
          <g key={e.seq} transform={`translate(${at[0] + 30 * u} ${at[1] - 40 * u - i * 26 * u}) scale(${u})`}>
            <path d="M0 14 V-14" stroke="var(--ink)" strokeWidth="1.6" />
            <path d="M0 -14 h16 l-4 6 l4 6 h-16 Z" fill="#1d1a14" />
            <circle cx="7" cy="-8" r="2.2" fill="#fbf6ea" />
            <text x="20" y="-4" fontSize="10" className="atlas-route-label">
              {SHORT[e.data['nation'] as NationId]} raids {SHORT[e.data['target'] as NationId]} ships (round {String(e.data['round'])})
            </text>
          </g>
        );
      })}
    </g>
  );
}

const reducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * A cargo ship sailing a route once, from the sender to the receiver, then lying at the receiver's quay. With reduced
 * motion it is simply drawn at the quay.
 */
function SailingShip({ path, color, label, u, delay, sink }: { path: string; color: string; label: string; u: number; delay: number; sink?: boolean }) {
  const still = reducedMotion();
  const end = path.split(' ').slice(-2).map(Number) as [number, number];
  const motion = useRef<SVGAnimateMotionElement>(null);
  const [shown, setShown] = useState(still);
  // Start when this ship first appears (SMIL times count from page load, so a later delivery would skip ahead).
  useEffect(() => {
    if (still) return;
    const t = setTimeout(() => {
      setShown(true);
      motion.current?.beginElement?.();
    }, delay * 1000);
    return () => clearTimeout(t);
  }, [still, delay]);
  return (
    <g className={`sailing-ship ${sink ? 'sinking' : ''}`} transform={still ? `translate(${end[0]} ${end[1]})` : undefined} opacity={shown ? 1 : 0} style={sink && !still ? { animationDelay: `${delay + 7}s` } : undefined}>
      {!still && <animateMotion ref={motion} dur="7s" begin="indefinite" fill="freeze" path={path} keySplines="0.4 0 0.6 1" calcMode="spline" keyTimes="0;1" keyPoints="0;1" />}
      <g transform={`scale(${u * 1.6})`}>
        <path d="M-11 2 h22 l-5 6 h-12 Z" fill="#6b4a2b" stroke="var(--ink)" strokeWidth="1" />
        <path d="M0 2 V-15 L10 0 Z" fill={color} stroke="var(--ink)" strokeWidth="1" />
        <path d="M-1 2 V-11 L-8 0 Z" fill="#fbf6ea" stroke="var(--ink)" strokeWidth=".8" />
        <text y={20} textAnchor="middle" className="atlas-route-label" fontSize={8}>
          {label}
        </text>
      </g>
    </g>
  );
}

/** Trade routes across the strait: shipped trades as the sender's dashed colour; offers as a dotted ink line. */
function TradeRoutes({ p, me, u }: { p: Projection; me: OwnNationView | null; u: number }) {
  const list = atlasTrades(p, me);
  return (
    <g className="atlas-routes" pointerEvents="none">
      {list.map((t, i) => {
        const A = HUB(t.a);
        const B = HUB(t.b);
        // Bow each route sideways from the straight line, clear of the harbor islands.
        const bend = (i % 2 ? 1 : -1) * (80 + 26 * Math.floor(i / 2));
        const len = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
        const c: P2 = [(A[0] + B[0]) / 2 - ((B[1] - A[1]) / len) * bend, (A[1] + B[1]) / 2 + ((B[0] - A[0]) / len) * bend];
        const mid: P2 = [(A[0] + 2 * c[0] + B[0]) / 4, (A[1] + 2 * c[1] + B[1]) / 4];
        const d = `M${A[0]} ${A[1]} Q${c[0]} ${c[1]} ${B[0]} ${B[1]}`;
        const back = `M${B[0]} ${B[1]} Q${c[0]} ${c[1]} ${A[0]} ${A[1]}`;
        const offer = t.kind === 'offer';
        const ships = !offer && t.cargo ? ([[t.a, t.cargo.a, d], [t.b, t.cargo.b, back]] as const).filter(([, g]) => goodsText(g) !== 'nothing') : [];
        return (
          <g key={t.key} className={`route ${t.kind}`}>
            <path d={d} fill="none" stroke="#fbf6ea" strokeWidth={(offer ? 5 : 7) * u} opacity=".7" />
            <path d={d} fill="none" stroke={offer ? 'var(--ink)' : COLOR[t.a]} strokeWidth={(offer ? 2.2 : 3.4) * u} strokeDasharray={offer ? `${1.5 * u} ${5 * u}` : `${12 * u} ${7 * u}`} strokeLinecap="round" />
            {ships.map(([from, g, path], k) => {
              const f = t.fates?.[from];
              const start = from === t.a ? A : B;
              const hb = f ? portAt(f.harbor) : null;
              // Raided cargo turns off its route toward the raider's harbor: seized under the raider's flag, or sunk there.
              const raidPath = hb && f!.outcome !== 'REPELLED' ? `M${start[0]} ${start[1]} Q${c[0]} ${c[1]} ${hb[0]} ${hb[1] - 30}` : null;
              const label = !f ? goodsText(g) : f.outcome === 'CAPTURED' ? `${goodsText(g)}: seized by ${SHORT[f.raider]}` : f.outcome === 'SUNK' ? `${goodsText(g)}: sunk` : `${goodsText(g)} (escorted past ${SHORT[f.raider]})`;
              return <SailingShip key={`${t.key}-${from}`} path={raidPath ?? path} color={COLOR[f?.outcome === 'CAPTURED' ? f.raider : from]} label={label} u={u} delay={i * 0.6 + k * 0.3} sink={f?.outcome === 'SUNK'} />;
            })}
            <g transform={`translate(${mid[0]} ${mid[1]}) scale(${u})`} opacity={ships.length ? 0 : 1}>
              <path d="M-9 2 h18 l-4 5 h-10 Z" fill="#6b4a2b" stroke="var(--ink)" strokeWidth="1" />
              <path d="M0 2 V-12 L8 0 Z" fill={offer ? '#fff' : COLOR[t.a]} stroke="var(--ink)" strokeWidth="1" />
              <text y={20} textAnchor="middle" className="atlas-route-label" fontSize={10}>
                {offer ? `${t.status}: ` : ''}
                {t.text}
              </text>
            </g>
          </g>
        );
      })}
    </g>
  );
}

const ASSET_ICON = { farm: grainUrl, mine: ironUrl, well: fuelUrl, factory: factoryUrl } as const;

type AssetKind = 'farm' | 'mine' | 'well' | 'factory';
const ASSET_LABEL: Record<AssetKind, string> = { farm: 'Farm', mine: 'Iron mine', well: 'Oil well', factory: 'Factory' };

/**
 * Where each nation's farms, mines, wells and factories stand: factories in the capital's province, the rest spread
 * over the other provinces. Your own are live; a rival's are the public starting table (their new builds are private).
 */
export function assetPlacements(me: Pick<OwnNationView, 'id' | 'assets'> | null, pub?: Projection['nations']): { nation: NationId; province: string; kind: AssetKind; count: number; live: boolean }[] {
  const geo = worldGeometry();
  const out: { nation: NationId; province: string; kind: AssetKind; count: number; live: boolean }[] = [];
  for (const n of NATIONS) {
    const c = COUNTRY[n]!;
    const provs = geo.provinces.filter((pv) => pv.country === n);
    if (!provs.length) continue;
    const dist = (pv: (typeof provs)[number]) => Math.hypot(pv.seed[0] - c.center[0], pv.seed[1] - c.center[1]);
    const capital = [...provs].sort((a, b) => dist(a) - dist(b))[0]!;
    const others = provs.filter((pv) => pv !== capital);
    // Yours are always live; a rival's are live when buildings are public (v0.5), else its public starting table.
    const known = me?.id === n ? me.assets : pub?.[n]?.assets;
    const live = !!known;
    const start = S.nations[n];
    const counts: Record<AssetKind, number> = known ? { farm: known.farm, mine: known.mine, well: known.well, factory: known.factory } : { farm: start.farms, mine: start.mines, well: start.wells, factory: start.factories };
    const tally = new Map<string, number>();
    let next = 0;
    for (const kind of ['factory', 'mine', 'well', 'farm'] as const) {
      for (let i = 0; i < counts[kind]; i++) {
        const pv = kind === 'factory' || !others.length ? capital : others[next++ % others.length]!;
        const key = `${pv.id}|${kind}`;
        tally.set(key, (tally.get(key) ?? 0) + 1);
      }
    }
    for (const [key, count] of tally) {
      const [province, kind] = key.split('|') as [string, AssetKind];
      out.push({ nation: n, province, kind, count, live });
    }
  }
  return out;
}

/** Badges for every nation's buildings, sized for the screen; named underneath once you zoom in. */
function NationAssets({ p, me, u, close }: { p: Projection; me: OwnNationView | null; u: number; close: boolean }) {
  const geo = worldGeometry();
  const placed = assetPlacements(me, p.nations);
  const perProvince = new Map<string, number>();
  return (
    <g pointerEvents="none" className="atlas-assets">
      {placed.map((a) => {
        const pv = geo.byId[a.province]!;
        const slot = perProvince.get(a.province) ?? 0;
        perProvince.set(a.province, slot + 1);
        const inProv = placed.filter((x) => x.province === a.province).length;
        const x = pv.seed[0] + (slot - (inProv - 1) / 2) * (close ? 90 : 36) * u;
        const y = pv.seed[1] + (close ? 34 : 22) * u;
        const label = `${ASSET_LABEL[a.kind]}${a.count > 1 ? ` ×${a.count}` : ''}`;
        return (
          <g key={`${a.province}-${a.kind}`} transform={`translate(${x} ${y}) scale(${u * (close ? 1.5 : 1)})`} opacity={a.live ? 1 : 0.85} className={`asset asset-${a.kind}`}>
            <circle r="16" fill="#fbf6ea" stroke={COLOR[a.nation]} strokeWidth="3" strokeDasharray={a.live ? undefined : '4 3'} />
            <image href={ASSET_ICON[a.kind]} x="-11" y="-11" width="22" height="22" />
            {a.count > 1 && (
              <g transform="translate(12 -12)">
                <circle r="8" fill="var(--ink)" />
                <text y="3.5" textAnchor="middle" fontSize="10" fill="#fff" fontWeight="700">
                  {a.count}
                </text>
              </g>
            )}
            {close && (
              <text y="30" textAnchor="middle" fontSize="11" className="asset-label">
                {label}
              </text>
            )}
            <title>{a.live ? label : `${label} (known at the start; rivals' new builds are private)`}</title>
          </g>
        );
      })}
    </g>
  );
}

/**
 * Close-up of a free port (decorative). The island rises to bluffs on the strait side, where the town and its quays sit
 * in a cove over deep water; the sheltered back of the island has the beach, fields and woods.
 */
function SiteDetail({ h, coast }: { h: HarborId; coast: P2[] }) {
  const [cx, cy] = SITES[h].at;
  const f = FACING[h];
  const [px, py] = portAt(h);
  const r = Math.max(...coast.map(([x, y]) => Math.hypot(x - cx, y - cy)));
  const inset = (k: number) => pathOf(coast.map(([x, y]) => [cx + (x - cx) * k, cy + (y - cy) * k] as P2));
  const side = (q: P2) => ((q[0] - cx) * f) / r; // 1 = the strait shore, -1 = the sheltered back
  // Bluffs: rock along the strait-facing shore, hachures running inland, a gap left for the cove.
  const cliff = coast.filter((q) => side(q) > 0.15 && Math.hypot(q[0] - px, q[1] - py) > 9);
  const beach = coast.filter((q) => side(q) < -0.25);
  const run = (pts: P2[]) => {
    // Coast points in order, split where the run breaks.
    const runs: P2[][] = [];
    for (const q of pts) {
      const last = runs.at(-1)?.at(-1);
      if (last && Math.hypot(q[0] - last[0], q[1] - last[1]) < 16) runs.at(-1)!.push(q);
      else runs.push([q]);
    }
    return runs.filter((x) => x.length > 1).map((x) => x.map(([a, b], k) => `${k ? 'L' : 'M'}${a} ${b}`).join(' '));
  };
  const toward = (q: P2, k: number): P2 => [q[0] + (cx - q[0]) * k, q[1] + (cy - q[1]) * k];
  const trees: P2[] = [[-0.55, -0.3], [-0.45, -0.45], [-0.35, -0.2], [-0.6, 0.05], [-0.25, -0.5], [-0.15, -0.35], [-0.5, 0.25], [-0.3, 0.35]];
  const fields: P2[] = [[-0.2, 0.2], [-0.05, 0.4]];
  const at = (dx: number, dy: number): P2 => [cx + dx * f * r, cy + dy * r];
  const houses: [number, number, string][] = [[-14, -8, '#b4583a'], [-9, -2, '#8c4a35'], [-15, 3, '#b4583a'], [-8, 8, '#9a5a3c'], [-19, -2, '#8c4a35'], [-21, 8, '#b4583a'], [-13, 13, '#8c4a35']];
  return (
    <g pointerEvents="none" className="site-detail">
      {/* deep water off the bluffs */}
      <ellipse cx={px + f * 26} cy={py} rx={34} ry={44} fill="#1f4f6b" opacity=".32" />
      <ellipse cx={px + f * 22} cy={py} rx={20} ry={28} fill="#173f57" opacity=".35" />
      {['9', '14', '18'].map((d, k) => (
        <text key={d} x={px + f * (16 + k * 11)} y={py - 30 + k * 26} fontSize="5" fill="#dbe9ef" fontStyle="italic" textAnchor="middle">
          {d} fm
        </text>
      ))}
      <path d={pathOf(coast)} fill="#8fa560" />
      <path d={inset(0.7)} fill="#a2b06c" opacity=".8" />
      {run(beach).map((d, k) => (
        <path key={`b${k}`} d={d} stroke="#e4cd92" strokeWidth="6" fill="none" strokeLinecap="round" />
      ))}
      {run(cliff).map((d, k) => (
        <path key={`c${k}`} d={d} stroke="#6e6250" strokeWidth="3.2" fill="none" strokeLinecap="round" />
      ))}
      {cliff.map((q, k) => {
        const [x2, y2] = toward(q, 0.16);
        return <path key={`hc${k}`} d={`M${q[0]} ${q[1]} L${x2} ${y2}`} stroke="#4a4234" strokeWidth=".7" />;
      })}
      {fields.map(([dx, dy], k) => {
        const [x, y] = at(dx, dy);
        return <rect key={`f${k}`} x={x - 7} y={y - 4} width={14} height={8} fill="#c9b765" stroke="#8a7a3c" strokeWidth=".4" transform={`rotate(-12 ${x} ${y})`} />;
      })}
      {trees.map(([dx, dy], k) => {
        const [x, y] = at(dx, dy);
        return (
          <g key={`t${k}`} transform={`translate(${x} ${y})`}>
            <circle r="3.6" fill={k % 2 ? '#5d7a3e' : '#6f8b48'} stroke="#2f3b22" strokeWidth=".4" />
            <circle cx="-1" cy="-1" r="1.4" fill="#8aa75a" />
          </g>
        );
      })}
      {/* the town climbs the slope behind the cove */}
      {houses.map(([dx, dy, roof], k) => (
        <g key={`h${k}`} transform={`translate(${px + dx * f} ${py + dy})`}>
          <rect x={-3.4} y={-2.2} width={6.8} height={5} fill="#f3ead6" stroke="#3b3428" strokeWidth=".4" />
          <path d="M-4 -2.2 L0 -5.6 L4 -2.2 Z" fill={roof} stroke="#3b3428" strokeWidth=".4" />
        </g>
      ))}
      {/* quays run straight out into deep water */}
      <path d={`M${px} ${py - 10} V${py + 10} M${px} ${py - 6} h${f * 16} M${px} ${py + 1} h${f * 20} M${px} ${py + 8} h${f * 14}`} stroke="#7a5a35" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      {/* lighthouse on the headland */}
      <g transform={`translate(${(cliff[0] ?? [px, py - 30])[0] - f * 4} ${(cliff[0] ?? [px, py - 30])[1]})`}>
        <path d="M-5 4 h10 l-2 -3 h-6 Z" fill="#a79c86" />
        <rect x={-2} y={-10} width={4} height={12} fill="#f3ead6" stroke="#3b3428" strokeWidth=".4" />
        <rect x={-2} y={-6} width={4} height={1.8} fill="#b4583a" />
        <rect x={-2} y={-1} width={4} height={1.8} fill="#b4583a" />
        <circle cy={-11.5} r={2} fill="#f2c94c" stroke="#3b3428" strokeWidth=".3" />
      </g>
      {[[24, -4, 1], [30, 10, 0.85], [44, -18, 0.75], [48, 22, 0.8]].map(([dx, dy, k], i) => (
        <g key={`s${i}`} transform={`translate(${px + dx! * f} ${py + dy!}) scale(${k})`}>
          <path d="M-8 0 h16 l-3 3.4 h-10 Z" fill="#6b4a2b" stroke="#3b3428" strokeWidth=".4" />
          <path d="M-1 0 V-12 L6 -1 Z M-2 0 V-9 L-7 -1 Z" fill="#f6f0e2" stroke="#3b3428" strokeWidth=".4" />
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


export interface ArmyPlan {
  kind: 'attack' | 'withdraw';
  from: 'HOME' | HarborId;
  to: 'HOME' | HarborId;
  groups: number;
  /** Attacks: the defence now and whether the planned groups beat it (public armies only). */
  defense?: number;
  enough?: boolean;
  text: string;
}

/**
 * Your saved army orders: in the engine once the army phase runs, or queued on the room while the Orders stage is
 * open (three-phase games save them early).
 */
export const militaryOf = (me: OwnNationView, queued?: MilitaryOrders | null) => me.orders.military ?? queued ?? null;

/** Your saved military orders, grouped into moves: who attacks where and with how many, and who comes home. */
export function armyPlans(p: Projection, me: OwnNationView, queued?: MilitaryOrders | null): ArmyPlan[] {
  const assign = militaryOf(me, queued)?.assignments ?? {};
  const out = new Map<string, ArmyPlan>();
  for (const g of me.groups) {
    const a = assign[g.id];
    if (!a || a === 'HOLD') continue;
    const to = a === 'WITHDRAW' ? 'HOME' : a.attack;
    const key = `${g.location}>${to}`;
    const cur = out.get(key) ?? { kind: a === 'WITHDRAW' ? 'withdraw' : 'attack', from: g.location, to, groups: 0, text: '' };
    cur.groups++;
    out.set(key, cur);
  }
  // Attacks on one harbor combine, whatever post the groups leave from.
  const byTarget = new Map<HarborId, number>();
  for (const x of out.values()) if (x.kind === 'attack') byTarget.set(x.to as HarborId, (byTarget.get(x.to as HarborId) ?? 0) + x.groups);
  for (const x of out.values()) {
    if (x.kind === 'withdraw') {
      x.text = `${x.groups} group${x.groups > 1 ? 's' : ''} coming home from ${SITES[x.from as HarborId].name}`;
      continue;
    }
    const h = x.to as HarborId;
    const chk = attackCheck(p, h);
    const total = byTarget.get(h)!;
    x.defense = chk.defense;
    x.enough = total >= chk.groupsNeeded;
    x.text = `Attack ${SITES[h].name} with ${total} group${total > 1 ? 's' : ''} (${total} fuel): defence ${chk.defense}, ${x.enough ? 'enough to win if no one else attacks' : `needs ${chk.groupsNeeded}`}`;
  }
  return [...out.values()];
}

export interface Battle {
  harbor: HarborId;
  round: number;
  text: string;
  captured: boolean;
}

/** Fighting at the harbors in the latest round that had any (public). */
export function battles(p: Projection): Battle[] {
  const kinds = ['HARBOR_CAPTURED', 'ATTACK_REPELLED'];
  const fights = p.events.filter((e) => kinds.includes(e.type));
  const last = fights.at(-1)?.round;
  return fights
    .filter((e) => e.round === last)
    .map((e) => ({ harbor: e.data['harbor'] as HarborId, round: e.round, text: momentText(e) ?? e.type, captured: e.type === 'HARBOR_CAPTURED' }));
}

const placeOf = (me: NationId, x: 'HOME' | HarborId): P2 => (x === 'HOME' ? HUB(me) : portAt(x));

/** Your planned moves: solid arrows for attacks (gold if enough, hollow red if not), dotted for groups coming home. */
function ArmyPlans({ p, me, u, queued }: { p: Projection; me: OwnNationView; u: number; queued?: MilitaryOrders | null }) {
  const plans = armyPlans(p, me, queued);
  return (
    <g className="atlas-army" pointerEvents="none">
      <defs>
        <marker id="atlas-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M0 0 L10 5 L0 10 Z" fill="var(--ink)" />
        </marker>
      </defs>
      {plans.map((x, i) => {
        const A = placeOf(me.id, x.from);
        const B = placeOf(me.id, x.to);
        const len = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
        // Stop short of the medallion so the arrowhead stays visible.
        const stop = x.to === 'HOME' ? 0 : 40 * Math.min(1, u * 1.4);
        const E: P2 = [B[0] - ((B[0] - A[0]) / len) * stop, B[1] - ((B[1] - A[1]) / len) * stop];
        const c: P2 = [(A[0] + E[0]) / 2 + ((E[1] - A[1]) / len) * 60, (A[1] + E[1]) / 2 - ((E[0] - A[0]) / len) * 60];
        const d = `M${A[0]} ${A[1]} Q${c[0]} ${c[1]} ${E[0]} ${E[1]}`;
        const mid: P2 = [(A[0] + 2 * c[0] + E[0]) / 4, (A[1] + 2 * c[1] + E[1]) / 4];
        const attack = x.kind === 'attack';
        return (
          <g key={i} className={`plan ${x.kind} ${attack ? (x.enough ? 'enough' : 'short') : ''}`}>
            <path d={d} fill="none" stroke="#fbf6ea" strokeWidth={8 * u} opacity=".75" />
            <path d={d} fill="none" stroke={COLOR[me.id]} strokeWidth={(attack ? 4 : 2.5) * u} strokeDasharray={attack ? undefined : `${2 * u} ${5 * u}`} markerEnd="url(#atlas-arrow)" />
            <g transform={`translate(${mid[0]} ${mid[1]}) scale(${u})`}>
              <rect x={-12} y={-12} width={24} height={20} rx={4} fill={attack ? (x.enough ? '#e6c06a' : '#fff') : '#fff'} stroke={attack && !x.enough ? '#a8432c' : 'var(--ink)'} strokeWidth={attack && !x.enough ? 2 : 1} strokeDasharray={attack && !x.enough ? '3 2' : undefined} />
              <text y={3} textAnchor="middle" fontSize={11} fontWeight={700}>
                {attack ? '⚔' : '⌂'} {x.groups}
              </text>
              <text y={22} textAnchor="middle" className="atlas-route-label" fontSize={9.5}>
                {x.text}
              </text>
            </g>
          </g>
        );
      })}
    </g>
  );
}

/** Crossed swords at harbors that saw fighting in the latest such round. */
function Battles({ p, u }: { p: Projection; u: number }) {
  return (
    <g className="atlas-battles" pointerEvents="none">
      {battles(p).map((b, i) => {
        const [x, y] = portAt(b.harbor);
        return (
          <g key={i} transform={`translate(${x - 34 * u} ${y - 30 * u}) scale(${u})`}>
            <circle r={11} fill={b.captured ? '#a8432c' : '#fbf6ea'} stroke="var(--ink)" strokeWidth={1.4} />
            <text y={4} textAnchor="middle" fontSize={12} fill={b.captured ? '#fff' : 'var(--ink)'}>
              ⚔
            </text>
            <title>{`Round ${b.round}: ${b.text}`}</title>
          </g>
        );
      })}
    </g>
  );
}

/** Your task groups, where they are, and what your saved Orders do with them. */
function YourArmy({ p, me, goTo, queued }: { p: Projection; me: OwnNationView; goTo?: (t: 'trade' | 'harbors' | 'orders' | 'nation') => void; queued?: MilitaryOrders | null }) {
  const assign = militaryOf(me, queued)?.assignments ?? {};
  const plans = armyPlans(p, me, queued);
  const where = (l: 'HOME' | HarborId) => (l === 'HOME' ? 'at home' : `at ${SITES[l].name}`);
  const what = (a: (typeof assign)[string] | undefined) => (!a || a === 'HOLD' ? 'holds' : a === 'WITHDRAW' ? 'comes home' : `attacks ${SITES[a.attack].name}`);
  return (
    <div className="card-inner">
      <p className="ctx-kicker">Your task groups</p>
      {me.groups.map((g, i) => (
        <p key={g.id} className="army-line">
          <span className="army-token" style={{ background: COLOR[me.id] }} /> Group {i + 1} {where(g.location)}: {what(assign[g.id])}
        </p>
      ))}
      {plans.filter((x) => x.kind === 'attack').map((x, i) => (
        <p key={i} className={`review-line ${x.enough ? 'ok' : 'short'}`}>
          <b>Review:</b> {x.text}. Rivals' orders are private, so this can change.
        </p>
      ))}
      <small>From your saved Orders{militaryOf(me, queued) ? '' : ' (none saved yet: every group holds)'}. Plan and change them in Orders.</small>
      {goTo && p.phase === 'DOMESTIC' && (
        <button className="btn ghost small" onClick={() => goTo('orders')}>
          Plan in Orders
        </button>
      )}
    </div>
  );
}


/** Your trades with one nation: this round's offers and the shipments so far (public). */
function TradesWith({ p, me, n }: { p: Projection; me: OwnNationView; n: NationId }) {
  const now = atlasTrades(p, me).filter((t) => (t.a === n || t.b === n) && (t.a === me.id || t.b === me.id));
  const shipped = p.events.filter((e) => e.type === 'TRADE_SETTLED' && (e.data['parties'] as NationId[]).includes(n) && (e.data['parties'] as NationId[]).includes(me.id)).length;
  return (
    <div className="card-inner">
      <p className="ctx-kicker">You and {SHORT[n]}</p>
      {now.length ? (
        now.map((t) => (
          <p key={t.key} className={`trade-line ${t.kind}`}>
            <b>{t.status}</b>: {t.text}
          </p>
        ))
      ) : (
        <p className="ctx-meta">No open offers this round.</p>
      )}
      <small>
        {shipped} trade{shipped === 1 ? '' : 's'} shipped between you so far.
      </small>
    </div>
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
  queuedMilitary,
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
  queuedMilitary?: MilitaryOrders | null;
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
        {battles(p)
          .filter((b) => b.harbor === sel.id)
          .map((b, i) => (
            <p key={i} className="review-line short">
              <b>Round {b.round}:</b> {b.text}
            </p>
          ))}
        {me &&
          armyPlans(p, me, queuedMilitary)
            .filter((x) => x.to === sel.id || x.from === sel.id)
            .map((x, i) => (
              <p key={i} className={`review-line ${x.kind === 'withdraw' || x.enough ? 'ok' : 'short'}`}>
                <b>Your saved order:</b> {x.text}.
              </p>
            ))}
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
          <>
            <NationCard p={p} me={me} n={n} goTo={goTo} tradeWith={tradeWith} onClose={onClear} />
            {me && n !== me.id && <TradesWith p={p} me={me} n={n} />}
            {me && n === me.id && <YourArmy p={p} me={me} goTo={goTo} queued={queuedMilitary} />}
          </>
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

