/**
 * The round newspaper: at the start of every round, a front page about the round before. Built only from public
 * events, the public starting table and the rules, so it reveals nothing a player could not already see in the
 * News window. It changes no state.
 */
import { useEffect, useRef } from 'react';
import type { Projection } from '../engine/projection.js';
import { momentText } from '../engine/story.js';
import type { GameEvent, HarborId, NationId } from '../engine/types.js';
import { S } from '../scenario/active.js';
import { HARBOR_IDS, NATION_IDS } from '../scenario/meridian-strait.v0_1.js';

export interface Edition {
  round: number;
  /** The round the paper reports on; 0 for the first edition (the opening of the Strait). */
  covers: number;
  headline: string;
  standfirst: string;
  columns: { title: string; lines: string[] }[];
  standings: { nation: NationId; label: string }[] | null;
  ahead: string;
}

const name = (n: string) => (n in S.nations ? S.nations[n as NationId].name : 'the neutral garrison');
const first = (n: string) => name(n).split(' ')[0]!;
const harbor = (h: unknown) => S.harbors[h as HarborId]?.name ?? String(h);
const cap = (s: string) => s.toUpperCase();

function lead(events: GameEvent[], trades: number): { headline: string; standfirst: string } {
  const seized = events.find((e) => e.type === 'SHIPMENT_CAPTURED');
  if (seized) return { headline: cap(`Piracy off ${harbor(seized.data['harbor'])}`), standfirst: momentText(seized) ?? '' };
  const sunk = events.find((e) => e.type === 'SHIPMENT_SUNK');
  if (sunk) return { headline: cap(`Cargo lost off ${harbor(sunk.data['harbor'])}`), standfirst: momentText(sunk) ?? '' };
  const captured = events.find((e) => e.type === 'HARBOR_CAPTURED');
  if (captured) {
    const d = captured.data;
    return { headline: cap(`${first(d['by'] as string)} seizes ${harbor(d['harbor'])}`), standfirst: momentText(captured) ?? '' };
  }
  const repelled = events.find((e) => e.type === 'ATTACK_REPELLED');
  if (repelled) {
    const d = repelled.data;
    return { headline: cap(`${first(d['by'] as string)} driven back at ${harbor(d['harbor'])}`), standfirst: momentText(repelled) ?? '' };
  }
  const lost = events.find((e) => e.type === 'HARBOR_REVERTED');
  if (lost) return { headline: cap(`${harbor(lost.data['harbor'])} breaks free`), standfirst: momentText(lost) ?? '' };
  const concession = events.find((e) => e.type === 'CONCESSION_WON');
  if (concession) {
    const d = concession.data;
    return { headline: cap(`${first(d['nation'] as string)} takes the ${String(d['tier']).toLowerCase()} concession at ${harbor(d['harbor'])}`), standfirst: momentText(concession) ?? '' };
  }
  if (trades >= 3) return { headline: cap(`Brisk trade across the Strait`), standfirst: `${trades} cargoes were delivered between the four powers.` };
  if (trades > 0) return { headline: cap(`Ships cross the Strait`), standfirst: `${trades} trade${trades === 1 ? ' was' : 's were'} completed.` };
  return { headline: cap('A quiet round in the Strait'), standfirst: 'No trades were completed and no harbor changed hands.' };
}

function ahead(round: number): string {
  const [ra, rb] = S.scoring.sustainedRounds as readonly number[] as [number, number];
  if (round > S.rounds) return 'The final reckoning has been made.';
  if (round === S.rounds) return `This is the last round. Harbors, income and savings are counted now, with round ${ra}.`;
  if (round === ra) return `The reckoning begins: rounds ${ra} and ${rb} decide the final score. Harbor holdings count this round.`;
  if (round === ra - 1) return `Harbor rights bought this round run through rounds ${ra} and ${rb}, the two that are scored.`;
  return `Rounds ${ra} and ${rb} decide the final score. ${S.rounds - round + 1} rounds remain, this one included.`;
}

/** The front page for the start of `p.round`. */
export function buildEdition(p: Projection): Edition {
  const round = p.round;
  if (round <= 1) {
    return {
      round: 1,
      covers: 0,
      headline: 'THE STRAIT OPENS FOR TRADE',
      standfirst: `Four powers face each other across the Meridian Strait. ${HARBOR_IDS.map((h) => S.harbors[h].name).join(' and ')} stand independent, each held by a garrison of ${S.neutralDefense}.`,
      columns: [
        {
          title: 'The powers',
          lines: NATION_IDS.map((n) => {
            const x = S.nations[n];
            const assets = [x.farms && `${x.farms} farm${x.farms > 1 ? 's' : ''}`, x.mines && `${x.mines} iron mine${x.mines > 1 ? 's' : ''}`, x.wells && `${x.wells} oil well${x.wells > 1 ? 's' : ''}`, x.factories && `${x.factories} factor${x.factories > 1 ? 'ies' : 'y'}`].filter(Boolean).join(', ');
            return `${x.name}: ${assets}; ${x.capital.toLocaleString('en-US')} capital and ${x.shipping} shipping.`;
          }),
        },
        { title: 'What to watch', lines: ['Who has factories but no fuel, and who has fuel but no factory.', 'Who buys harbor rights early, and who waits for the scored rounds.'] },
      ],
      standings: null,
      ahead: ahead(1),
    };
  }
  const covers = round - 1;
  const events = p.events.filter((e) => e.round === covers && e.visibility.scope === 'PUBLIC');
  const trades = events.filter((e) => e.type === 'TRADE_SETTLED');
  const arms = events.filter((e) => ['HARBOR_CAPTURED', 'ATTACK_REPELLED', 'HARBOR_REVERTED', 'HARBOR_RECOVERED', 'SHIPMENT_CAPTURED', 'SHIPMENT_SUNK', 'RAID_REPELLED', 'RAID_DECLARED', 'ASSETS_ACTIVATED'].includes(e.type));
  const rights = events.filter((e) => e.type === 'CONCESSION_WON' || e.type === 'ACCESS_GRANTED');
  const { headline, standfirst } = lead(events, trades.length);
  const st = p.standings.find((s) => s.round === covers) ?? null;
  const text = (es: GameEvent[]) => es.map(momentText).filter((x): x is string => !!x);
  return {
    round,
    covers,
    headline,
    standfirst,
    columns: [
      { title: 'Harbors and arms', lines: [...text(arms), ...text(rights)].length ? [...text(arms), ...text(rights)] : ['No fighting, and no harbor rights changed hands.'] },
      { title: 'Commerce', lines: trades.length ? text(trades) : ['No trades were completed.'] },
    ],
    standings: st ? NATION_IDS.map((n) => ({ nation: n, label: st.labels[n].toLowerCase() })) : null,
    ahead: ahead(round),
  };
}

export function Newspaper({ p, onClose }: { p: Projection; onClose: () => void }) {
  const e = buildEdition(p);
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
    const k = (ev: KeyboardEvent) => ev.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="paper-backdrop" onClick={onClose}>
      <article className="paper" role="dialog" aria-modal="true" aria-labelledby="paper-headline" onClick={(ev) => ev.stopPropagation()}>
        <header className="paper-mast">
          <span className="paper-edition">Round {e.round} edition</span>
          <h1>The Strait Courier</h1>
          <span className="paper-edition">{e.covers ? `News of round ${e.covers}` : 'First edition'}</span>
        </header>
        <h2 id="paper-headline" className="paper-headline">
          {e.headline}
        </h2>
        <p className="paper-standfirst">{e.standfirst}</p>
        <div className="paper-columns">
          {e.columns.map((c) => (
            <section key={c.title}>
              <h3>{c.title}</h3>
              {c.lines.map((l, i) => (
                <p key={i}>{l}</p>
              ))}
            </section>
          ))}
          <section>
            <h3>Standings</h3>
            {e.standings ? (
              <>
                {e.standings.map((s) => (
                  <p key={s.nation}>
                    {S.nations[s.nation].name}: <b>{s.label}</b>
                  </p>
                ))}
                <p className="paper-small">Broad standings only. Exact scores are revealed at the end.</p>
              </>
            ) : (
              <p>No standings this round. Broad standings are published after rounds {(S.scoring.standingsRounds as readonly number[]).join(' and ')}.</p>
            )}
            <h3>Looking ahead</h3>
            <p>{e.ahead}</p>
          </section>
        </div>
        <footer className="paper-foot">
          <span className="paper-small">Public news only: what every player can see.</span>
          <button ref={closeRef} className="btn primary" onClick={onClose}>
            To the map
          </button>
        </footer>
      </article>
    </div>
  );
}
