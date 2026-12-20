/** Solo home screen: Continue, Start Solo (pick a nation), earlier games. Only shown by the solo launcher. */
import { useState } from 'react';
import type { NationId } from '../engine/types.js';
import type { SoloStatus } from '../server/protocol.js';
import { MERIDIAN_STRAIT_V0_1 as S } from '../scenario/meridian-strait.v0_1.js';
import { api, ApiError, type Session } from './api.js';
import { HowToPlayButton } from './Guide.js';
import { COLOR, NATIONS, Notice, SHORT } from './ui.js';
import { RULES_V0_2 } from '../scenario/rulesets.js';
import { firstMoves } from '../engine/firstMoves.js';
import type { Projection } from '../engine/projection.js';

/** What each nation is like to play, from the public starting table. */
export const PROFILE: Record<NationId, { has: string; needs: string }> = {
  IRON: { has: '2 iron mines and a factory', needs: 'fuel for its factory, and food' },
  MERIDIAN: { has: 'the biggest merchant fleet, 2 factories and the most capital', needs: 'iron and fuel for both factories' },
  CONTINENTAL: { has: '2 farms and an iron mine', needs: 'a use for its grain and iron: no factory yet' },
  AZHAR: { has: '2 oil wells and a farm', needs: 'buyers for its fuel: no factory yet' },
};

const STAGE_NAME: Record<string, string> = { LOBBY: 'starting', NEGOTIATE: 'Negotiate', ORDERS: 'Orders', RESULTS: 'Results', FINAL: 'finished' };

export function SoloHome({ status, onPlay, refresh }: { status: SoloStatus; onPlay: (s: Session) => void; refresh: () => void }) {
  const [nation, setNation] = useState<NationId | null>(null);
  const [level, setLevel] = useState<'steady' | 'competitive'>('steady');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const cur = status.current;
  const inProgress = cur && !cur.over;

  const go = async (path: string, body: object) => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ token: string; rejoinCode: string; nation: NationId }>(path, null, body);
      onPlay({ kind: 'seat', token: r.token, nation: r.nation, rejoinCode: r.rejoinCode });
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : String(e));
      refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="join solo-home">
      <div className="join-card">
        <p className="eyebrow">Age of Ambition · solo</p>
        <h1>Meridian Strait</h1>
        <p className="lede">Four nations, two harbors, five rounds. You play one nation; the computer plays the other three by the same rules.</p>

        {inProgress && (
          <button className="continue-card" style={{ ['--c' as string]: COLOR[cur.nation ?? 'IRON'] }} disabled={busy} onClick={() => go('/api/solo/continue', {})}>
            <b>Continue</b>
            <span>
              {cur.nation ? S.nations[cur.nation].name : 'Your game'} · round {cur.round} of {S.rounds} · {STAGE_NAME[cur.phase] ?? cur.phase}
            </span>
          </button>
        )}

        {cur && cur.over && (
          <button className="continue-card" style={{ ['--c' as string]: COLOR[cur.nation ?? 'IRON'] }} disabled={busy} onClick={() => go('/api/solo/continue', {})}>
            <b>Review your last game</b>
            <span>
              {cur.nation ? S.nations[cur.nation].name : 'Your game'} · finished
              {cur.scores && cur.nation && ` · you scored ${Math.round((cur.scores[cur.nation] ?? 0) * 10) / 10}`}
            </span>
          </button>
        )}

        <h2 className="solo-h">{cur ? 'Or start a new game' : 'Start a game'}</h2>
        <div className="nation-pick">
          {NATIONS.map((n) => (
            <button key={n} className={`pick ${nation === n ? 'on' : ''}`} style={{ ['--c' as string]: COLOR[n] }} onClick={() => setNation(n)}>
              <b>{S.nations[n].name}</b>
              <span>Has {PROFILE[n].has}.</span>
              <small>Needs {PROFILE[n].needs}.</small>
            </button>
          ))}
        </div>
        <div className="level-pick" role="radiogroup" aria-label="Computer players">
          <span>Computer players:</span>
          {(
            [
              ['steady', 'Steady', 'Trade sensibly, rarely fight. Good for learning the economy.'],
              ['competitive', 'Competitive', 'Bid for concessions, time harbor rights for the scored rounds, and attack weakly held harbors.'],
            ] as const
          ).map(([k, label, hint]) => (
            <label key={k} className={level === k ? 'on' : ''} title={hint}>
              <input type="radio" name="level" checked={level === k} onChange={() => setLevel(k)} />
              <b>{label}</b> <small>{hint}</small>
            </label>
          ))}
        </div>
        {cur && nation && <Notice kind="info">{inProgress ? 'Your game in progress' : 'Your last game'} is kept under Earlier games, and you can reopen it there.</Notice>}
        {err && <Notice kind="err">{err}</Notice>}
        <div className="join-actions">
          <button className="btn primary" disabled={!nation || busy} onClick={() => go('/api/solo/start', { nation, level })}>
            {nation ? `Play as ${S.nations[nation].name}` : 'Pick a nation'}
          </button>
          <HowToPlayButton className="btn ghost" rules={RULES_V0_2.version} />
        </div>

        {status.archive.length > 0 && (
          <details className="earlier">
            <summary>Earlier games ({status.archive.length})</summary>
            <ul>
              {status.archive.map((a) => (
                <li key={a.file}>
                  <span>
                    {a.nation ? SHORT[a.nation] : '?'} · {a.level} · {a.over ? 'finished' : `round ${a.round}, ${STAGE_NAME[a.phase] ?? a.phase}`}
                    {a.scores && a.nation && ` · you scored ${Math.round((a.scores[a.nation] ?? 0) * 10) / 10}`}
                    {a.rewound && ' · the timeline you left when you went back'}
                  </span>
                  <button className="btn ghost small" disabled={busy} onClick={() => go('/api/solo/restore', { file: a.file })}>
                    {a.over ? 'Review' : 'Reopen'}
                  </button>
                </li>
              ))}
            </ul>
          </details>
        )}
        <p className="muted small">Playing with other people? Run <code>npm run room</code> for a group game.</p>
      </div>
    </div>
  );
}

/** "Flag this moment": one sentence, saved on this machine with the round, phase and game position. */
export function FlagMoment({ token }: { token: string }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const save = async () => {
    try {
      await api('/api/solo/flag', token, { note });
      setMsg({ kind: 'ok', text: 'Flagged. Saved with this exact moment of the game.' });
      setNote('');
      setOpen(false);
      setTimeout(() => setMsg(null), 4000);
    } catch (e) {
      setMsg({ kind: 'err', text: (e as Error).message });
    }
  };
  return (
    <div className="flag-moment">
      {!open ? (
        <button className="btn ghost small" onClick={() => setOpen(true)} title="Note something that felt wrong, confusing or great. It is saved with the game position.">
          ⚑ Flag this moment
        </button>
      ) : (
        <div className="flag-form">
          <input autoFocus value={note} maxLength={1000} placeholder="What did you notice? One sentence is enough." onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && note.trim() && save()} />
          <button className="btn primary small" disabled={!note.trim()} onClick={save}>
            Save
          </button>
          <button className="btn ghost small" onClick={() => setOpen(false)}>
            Cancel
          </button>
        </div>
      )}
      {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
    </div>
  );
}

/**
 * Rewind to the start of an earlier round (solo games). The game as it stands is kept under Earlier games, so going
 * back never loses anything: it starts a second timeline. Unsaved orders on this screen are named before going back.
 */
export function RewindControl({ token, unsaved, label = '↺ Rewind' }: { token: string; unsaved: boolean; label?: string }) {
  const [rounds, setRounds] = useState<number[] | null>(null);
  const [pick, setPick] = useState<number | null>(null);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const open = async () => {
    try {
      const st = await api<SoloStatus>('/api/solo/status');
      setRounds(st.current?.rewindTo ?? []);
    } catch (e) {
      setMsg({ kind: 'err', text: (e as Error).message });
    }
  };
  const close = () => {
    setRounds(null);
    setPick(null);
  };
  const go = async () => {
    try {
      await api('/api/solo/rewind', token, { round: pick });
      setMsg({ kind: 'ok', text: `Back at the start of round ${pick}. The game you left is under Earlier games on the home screen.` });
      close();
      setTimeout(() => setMsg(null), 6000);
    } catch (e) {
      setMsg({ kind: 'err', text: (e as Error).message });
    }
  };
  return (
    <div className="flag-moment rewind">
      <button className="btn ghost small" title="Go back to the start of an earlier round. The game as it stands is kept." onClick={() => (rounds ? close() : open())}>
        {label}
      </button>
      {rounds && (
        <div className="rewind-pop">
          {pick === null ? (
            <>
              <b>Go back to the start of…</b>
              <div className="rewind-rounds">
                {rounds.map((r) => (
                  <button key={r} className="btn ghost small" onClick={() => setPick(r)}>
                    Round {r}
                  </button>
                ))}
              </div>
              <small>You return to that round's Negotiate phase, with the same offers from the computer players.</small>
            </>
          ) : (
            <>
              <b>Go back to the start of round {pick}?</b>
              <small>Everything after that point is undone in this game. The game as it stands now is kept under Earlier games on the home screen, and you can reopen it.</small>
              {unsaved && <small className="why">Your unsaved orders on this screen will not be kept.</small>}
              <div className="rewind-rounds">
                <button className="btn primary small" onClick={go}>
                  Go back
                </button>
                <button className="btn ghost small" onClick={close}>
                  Cancel
                </button>
              </div>
            </>
          )}
        </div>
      )}
      {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
    </div>
  );
}

/** Three first-turn prompts (round 1), from the seat's own view, the public table and the rules. */
export function FirstMovesPanel({ p, goTo }: { p: Projection; goTo: (t: 'trade' | 'harbors' | 'orders') => void }) {
  const [hidden, setHidden] = useState(false);
  const moves = firstMoves(p);
  if (hidden || p.round !== 1 || !moves.length) return null;
  const label = { trade: 'Open Trade', harbors: 'Open Harbors', orders: 'Open Orders' } as const;
  return (
    <section className="first-moves">
      <header>
        <h2>Three good first moves</h2>
        <button className="btn ghost small" onClick={() => setHidden(true)}>
          Hide
        </button>
      </header>
      <div className="first-moves-grid">
        {moves.map((m, i) => (
          <article key={i} className="move-card">
            <b>{m.title}</b>
            <p>{m.text}</p>
            <dl>
              <dt>Cost</dt>
              <dd>{m.cost}</dd>
              <dt>When</dt>
              <dd>{m.when}</dd>
            </dl>
            <footer>
              <small className="muted">From: {m.sources.join(', ')}</small>
              <button className="btn ghost small" onClick={() => goTo(m.tab)}>
                {label[m.tab]}
              </button>
            </footer>
          </article>
        ))}
      </div>
    </section>
  );
}
