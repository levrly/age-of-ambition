/**
 * Atlas navigation: where the player is looking (breadcrumbs and camera) and what is selected. Pure functions, so
 * the path World → Meridian Strait → a harbor and back is tested without a browser.
 */
import type { HarborId } from '../scenario/meridian-strait.v0_1.js';
import { REGION, SITES, WORLD_RECT, type Rect } from './world.js';

export type Crumb =
  | { level: 'world'; label: string }
  | { level: 'region'; label: string }
  | { level: 'province'; id: string; label: string; bounds: Rect }
  | { level: 'site'; id: HarborId; label: string };

export type Selection = { kind: 'country'; id: string } | { kind: 'province'; id: string } | { kind: 'site'; id: HarborId } | { kind: 'region' } | null;

export interface NavState {
  path: Crumb[];
  selected: Selection;
  /** The view the camera is heading to (the view of the last crumb, or a free pan/zoom). */
  camera: Rect;
}

const WORLD: Crumb = { level: 'world', label: 'World' };
const REGION_CRUMB: Crumb = { level: 'region', label: REGION.name };

export function boundsOf(c: Crumb): Rect {
  return c.level === 'world' ? WORLD_RECT : c.level === 'region' ? REGION.bounds : c.level === 'province' ? c.bounds : SITES[c.id].bounds;
}

export function initialNav(startAt: 'world' | 'region' = 'region'): NavState {
  const path = startAt === 'world' ? [WORLD] : [WORLD, REGION_CRUMB];
  return { path, selected: null, camera: boundsOf(path.at(-1)!) };
}

export function zoomToRegion(s: NavState): NavState {
  const path = [WORLD, REGION_CRUMB];
  return { ...s, path, camera: REGION.bounds };
}

/** Zoom to one province of the region; it becomes the selection. `bounds` frames it (see provinceView). */
export function zoomToProvince(s: NavState, id: string, label: string, bounds: Rect): NavState {
  const path: Crumb[] = [WORLD, REGION_CRUMB, { level: 'province', id, label, bounds }];
  return { ...s, path, selected: { kind: 'province', id }, camera: bounds };
}

/** A camera on a province: its outline with room around it, at the region's shape, never so close that it becomes a harbor close-up. */
export function provinceView(polygon: [number, number][]): Rect {
  const xs = polygon.map((p) => p[0]);
  const ys = polygon.map((p) => p[1]);
  const bx = Math.min(...xs);
  const by = Math.min(...ys);
  const bw = Math.max(...xs) - bx;
  const bh = Math.max(...ys) - by;
  const aspect = REGION.bounds.h / REGION.bounds.w;
  let w = Math.max(bw * 1.6, 480);
  if (w * aspect < bh * 1.6) w = (bh * 1.6) / aspect;
  const h = w * aspect;
  return { x: bx + bw / 2 - w / 2, y: by + bh / 2 - h / 2, w, h };
}

/** Open a harbor close up; the harbor becomes the selection. */
export function openSite(s: NavState, h: HarborId): NavState {
  const path: Crumb[] = [WORLD, REGION_CRUMB, { level: 'site', id: h, label: SITES[h].name }];
  return { path, selected: { kind: 'site', id: h }, camera: SITES[h].bounds };
}

/** One level up; the selection stays, so the same place is still highlighted. */
export function goUp(s: NavState): NavState {
  if (s.path.length <= 1) return s;
  const path = s.path.slice(0, -1);
  return { ...s, path, camera: boundsOf(path.at(-1)!) };
}

export function goToCrumb(s: NavState, i: number): NavState {
  if (i < 0 || i >= s.path.length) return s;
  const path = s.path.slice(0, i + 1);
  return { ...s, path, camera: boundsOf(path.at(-1)!) };
}

export function select(s: NavState, sel: Selection): NavState {
  return { ...s, selected: sel };
}

/** Free pan or zoom: the camera moves; breadcrumbs follow only when the view leaves their scale. */
export function moveCamera(s: NavState, camera: Rect): NavState {
  let path = s.path;
  if (detailFor(camera.w) === 'world' && path.length > 1) path = [WORLD];
  else if (detailFor(camera.w) !== 'site' && path.at(-1)?.level === 'site') path = path.slice(0, -1);
  return { ...s, path, camera };
}

/** What the map shows at a camera width: countries at world scale, provinces and harbors in a region, miniatures at a site. */
export function detailFor(w: number): 'world' | 'region' | 'site' {
  return w > 2200 ? 'world' : w > 420 ? 'region' : 'site';
}
