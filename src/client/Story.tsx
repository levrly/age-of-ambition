/** The story of the game, shown with the final scores: highlights, income by round, partners, rivalries, timeline. */
import type { GameStory } from '../engine/story.js';
import type { NationId } from '../engine/types.js';
import { COLOR, NationChip, NATIONS, Panel, SHORT } from './ui.js';

function IncomeChart({ story, me }: { story: GameStory; me?: NationId }) {
  const rounds = story.rounds;
  if (rounds.length < 2) return null;
  const W = 520;
  const H = 200;
  const pad = { l: 34, r: 14, t: 12, b: 28 };
  const vals = rounds.flatMap((r) => NATIONS.map((n) => r.income[n]));
  const lo = Math.min(0, ...vals);
  const hi = Math.max(1, ...vals);
  const x = (i: number) => pad.l + (i * (W - pad.l - pad.r)) / (rounds.length - 1);
  const y = (v: number) => pad.t + ((hi - v) * (H - pad.t - pad.b)) / (hi - lo);
  const step = hi - lo > 20 ? 10 : hi - lo > 8 ? 4 : 2;
  const ticks: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) ticks.push(v);
  return (
    <figure className="story-chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Net income by round for each nation">
        {ticks.map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} className={v === 0 ? 'axis' : 'gridline'} />
            <text x={pad.l - 6} y={y(v) + 4} textAnchor="end">
              {v}
            </text>
          </g>
        ))}
        {rounds.map((r, i) => (
          <text key={r.round} x={x(i)} y={H - 8} textAnchor={i === 0 ? 'start' : i === rounds.length - 1 ? 'end' : 'middle'}>
            Round {r.round}
          </text>
        ))}
        {NATIONS.map((n) => {
          const pts = rounds.map((r, i) => `${x(i)},${y(r.income[n])}`).join(' ');
          return (
            <g key={n} style={{ color: COLOR[n] }} className={n === me ? 'mine' : ''}>
              <polyline points={pts} fill="none" stroke="currentColor" strokeWidth={n === me ? 3.5 : 2} strokeLinejoin="round" />
              {rounds.map((r, i) => (
                <circle key={r.round} cx={x(i)} cy={y(r.income[n])} r={n === me ? 4 : 3} fill="currentColor">
                  <title>{`${SHORT[n]}, round ${r.round}: ${r.income[n]}`}</title>
                </circle>
              ))}
            </g>
          );
        })}
      </svg>
      <figcaption>
        {NATIONS.map((n) => (
          <NationChip key={n} n={n} short />
        ))}
      </figcaption>
    </figure>
  );
}

export function StoryPanels({ story, me }: { story: GameStory; me?: NationId }) {
  return (
    <>
      <Panel title="How it played out">
        <ul className="story-highlights">
          {story.highlights.map((h) => (
            <li key={h.title}>
              <b>{h.title}</b>
              <span>{h.text}</span>
            </li>
          ))}
        </ul>
      </Panel>
      <Panel title="Net income by round">
        <IncomeChart story={story} me={me} />
      </Panel>
      <Panel title="Who traded with whom">
        {story.partners.length ? (
          <ul className="facts">
            {story.partners.map((p) => (
              <li key={`${p.a}${p.b}`}>
                <NationChip n={p.a} short /> and <NationChip n={p.b} short />: {p.trades} trade{p.trades === 1 ? '' : 's'}
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">No trade between nations was completed.</p>
        )}
        {story.strangers.length > 0 && (
          <p className="small muted">
            Never traded: {story.strangers.map(([a, b]) => `${SHORT[a]} and ${SHORT[b]}`).join('; ')}.
          </p>
        )}
      </Panel>
      {story.rivalries.length > 0 && (
        <Panel title="Rivalries">
          <ul className="facts">
            {story.rivalries.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
        </Panel>
      )}
      <Panel title="Round by round">
        {story.rounds.map((r) => (
          <details key={r.round} className="story-round">
            <summary>
              Round {r.round}
              <span className="muted small"> · {r.moments.length ? `${r.moments.length} event${r.moments.length === 1 ? '' : 's'}` : 'quiet'}</span>
            </summary>
            {r.moments.length ? (
              <ul className="facts">
                {r.moments.map((m, i) => (
                  <li key={i}>{m}</li>
                ))}
              </ul>
            ) : (
              <p className="muted small">No trades, harbor deals or fighting.</p>
            )}
          </details>
        ))}
      </Panel>
    </>
  );
}
