/** The board shows public facts for rivals and private stock only on the viewer's own plaque. */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BoardMap, rightTiming } from '../../src/client/BoardMap.js';
import { createGame } from '../../src/engine/engine.js';
import { projectFor } from '../../src/engine/projection.js';
import { NATION_IDS } from '../../src/scenario/meridian-strait.v0_1.js';
import { RULES_V0_2 } from '../../src/scenario/rulesets.js';

const render = (g: ReturnType<typeof createGame>, n: (typeof NATION_IDS)[number]) => {
  const p = projectFor(g, n);
  return renderToStaticMarkup(createElement(BoardMap, { p, me: p.me }));
};

describe('board map', () => {
  for (const n of NATION_IDS) {
    it(`renders the same for ${n} whatever the rivals privately hold`, () => {
      const g = createGame(RULES_V0_2.version);
      const before = render(g, n);
      const h = structuredClone(g);
      for (const r of NATION_IDS.filter((x) => x !== n)) {
        h.nations[r].inventory.fuel += 7;
        h.nations[r].inventory.capital = 0;
        h.nations[r].inventory.grain += 3;
      }
      expect(render(h, n)).toBe(before);
      expect(before).toContain('only you see this');
    });
  }

  it('shows your own stock when it changes', () => {
    const g = createGame(RULES_V0_2.version);
    const h = structuredClone(g);
    h.nations.IRON.inventory.capital = 37;
    expect(render(h, 'IRON')).not.toBe(render(g, 'IRON'));
    expect(render(h, 'IRON')).toContain('>37<');
  });

  it('a spectator view has no private stock panel', () => {
    const g = createGame(RULES_V0_2.version);
    const p = projectFor(g, 'FACILITATOR');
    expect(renderToStaticMarkup(createElement(BoardMap, { p, me: null }))).not.toContain('only you see this');
  });

  it('describes right timing from the rules', () => {
    expect(rightTiming(1, 'ORDINARY').scored).toBe(0);
    expect(rightTiming(3, 'SECURED').scored).toBe(2);
    expect(rightTiming(4, 'SECURED').scored).toBe(1);
    expect(rightTiming(5, 'ORDINARY').scored).toBe(0);
  });
});
