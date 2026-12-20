/**
 * Deterministic geometry for the canonical world (src/map/world.ts): roughened coastlines, provinces as Voronoi
 * cells of each continent clipped to its coast, province adjacency, and the borders between countries.
 * Same input, same output: no randomness outside the seeded generator below.
 */
import { CONTINENTS, COUNTRIES, TERRAIN, type Country, type Pt, type Terrain } from './world.js';

export interface Province {
  id: string;
  country: string;
  name: string;
  seed: Pt;
  polygon: Pt[];
  /** Provinces sharing a land border (same continent). */
  neighbors: string[];
  area: number;
}

export interface WorldGeometry {
  coasts: Record<string, Pt[]>;
  provinces: Province[];
  byId: Record<string, Province>;
  /** Border segments between different countries, per continent (drawn clipped to that coast). */
  countryBorders: Record<string, [Pt, Pt][]>;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Midpoint displacement then one Chaikin pass: an organic closed coastline from a coarse outline. */
export function roughen(outline: Pt[], rough: number, key: string): Pt[] {
  const rnd = mulberry32(hash(key));
  let pts = outline.slice();
  for (let it = 0; it < 3; it++) {
    const next: Pt[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i]!;
      const b = pts[(i + 1) % pts.length]!;
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len = Math.hypot(dx, dy);
      const off = (rnd() - 0.5) * rough * len;
      next.push(a, [(a[0] + b[0]) / 2 + (-dy / (len || 1)) * off, (a[1] + b[1]) / 2 + (dx / (len || 1)) * off]);
    }
    pts = next;
  }
  const smooth: Pt[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    smooth.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
  }
  return smooth.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]);
}

export function area(poly: Pt[]): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
}

export function pointInPolygon([x, y]: Pt, poly: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!;
    const [xj, yj] = poly[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Voronoi cell of seed i within a box, as a convex polygon whose edges carry the neighbor seed index (-1 = box). */
function voronoiCell(seeds: Pt[], i: number, box: [number, number, number, number]): { pts: Pt[]; labels: number[] } {
  const [x0, y0, x1, y1] = box;
  let pts: Pt[] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  let labels = [-1, -1, -1, -1];
  const s = seeds[i]!;
  for (let j = 0; j < seeds.length; j++) {
    if (j === i) continue;
    const t = seeds[j]!;
    // Keep points closer to s than to t: n·p <= c.
    const n: Pt = [t[0] - s[0], t[1] - s[1]];
    const c = (t[0] * t[0] + t[1] * t[1] - s[0] * s[0] - s[1] * s[1]) / 2;
    const inside = (p: Pt) => n[0] * p[0] + n[1] * p[1] <= c + 1e-9;
    const cut = (a: Pt, b: Pt): Pt => {
      const da = n[0] * a[0] + n[1] * a[1] - c;
      const db = n[0] * b[0] + n[1] * b[1] - c;
      const k = da / (da - db);
      return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
    };
    const op: Pt[] = [];
    const ol: number[] = [];
    for (let k = 0; k < pts.length; k++) {
      const a = pts[k]!;
      const b = pts[(k + 1) % pts.length]!;
      const l = labels[k]!;
      if (inside(a)) {
        op.push(a);
        ol.push(l);
        if (!inside(b)) {
          op.push(cut(a, b));
          ol.push(j);
        }
      } else if (inside(b)) {
        op.push(cut(a, b));
        ol.push(l);
      }
    }
    pts = op;
    labels = ol;
    if (!pts.length) break;
  }
  return { pts, labels };
}

/** Sutherland–Hodgman: clip any polygon (the coast) to a convex polygon (a cell). */
function clipToConvex(subject: Pt[], clip: Pt[]): Pt[] {
  const sign = Math.sign(area(clip)) || 1;
  let out = subject;
  for (let i = 0; i < clip.length && out.length; i++) {
    const a = clip[i]!;
    const b = clip[(i + 1) % clip.length]!;
    const side = (p: Pt) => sign * ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]));
    const input = out;
    out = [];
    for (let k = 0; k < input.length; k++) {
      const p = input[k]!;
      const q = input[(k + 1) % input.length]!;
      const sp = side(p);
      const sq = side(q);
      if (sp >= 0) out.push(p);
      if ((sp >= 0) !== (sq >= 0)) {
        const t = sp / (sp - sq);
        out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
      }
    }
  }
  return out;
}

function seedsOf(c: Country): Pt[] {
  if (c.provinces === 1) return [c.center];
  const rnd = mulberry32(hash(`seeds:${c.id}`));
  const out: Pt[] = [];
  for (let k = 0; k < c.provinces; k++) {
    // Evenly around the center with jitter, so provinces share the country's area.
    const ang = (k / c.provinces) * Math.PI * 2 + rnd() * 0.8;
    const r = c.spread * (0.45 + rnd() * 0.5);
    out.push([c.center[0] + Math.cos(ang) * r, c.center[1] + Math.sin(ang) * r]);
  }
  return out;
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];

let cache: WorldGeometry | null = null;

export function worldGeometry(): WorldGeometry {
  if (cache) return cache;
  const coasts: Record<string, Pt[]> = {};
  const provinces: Province[] = [];
  const countryBorders: Record<string, [Pt, Pt][]> = {};
  for (const cont of CONTINENTS) {
    const coast = roughen(cont.outline, cont.rough, cont.id);
    coasts[cont.id] = coast;
    const members = COUNTRIES.filter((c) => c.continent === cont.id);
    const seeds: { pt: Pt; country: Country; k: number }[] = members.flatMap((c) => seedsOf(c).map((pt, k) => ({ pt, country: c, k })));
    const xs = coast.map((p) => p[0]);
    const ys = coast.map((p) => p[1]);
    const box: [number, number, number, number] = [Math.min(...xs) - 50, Math.min(...ys) - 50, Math.max(...xs) + 50, Math.max(...ys) + 50];
    const pts = seeds.map((s) => s.pt);
    const ids = seeds.map((s) => `${s.country.id}-${s.k + 1}`);
    const borders: [Pt, Pt][] = [];
    seeds.forEach((s, i) => {
      const cell = voronoiCell(pts, i, box);
      const polygon = clipToConvex(coast, cell.pts);
      const neighbors = new Set<string>();
      cell.labels.forEach((l, e) => {
        if (l < 0) return;
        const a = cell.pts[e]!;
        const b = cell.pts[(e + 1) % cell.pts.length]!;
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1) return;
        // Adjacent only if the shared edge touches land: its midpoint or either end lies inside the coast.
        const mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        if (![a, b, mid].some((p) => pointInPolygon(p, coast))) return;
        neighbors.add(ids[l]!);
        if (l > i && seeds[l]!.country.id !== s.country.id) borders.push([a, b]);
      });
      const name = s.country.provinceNames?.[s.k] ?? (s.country.provinces === 1 ? s.country.name : `${s.country.name} ${ROMAN[s.k]}`);
      provinces.push({ id: ids[i]!, country: s.country.id, name, seed: s.pt, polygon, neighbors: [...neighbors].sort(), area: Math.abs(area(polygon)) });
    });
    countryBorders[cont.id] = borders;
  }
  // Keep adjacency symmetric (a sliver can make one side see the edge and not the other).
  const byId = Object.fromEntries(provinces.map((p) => [p.id, p]));
  for (const p of provinces) for (const n of p.neighbors) if (!byId[n]!.neighbors.includes(p.id)) byId[n]!.neighbors = [...byId[n]!.neighbors, p.id].sort();
  cache = { coasts, provinces, byId, countryBorders };
  return cache;
}

export const pathOf = (poly: Pt[]) => (poly.length ? `M${poly.map((p) => `${p[0]} ${p[1]}`).join('L')}Z` : '');

export interface TerrainMark {
  x: number;
  y: number;
  kind: 'peak' | 'tree' | 'field' | 'dune' | 'hill';
  province: string;
}

let terrainCache: TerrainMark[] | null = null;

/** Decorative terrain marks inside each province, placed by seeded sampling (same every time). */
export function terrainMarks(): TerrainMark[] {
  if (terrainCache) return terrainCache;
  const g = worldGeometry();
  const out: TerrainMark[] = [];
  const pick: Record<Terrain, TerrainMark['kind'][]> = {
    mountains: ['peak', 'peak', 'peak', 'hill', 'tree'],
    forest: ['tree', 'tree', 'tree', 'hill'],
    fields: ['field', 'field', 'tree', 'hill'],
    dunes: ['dune', 'dune', 'dune', 'hill'],
    mixed: ['tree', 'hill', 'field', 'peak'],
    tundra: ['hill', 'peak'],
  };
  for (const p of g.provinces) {
    if (p.area < 8000) continue;
    const rnd = mulberry32(hash(`terrain:${p.id}`));
    const kinds = pick[TERRAIN[p.country] ?? 'mixed'];
    const xs = p.polygon.map((q) => q[0]);
    const ys = p.polygon.map((q) => q[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const want = Math.min(9, Math.max(2, Math.round(p.area / 9000)));
    const placed: Pt[] = [];
    for (let tries = 0; placed.length < want && tries < want * 25; tries++) {
      const pt: Pt = [x0 + rnd() * (x1 - x0), y0 + rnd() * (y1 - y0)];
      if (!pointInPolygon(pt, p.polygon)) continue;
      // Keep clear of the label at the seed and of other marks.
      if (Math.hypot(pt[0] - p.seed[0], pt[1] - p.seed[1]) < 34) continue;
      if (placed.some((q) => Math.hypot(q[0] - pt[0], q[1] - pt[1]) < 38)) continue;
      // Not right on the coast.
      if (p.polygon.some((q) => Math.hypot(q[0] - pt[0], q[1] - pt[1]) < 16)) continue;
      placed.push(pt);
      out.push({ x: Math.round(pt[0]), y: Math.round(pt[1]), kind: kinds[Math.floor(rnd() * kinds.length)]!, province: p.id });
    }
  }
  terrainCache = out;
  return out;
}
