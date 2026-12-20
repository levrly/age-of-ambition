/** The atlas renders each scale from the live projection, with real harbor actions and no rival secrets. */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { armyPlans, Atlas, atlasTrades, battles } from '../../src/client/Atlas.js';
import { createGame } from '../../src/engine/engine.js';
import { projectFor } from '../../src/engine/projection.js';
import { initialNav, openSite, select, zoomToRegion } from '../../src/map/nav.js';
import { NATION_IDS } from '../../src/scenario/meridian-strait.v0_1.js';
import { RULES_V0_2 } from '../../src/scenario/rulesets.js';

const render = (g: ReturnType<typeof createGame>, n: (typeof NATION_IDS)[number], initial = initialNav()) => {
  const p = projectFor(g, n);
  return renderToStaticMarkup(createElement(Atlas, { p, me: p.me, initial }));
};

describe('atlas', () => {
  it('world scale shows independent countries, frontiers and the scenario region', () => {
    const html = render(createGame(RULES_V0_2.version), 'IRON', initialNav('world'));
    expect(html).toContain('Valen Republic');
    expect(html).toContain('Southern Wilds (frontier)');
    expect(html).toContain('Meridian Strait · current scenario');
    expect(html).toContain('aria-current="location">World<');
  });

  it('Maravia close up shows the engine harbor actions with real costs', () => {
    const g = createGame(RULES_V0_2.version);
    const html = render(g, 'MERIDIAN', openSite(zoomToRegion(initialNav('world')), 'MARAVIA'));
    expect(html).toContain('Maravia harbor');
    expect(html).toContain('Secured access');
    expect(html).toContain('3 capital');
    expect(html).toContain('>Meridian Strait<');
    expect(html).toContain('aria-current="location">Maravia<');
  });

  it('labels systems that do not exist yet as planned', () => {
    const s = select(initialNav(), { kind: 'country', id: 'VALEN' });
    expect(render(createGame(RULES_V0_2.version), 'AZHAR', s)).toContain('Diplomacy with independent countries is not part of this scenario yet.');
    const f = select(initialNav(), { kind: 'country', id: 'WILDS' });
    expect(render(createGame(RULES_V0_2.version), 'AZHAR', f)).toContain('Exploration and settlement are not part of this scenario yet.');
  });

  for (const n of NATION_IDS) {
    it(`renders the same for ${n} whatever rivals privately hold`, () => {
      const g = createGame(RULES_V0_2.version);
      const h = structuredClone(g);
      for (const r of NATION_IDS.filter((x) => x !== n)) {
        h.nations[r].inventory.fuel += 7;
        h.nations[r].inventory.capital = 0;
      }
      const at = openSite(initialNav(), 'ESTORIA');
      expect(render(h, n)).toBe(render(g, n));
      expect(render(h, n, at)).toBe(render(g, n, at));
    });
  }
});

describe('atlas trade', () => {
  it('draws a shipped trade as a route and lists it in the nation panel', () => {
    const p = projectFor(createGame(RULES_V0_2.version), 'MERIDIAN');
    p.events.push({
      seq: 9999,
      round: p.round,
      phase: 'DIPLOMACY',
      type: 'TRADE_SETTLED',
      visibility: { scope: 'PUBLIC' },
      deltas: [],
      data: { parties: ['MERIDIAN', 'AZHAR'], outbound: { MERIDIAN: { capital: 2 }, AZHAR: { fuel: 1 } } },
    } as never);
    const list = atlasTrades(p, p.me);
    expect(list).toHaveLength(1);
    expect(list[0]!.text).toBe('Meridian sent 2 capital; Azhar sent 1 fuel');
    const html = renderToStaticMarkup(createElement(Atlas, { p, me: p.me, initial: initialNav() }));
    expect(html).toContain('class="route shipped"');
    const panel = renderToStaticMarkup(createElement(Atlas, { p, me: p.me, initial: select(initialNav(), { kind: 'country', id: 'AZHAR' }) }));
    expect(panel).toContain('trade-line shipped');
    expect(panel).toContain('1 trade shipped between you so far');
  });
});

describe('atlas armies', () => {
  const withOrders = (assign: (ids: string[]) => Record<string, unknown>, extraGroup = false) => {
    const p = projectFor(createGame(RULES_V0_2.version), 'IRON');
    if (extraGroup) p.me!.groups.push({ ...p.me!.groups[0]!, id: 'IRON-G9' });
    p.me!.orders.military = { assignments: assign(p.me!.groups.map((g) => g.id)) } as never;
    return p;
  };

  it('reviews a planned attack against the public defence', () => {
    const one = withOrders((ids) => ({ [ids[0]!]: { attack: 'MARAVIA' } }));
    const [a] = armyPlans(one, one.me!);
    expect(a).toMatchObject({ kind: 'attack', to: 'MARAVIA', groups: 1, defense: 1, enough: false });
    expect(a!.text).toContain('needs 2');
    const two = withOrders((ids) => Object.fromEntries(ids.map((id) => [id, { attack: 'MARAVIA' }])), true);
    const [b] = armyPlans(two, two.me!);
    expect(b).toMatchObject({ groups: 2, enough: true });
    const html = renderToStaticMarkup(createElement(Atlas, { p: two, me: two.me, initial: select(initialNav(), { kind: 'country', id: 'IRON' }) }));
    expect(html).toContain('class="plan attack enough"');
    expect(html).toContain('Your task groups');
    expect(html).toContain('Review:');
  });

  it('shows army orders queued during the Orders stage, before the engine has them', () => {
    const p = projectFor(createGame(RULES_V0_2.version), 'IRON');
    expect(p.me!.orders.military).toBeNull();
    const queued = { assignments: { [p.me!.groups[0]!.id]: { attack: 'ESTORIA' as const } } };
    expect(armyPlans(p, p.me!, queued)[0]).toMatchObject({ kind: 'attack', to: 'ESTORIA', groups: 1 });
    const html = renderToStaticMarkup(createElement(Atlas, { p, me: p.me, initial: initialNav(), queuedMilitary: queued }));
    expect(html).toContain('class="plan attack short"');
  });

  it('holding groups draw nothing; fighting shows at the harbor', () => {
    const p = withOrders((ids) => ({ [ids[0]!]: 'HOLD' }));
    expect(armyPlans(p, p.me!)).toEqual([]);
    p.events.push({ seq: 9998, round: 1, phase: 'RESOLUTION', type: 'HARBOR_CAPTURED', visibility: { scope: 'PUBLIC' }, deltas: [], data: { harbor: 'ESTORIA', by: 'AZHAR', from: 'NEUTRAL', strength: 2, defense: 1 } } as never);
    expect(battles(p)).toEqual([{ harbor: 'ESTORIA', round: 1, text: 'Azhar captured Estoria from the neutral garrison.', captured: true }]);
    const html = renderToStaticMarkup(createElement(Atlas, { p, me: p.me, initial: openSite(initialNav(), 'ESTORIA') }));
    expect(html).toContain('Azhar captured Estoria');
  });
});
