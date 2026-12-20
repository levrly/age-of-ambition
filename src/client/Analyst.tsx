/**
 * World Analyst panel (solo games). Tier 0: scripted answers from your own view, the public board and the rules,
 * computed in the browser by src/engine/analyst.ts. Learning mode adds a suggested move with its reasoning.
 */
import { useEffect, useState } from 'react';
import { SCRIPTED_QUESTIONS, scriptedAnswer, type ScriptedId } from '../engine/analyst.js';
import type { Projection } from '../engine/projection.js';

const KEY = 'meridian.analyst.learning';

export function AnalystPanel({ p, resultsStage }: { p: Projection; resultsStage: boolean }) {
  const [learning, setLearning] = useState(() => localStorage.getItem(KEY) !== 'off');
  const [open, setOpen] = useState<ScriptedId | null>(resultsStage ? 'round' : null);
  // When a round's results arrive, show what changed and why.
  useEffect(() => {
    if (resultsStage) setOpen('round');
  }, [resultsStage, p.round]);
  const toggle = (on: boolean) => {
    setLearning(on);
    localStorage.setItem(KEY, on ? 'on' : 'off');
  };
  const a = open ? scriptedAnswer(p, open, learning) : null;
  return (
    <section className="panel analyst">
      <header>
        <h2>World Analyst</h2>
        <label className="learning" title="Learning mode adds a suggested move and the reasoning. Off: facts only.">
          <input type="checkbox" checked={learning} onChange={(e) => toggle(e.target.checked)} /> Learning mode
        </label>
      </header>
      <p className="analyst-note">Answers from your own position, the public board and the rules. It never sees what rivals hold.</p>
      <div className="analyst-questions">
        {SCRIPTED_QUESTIONS.map((q) => (
          <button key={q.id} className={`btn small ${open === q.id ? 'primary' : 'ghost'}`} onClick={() => setOpen(open === q.id ? null : q.id)}>
            {q.question}
          </button>
        ))}
      </div>
      {a && (
        <div className="analyst-answer">
          {a.lines.map((l, i) => (
            <p key={i} className={l.startsWith('  ') ? 'sub' : ''}>
              {l.trim()}
            </p>
          ))}
          {a.suggestion && (
            <p className="suggestion">
              <b>Suggestion:</b> {a.suggestion}
            </p>
          )}
          <small className="sources">Sources: {a.sources.join(', ')}</small>
        </div>
      )}
    </section>
  );
}
