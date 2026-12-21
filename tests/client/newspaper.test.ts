/** The round newspaper: public news only, a front page for every round. */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { buildEdition, Newspaper } from '../../src/client/Newspaper.js';
import { createGame } from '../../src/engine/engine.js';
import { projectFor } from '../../src/engine/projection.js';
import { setScenario } from '../../src/scenario/active.js';
import { RULES_V0_3 } from '../../src/scenario/rulesets.js';

const fresh = () => {
  const g = createGame(RULES_V0_3.version);
  setScenario(g.scenarioVersion);
  return projectFor(g, 'AZHAR');
};

describe('round newspaper', () => {
  it('opens round 1 with the public starting table', () => {
    const e = buildEdition(fresh());
    expect(e.headline).toBe('THE STRAIT OPENS FOR TRADE');
    expect(e.columns[0]!.lines.join(' ')).toContain('Meridian Commonwealth: 1 farm, 2 factories; 1,400 capital');
  });

  it('leads with a capture, reports trades, and never prints private news', () => {
    const p = fresh();
    p.round = 2;
    const pub = { scope: 'PUBLIC' } as const;
    p.events.push(
      ...([{ seq: 9001, round: 1, phase: 'DIPLOMACY', type: 'TRADE_SETTLED', visibility: pub, deltas: [], data: { parties: ['IRON', 'MERIDIAN'], outbound: { IRON: { iron: 2 }, MERIDIAN: { capital: 300 } } } },
      { seq: 9002, round: 1, phase: 'RESOLUTION', type: 'HARBOR_CAPTURED', visibility: pub, deltas: [], data: { harbor: 'ESTORIA', by: 'AZHAR', from: 'NEUTRAL', strength: 2, defense: 1 } },
      { seq: 9003, round: 1, phase: 'DIPLOMACY', type: 'TRADE_SETTLED', visibility: { scope: 'PRIVATE', nations: ['CONTINENTAL'] }, deltas: [], data: { parties: ['CONTINENTAL', 'IRON'], outbound: { CONTINENTAL: { grain: 9 }, IRON: {} } } },
      ] as never[]),
    );
    const e = buildEdition(p);
    expect(e.covers).toBe(1);
    expect(e.headline).toBe('AZHAR SEIZES ESTORIA');
    expect(e.columns[1]!.lines).toEqual(['Iron and Meridian traded: Iron sent 2 iron, Meridian sent 300 capital.']);
    const html = renderToStaticMarkup(createElement(Newspaper, { p, onClose: () => {} }));
    expect(html).toContain('The Strait Courier');
    expect(html).not.toContain('9 grain');
  });

  it('a quiet round says so', () => {
    const p = fresh();
    p.round = 3;
    expect(buildEdition(p).headline).toBe('A QUIET ROUND IN THE STRAIT');
    expect(buildEdition(p).ahead).toContain('rounds 4 and 5');
  });
});
