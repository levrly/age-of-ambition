/** G14: scripted five-round replays are complete, deterministic and match the committed fixtures. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { replay, stateHash, type Fixture } from '../../src/engine/replay.js';
import { buildEconomic } from '../../fixtures/src/economic.js';
import { buildOccupation } from '../../fixtures/src/occupation.js';

const load = (name: string) => JSON.parse(readFileSync(new URL(`../../fixtures/${name}.json`, import.meta.url), 'utf8')) as Fixture;

/**
 * Golden fingerprints (SHA-256 of the canonical final state incl. the event journal).
 * If an intentional engine or fixture change alters them, regenerate with `npm run fixtures`,
 * re-run `npm run replay`, review the diff in outcomes, and update these values in the same commit.
 */
const GOLDEN = {
  'economic-5r': '5eb00d02ce1ed4669df03b650193f7f70ba829f6088e6b9c3f59e10f6ce50f9d',
  'occupation-5r': '59e18218fb6a24c53dc1f4eedb52e9100199c48e5fbc009914f416288506102e',
};

function phaseTrail(f: Fixture) {
  return replay(f).game.events.filter((e) => e.type === 'PHASE_STARTED').map((e) => `${e.round}:${e.data['phase']}`);
}

const EXPECTED_TRAIL = [
  ...[1, 2, 3, 4, 5].flatMap((r) => (r === 1 ? ['DIPLOMACY', 'DOMESTIC', 'ORDERS', 'RESOLUTION'] : ['BRIEFING', 'DIPLOMACY', 'DOMESTIC', 'ORDERS', 'RESOLUTION']).map((p) => `${r}:${p}`)),
  '5:FINAL',
];

describe('G14 Scripted replays', () => {
  for (const name of ['economic-5r', 'occupation-5r'] as const) {
    it(`${name}: committed JSON equals the scripted build`, () => {
      const built = name === 'economic-5r' ? buildEconomic() : buildOccupation();
      expect(load(name)).toEqual(JSON.parse(JSON.stringify(built)));
    });

    it(`${name}: replays twice to the same golden fingerprint, finalizes once, no missing phases`, () => {
      const f = load(name);
      const a = replay(f);
      const b = replay(f);
      expect(a.hash).toBe(b.hash);
      expect(stateHash(a.game)).toBe(a.hash);
      expect(a.hash).toBe(GOLDEN[name]);
      expect(a.game.phase).toBe('FINAL');
      expect(a.game.round).toBe(5);
      expect(a.game.history.map((h) => h.round)).toEqual([1, 2, 3, 4, 5]);
      expect(a.game.events.filter((e) => e.type === 'FINAL_SCORES')).toHaveLength(1);
      expect(phaseTrail(f)).toEqual(EXPECTED_TRAIL);
      // Journal sequence numbers are contiguous and ordered.
      a.game.events.forEach((e, i) => expect(e.seq).toBe(i + 1));
      // Every recorded stock is a non-negative integer.
      for (const rec of a.game.history) {
        for (const n of Object.values(rec.nations)) {
          for (const v of Object.values(n.endStock)) expect(Number.isInteger(v) && v >= 0).toBe(true);
        }
      }
    });
  }

  it('economic-5r: Iron Republic round 1 is the F§11 worked example; no military operations occur', () => {
    const { game } = replay(load('economic-5r'));
    const r1 = game.history[0]!.nations.IRON;
    expect(r1.endStock).toEqual({ capital: 12, grain: 0, iron: 0, fuel: 0 });
    expect(r1.netOperatingIncome).toBe(7);
    expect(game.events.some((e) => ['HARBOR_CAPTURED', 'ATTACK_REPELLED', 'MILITARY_ORDERS_SUBMITTED'].includes(e.type))).toBe(false);
    const s = game.result!.scores;
    expect([s.CONTINENTAL.total, s.IRON.total, s.MERIDIAN.total, s.AZHAR.total]).toEqual([65, 64, 61, 55]);
    expect(game.result!.winners).toEqual(['CONTINENTAL']);
  });

  it('occupation-5r: capture, restoration, recapture, withdrawal and a failed attack happen in order', () => {
    const { game } = replay(load('occupation-5r'));
    const key = game.events
      .filter((e) => ['HARBOR_CAPTURED', 'RIGHT_CANCELED', 'HARBOR_RESTORED', 'ATTACK_REPELLED', 'HARBOR_REVERTED'].includes(e.type))
      .map((e) => `${e.round}:${e.type}:${String(e.data['harbor'])}`);
    expect(key).toEqual([
      '2:HARBOR_CAPTURED:MARAVIA',
      '2:RIGHT_CANCELED:MARAVIA',
      '3:HARBOR_RESTORED:MARAVIA',
      '4:HARBOR_CAPTURED:MARAVIA',
      '5:ATTACK_REPELLED:ESTORIA',
      '5:HARBOR_REVERTED:MARAVIA',
    ]);
    const h = game.history;
    expect(h[1]!.nations.MERIDIAN.harborPoints.MARAVIA).toBe(0); // concession suspended by occupation in round 2
    expect(h[2]!.nations.IRON.harborPoints.MARAVIA).toBe(15); // disrupted, maintained
    expect(h[3]!.nations.IRON.harborPoints.MARAVIA).toBe(0); // restored but displaced in round 4
    expect(h[4]!.nations.MERIDIAN.harborPoints.MARAVIA).toBe(15); // maintained, withdrew voluntarily
    expect(game.harbors.MARAVIA.control).toEqual({ kind: 'NEUTRAL' });
    expect(game.harbors.MARAVIA.condition).toBe('DISRUPTED');
    expect(game.nations.IRON.groups).toHaveLength(0);
    const s = game.result!.scores;
    expect([s.CONTINENTAL.total, s.AZHAR.total, s.MERIDIAN.total, s.IRON.total]).toEqual([41, 29, 26.5, 4]);
  });
});

describe('Milestone 2 browser campaign', () => {
  it('the command log exported from the four-tab browser run replays to the fingerprint the room reported', () => {
    const f = JSON.parse(readFileSync(new URL('../../docs/acceptance/m2-browser-campaign.json', import.meta.url), 'utf8')) as Fixture;
    const r = replay(f);
    expect(r.hash).toBe('f9e8516ee21c18d19729863b4ef6cb93521a606661b7b731ad150bbfde0d2e1d');
    expect(r.game.phase).toBe('FINAL');
    expect(r.rejected.map((x) => x.code).sort()).toEqual(['GAME_OVER', 'HARBOR_OCCUPIED', 'INSUFFICIENT_AVAILABLE', 'INSUFFICIENT_FUEL', 'INSUFFICIENT_IRON', 'STALE_COMMAND']);
    expect(r.game.history[0]!.nations.IRON.endStock).toEqual({ capital: 12, grain: 0, iron: 0, fuel: 0 });
    expect(r.game.history[0]!.nations.IRON.netOperatingIncome).toBe(7);
  });
});

describe('Milestone 2 LAN dry run', () => {
  it('the command log from the two-device LAN dry run replays to the fingerprint the room reported', () => {
    const f = JSON.parse(readFileSync(new URL('../../docs/acceptance/m2-lan-dry-run-campaign.json', import.meta.url), 'utf8')) as Fixture;
    const r = replay(f);
    expect(r.hash).toBe('671b943114eb9c77dc9a26142b12f777aa00f83acf4ff3f5edb5527034445148');
    expect(r.game.phase).toBe('FINAL');
  });
});
