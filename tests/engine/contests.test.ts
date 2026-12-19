/** G9 (contests), B7 (movement order, no reinforcement), B8 (undefended occupied harbor, clarification 2), D4. */
import { describe, expect, it } from 'vitest';
import { Sim } from './helpers.js';

/** Round 1 ORDERS with Iron: 3 groups, Meridian: 2 groups, Azhar: 1 group, all paid, everyone fuelled. */
function armed(setup?: (s: Sim) => void) {
  const s = new Sim();
  s.addGroups('IRON', 2);
  s.addGroups('MERIDIAN', 1);
  setup?.(s);
  s.advanceTo('ORDERS');
  for (const n of ['IRON', 'MERIDIAN', 'AZHAR', 'CONTINENTAL'] as const) s.give(n, { fuel: 3 });
  return s;
}

describe('G9 Harbor contests', () => {
  it('one group against neutral defence 1 ties: defender holds, attacker loses the group, fuel is spent', () => {
    const s = armed();
    s.military('IRON', { 'IRON-G1': { attack: 'MARAVIA' } });
    const fuel = s.inv('IRON').fuel;
    s.advance();
    expect(s.harbor('MARAVIA').control).toEqual({ kind: 'NEUTRAL' });
    expect(s.groupIds('IRON')).toEqual(['IRON-G2', 'IRON-G3']);
    expect(s.inv('IRON').fuel).toBe(fuel - 1);
    expect(s.eventsOfType('ATTACK_REPELLED')).toHaveLength(1);
  });

  it('two groups beat neutral defence: harbor occupied and disrupted, winners stationed, no defender loss', () => {
    const s = armed();
    s.military('IRON', { 'IRON-G1': { attack: 'MARAVIA' }, 'IRON-G2': { attack: 'MARAVIA' } });
    s.advance();
    expect(s.harbor('MARAVIA').control).toEqual({ kind: 'OCCUPIED', by: 'IRON', capturedRound: 1 });
    expect(s.harbor('MARAVIA').condition).toBe('DISRUPTED');
    expect(s.groupIds('IRON', 'MARAVIA')).toEqual(['IRON-G1', 'IRON-G2']);
    expect(s.groupIds('IRON', 'HOME')).toEqual(['IRON-G3']);
    expect(s.record(1).nations.IRON.harborPoints.MARAVIA).toBe(0); // newly captured: scores from next round
  });

  it('multiple attackers: the highest total is the main challenger; others return home without losses', () => {
    const s = armed();
    s.military('IRON', { 'IRON-G1': { attack: 'MARAVIA' }, 'IRON-G2': { attack: 'MARAVIA' } });
    s.military('MERIDIAN', { 'MERIDIAN-G1': { attack: 'MARAVIA' } });
    const mf = s.inv('MERIDIAN').fuel;
    s.advance();
    expect(s.harbor('MARAVIA').control).toMatchObject({ by: 'IRON' });
    expect(s.groupIds('MERIDIAN', 'HOME')).toEqual(['MERIDIAN-G1', 'MERIDIAN-G2']);
    expect(s.inv('MERIDIAN').fuel).toBe(mf - 1);
  });

  it('D4: equal totals tie on contribution: defender holds, tied attackers return with no losses, fuel spent', () => {
    const s = armed();
    s.military('IRON', { 'IRON-G1': { attack: 'MARAVIA' }, 'IRON-G2': { attack: 'MARAVIA' } });
    s.military('MERIDIAN', { 'MERIDIAN-G1': { attack: 'MARAVIA' }, 'MERIDIAN-G2': { attack: 'MARAVIA' } });
    const f = { i: s.inv('IRON').fuel, m: s.inv('MERIDIAN').fuel };
    s.advance();
    expect(s.harbor('MARAVIA').control).toEqual({ kind: 'NEUTRAL' });
    expect(s.nation('IRON').groups).toHaveLength(3);
    expect(s.nation('MERIDIAN').groups).toHaveLength(2);
    expect(s.inv('IRON').fuel).toBe(f.i - 2);
    expect(s.inv('MERIDIAN').fuel).toBe(f.m - 2);
    expect(s.eventsOfType('ATTACK_NOT_SELECTED')).toHaveLength(2);
    expect(s.record(1).harbors.MARAVIA.contested).toBe(true);
  });

  it('a stronger attacker beats a human defender, who loses exactly one group; survivors go home', () => {
    const s = armed((x) => x.occupy('MARAVIA', 'AZHAR', 2));
    s.military('IRON', { 'IRON-G1': { attack: 'MARAVIA' }, 'IRON-G2': { attack: 'MARAVIA' }, 'IRON-G3': { attack: 'MARAVIA' } });
    s.advance();
    expect(s.harbor('MARAVIA').control).toMatchObject({ by: 'IRON', capturedRound: 1 });
    expect(s.nation('AZHAR').groups).toHaveLength(2); // 3 → 2
    expect(s.groupIds('AZHAR', 'HOME')).toHaveLength(2);
    expect(s.harbor('MARAVIA').displaced).toEqual({ nation: 'AZHAR', round: 1 });
    expect(s.record(1).nations.AZHAR.harborPoints.MARAVIA).toBe(0);
  });

  it('a tie against a human defender favours the defender; the attacker loses one group', () => {
    const s = armed((x) => x.occupy('MARAVIA', 'AZHAR', 1));
    s.military('MERIDIAN', { 'MERIDIAN-G1': { attack: 'MARAVIA' } });
    s.advance();
    expect(s.harbor('MARAVIA').control).toMatchObject({ by: 'AZHAR' });
    expect(s.nation('MERIDIAN').groups).toHaveLength(1);
    expect(s.groupIds('AZHAR', 'MARAVIA')).toHaveLength(1);
    expect(s.record(1).nations.AZHAR.harborPoints.MARAVIA).toBe(15); // held and maintained
  });

  it('a single group cannot be given two orders; unknown, home-withdrawal and malformed orders are rejected', () => {
    const s = armed();
    // Orders are keyed by group: a resubmission replaces, never duplicates.
    s.military('IRON', { 'IRON-G1': { attack: 'MARAVIA' } });
    s.military('IRON', { 'IRON-G1': { attack: 'ESTORIA' } });
    expect(Object.keys(s.game.militaryOrders.IRON!.assignments)).toEqual(['IRON-G1']);
    s.reject('UNKNOWN_GROUP', 'IRON', 'SUBMIT_MILITARY_ORDERS', { assignments: { 'AZHAR-G1': 'HOLD' } });
    s.reject('ALREADY_HOME', 'IRON', 'SUBMIT_MILITARY_ORDERS', { assignments: { 'IRON-G1': 'WITHDRAW' } });
    s.reject('BAD_ASSIGNMENT', 'IRON', 'SUBMIT_MILITARY_ORDERS', { assignments: { 'IRON-G1': { attack: 'ATLANTIS' } } as never });
  });
});

describe('B7 Movement before contests; no reinforcement (temporary)', () => {
  it('rejects an operation against the attacker’s own harbor', () => {
    const s = armed((x) => x.occupy('MARAVIA', 'IRON', 1));
    s.reject('OWN_HARBOR', 'IRON', 'SUBMIT_MILITARY_ORDERS', { assignments: { 'IRON-G1': { attack: 'MARAVIA' } } });
  });

  it('a group stationed at one harbor may attack the other; the harbor it leaves is undefended and reverts', () => {
    const s = armed((x) => x.occupy('MARAVIA', 'IRON', 2));
    const [a, b] = s.groupIds('IRON', 'MARAVIA') as [string, string];
    s.military('IRON', { [a]: { attack: 'ESTORIA' }, [b]: { attack: 'ESTORIA' } });
    s.advance();
    expect(s.harbor('ESTORIA').control).toMatchObject({ by: 'IRON' });
    expect(s.harbor('MARAVIA').control).toEqual({ kind: 'NEUTRAL' });
    expect(s.harbor('MARAVIA').condition).toBe('DISRUPTED');
  });

  it('withdrawn groups do not defend', () => {
    const s = armed((x) => x.occupy('MARAVIA', 'AZHAR', 1));
    const [a] = s.groupIds('AZHAR', 'MARAVIA') as [string];
    s.military('AZHAR', { [a]: 'WITHDRAW' });
    s.military('MERIDIAN', { 'MERIDIAN-G1': { attack: 'MARAVIA' } });
    s.advance();
    expect(s.harbor('MARAVIA').control).toMatchObject({ by: 'MERIDIAN' });
    expect(s.nation('AZHAR').groups).toHaveLength(2); // no defender loss: defence was 0
    expect(s.record(1).nations.AZHAR.harborPoints.MARAVIA).toBe(0); // displaced this round (B11)
  });
});

describe('B8 Undefended occupied harbor (clarification 2)', () => {
  it('a successful attacker takes control from an occupier with no active group', () => {
    const s = armed((x) => x.occupy('MARAVIA', 'AZHAR', 1));
    s.patch((g) => {
      // Azhar's stationed group failed upkeep and went home: the harbor is occupied with no defender.
      for (const grp of g.nations.AZHAR.groups) grp.location = 'HOME';
    });
    s.military('MERIDIAN', { 'MERIDIAN-G1': { attack: 'MARAVIA' } });
    s.advance();
    expect(s.harbor('MARAVIA').control).toMatchObject({ by: 'MERIDIAN' });
  });

  it('if no attacker succeeds, the undefended harbor returns to neutral', () => {
    const s = armed((x) => x.occupy('MARAVIA', 'AZHAR', 1));
    s.patch((g) => {
      for (const grp of g.nations.AZHAR.groups) grp.location = 'HOME';
    });
    s.military('MERIDIAN', { 'MERIDIAN-G1': { attack: 'MARAVIA' } });
    s.military('IRON', { 'IRON-G1': { attack: 'MARAVIA' } });
    s.advance();
    expect(s.harbor('MARAVIA').control).toEqual({ kind: 'NEUTRAL' });
    expect(s.nation('MERIDIAN').groups).toHaveLength(2);
    expect(s.nation('IRON').groups).toHaveLength(3);
  });

  it('with no attack, an occupier that has no active group loses the harbor to neutrality', () => {
    const s = armed((x) => x.occupy('MARAVIA', 'AZHAR', 1));
    const [a] = s.groupIds('AZHAR', 'MARAVIA') as [string];
    s.military('AZHAR', { [a]: 'WITHDRAW' });
    s.advance();
    expect(s.harbor('MARAVIA').control).toEqual({ kind: 'NEUTRAL' });
    expect(s.record(1).nations.AZHAR.harborPoints.MARAVIA).toBe(15); // B11: voluntary withdrawal keeps the round
  });
});
