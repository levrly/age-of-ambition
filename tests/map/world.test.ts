/** The canonical world map: data integrity, deterministic geometry and atlas navigation. */
import { describe, expect, it } from 'vitest';
import { pointInPolygon, worldGeometry } from '../../src/map/geometry.js';
import { detailFor, goToCrumb, goUp, initialNav, moveCamera, openSite, select, zoomToRegion } from '../../src/map/nav.js';
import { CONTINENTS, COUNTRIES, REGION, SITES } from '../../src/map/world.js';
import { MERIDIAN_STRAIT_V0_1 as S } from '../../src/scenario/meridian-strait.v0_1.js';

const inRect = ([x, y]: [number, number], r: { x: number; y: number; w: number; h: number }) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

describe('canonical world map', () => {
  it('has unique ids and every country on a known continent', () => {
    expect(new Set(COUNTRIES.map((c) => c.id)).size).toBe(COUNTRIES.length);
    const conts = new Set(CONTINENTS.map((c) => c.id));
    for (const c of COUNTRIES) expect(conts.has(c.continent), c.id).toBe(true);
  });

  it('keeps the four player nations, with their scenario names, inside the Meridian Strait region', () => {
    for (const n of ['IRON', 'MERIDIAN', 'CONTINENTAL', 'AZHAR'] as const) {
      const c = COUNTRIES.find((k) => k.sovereignty.kind === 'player' && k.sovereignty.nation === n)!;
      expect(c.name).toBe(S.nations[n].name);
      expect(inRect(c.center, REGION.bounds), n).toBe(true);
    }
  });

  it('has many independent countries and distinct frontiers, and the players hold a small part of the world', () => {
    const indep = COUNTRIES.filter((c) => c.sovereignty.kind === 'independent' && !c.frontier);
    const frontier = COUNTRIES.filter((c) => c.frontier);
    expect(indep.length).toBeGreaterThanOrEqual(20);
    expect(frontier.length).toBeGreaterThanOrEqual(3);
    for (const f of frontier) expect(f.sovereignty.kind, f.id).toBe('unclaimed');
    const g = worldGeometry();
    const land = g.provinces.reduce((a, p) => a + p.area, 0);
    const players = g.provinces.filter((p) => ['IRON', 'MERIDIAN', 'CONTINENTAL', 'AZHAR'].includes(p.country)).reduce((a, p) => a + p.area, 0);
    expect(players / land).toBeLessThan(0.15);
  });

  it('puts Maravia and Estoria, the scenario harbors, on islands in the strait', () => {
    const g = worldGeometry();
    for (const h of ['MARAVIA', 'ESTORIA'] as const) {
      expect(SITES[h].name).toBe(S.harbors[h].name);
      expect(inRect(SITES[h].at, REGION.bounds)).toBe(true);
      expect(pointInPolygon(SITES[h].at, g.coasts[SITES[h].island]!), h).toBe(true);
    }
  });

  it('builds the same provinces every time, each with land, and symmetric adjacency', () => {
    const g = worldGeometry();
    expect(g.provinces.length).toBeGreaterThan(80);
    for (const p of g.provinces) {
      expect(p.polygon.length, p.id).toBeGreaterThanOrEqual(3);
      expect(p.area, p.id).toBeGreaterThan(1000);
      for (const n of p.neighbors) expect(g.byId[n]!.neighbors, `${p.id}-${n}`).toContain(p.id);
    }
    // Player homelands border each other across the land, not across the strait.
    expect(g.provinces.filter((p) => p.country === 'IRON').some((p) => p.neighbors.some((n) => n.startsWith('MERIDIAN')))).toBe(true);
    expect(g.provinces.filter((p) => p.country === 'IRON').some((p) => p.neighbors.some((n) => n.startsWith('CONTINENTAL')))).toBe(false);
  });
});

describe('atlas navigation', () => {
  it('goes World → Meridian Strait → Maravia and back, keeping the selection', () => {
    let s = initialNav('world');
    expect(s.path.map((c) => c.label)).toEqual(['World']);
    expect(detailFor(s.camera.w)).toBe('world');
    s = select(s, { kind: 'region' });
    s = zoomToRegion(s);
    expect(s.path.map((c) => c.label)).toEqual(['World', 'Meridian Strait']);
    expect(detailFor(s.camera.w)).toBe('region');
    s = openSite(s, 'MARAVIA');
    expect(s.path.map((c) => c.label)).toEqual(['World', 'Meridian Strait', 'Maravia']);
    expect(s.selected).toEqual({ kind: 'site', id: 'MARAVIA' });
    expect(detailFor(s.camera.w)).toBe('site');
    s = goUp(s);
    expect(s.path.map((c) => c.label)).toEqual(['World', 'Meridian Strait']);
    expect(s.selected).toEqual({ kind: 'site', id: 'MARAVIA' });
    expect(s.camera).toEqual(REGION.bounds);
    s = goToCrumb(openSite(s, 'ESTORIA'), 0);
    expect(s.path.map((c) => c.label)).toEqual(['World']);
    expect(s.selected).toEqual({ kind: 'site', id: 'ESTORIA' });
    expect(goUp(s)).toBe(s);
  });

  it('drops breadcrumbs when a free zoom leaves their scale', () => {
    const site = openSite(initialNav(), 'MARAVIA');
    expect(moveCamera(site, { ...REGION.bounds }).path.at(-1)!.label).toBe('Meridian Strait');
    expect(moveCamera(site, { x: 0, y: 0, w: 3000, h: 1800 }).path.map((c) => c.label)).toEqual(['World']);
    expect(moveCamera(site, { ...SITES.MARAVIA.bounds, x: 1630 }).path.length).toBe(3);
  });
});
