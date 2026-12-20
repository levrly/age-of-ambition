/**
 * v0.2 player-facing flow: the three phases (Negotiate, Orders, Results), the Ready / +30s / close
 * controls of the agreed timer rule, the "What to do now" card for each phase, and the own-nation
 * outlook (provisional National Power, projected income, shortages, opportunities). Everything shown
 * comes from this seat's own projection; nothing here changes a rule.
 */
import { useEffect, useState, type ReactNode } from 'react';
import type { OwnNationView, Projection } from '../engine/projection.js';
import type { NationId } from '../engine/types.js';
import type { RoomView, Stage } from '../server/protocol.js';
import { MERIDIAN_STRAIT_V0_1 as S } from '../scenario/meridian-strait.v0_1.js';
import { rulesFor } from '../scenario/rulesets.js';
import { api } from './api.js';
import { ClockFace, Notice, Panel, SHORT } from './ui.js';

export const STAGES: Stage[] = ['NEGOTIATE', 'ORDERS', 'RESULTS'];
export const STAGE_LABEL: Record<Stage, string> = { LOBBY: 'Waiting to start', NEGOTIATE: 'Negotiate', ORDERS: 'Orders', RESULTS: 'Results', FINAL: 'Final scores' };

export function StageTrack({ round, stage }: { round: number; stage: Stage }) {
  return (
    <div className="phasetrack">
      <div className="round">
        Round <b>{round}</b>
        <span>/{S.rounds}</span>
      </div>
      <ol>
        {STAGES.map((s) => (
          <li key={s} className={s === stage ? 'now' : STAGES.indexOf(s) < STAGES.indexOf(stage) || stage === 'FINAL' ? 'done' : ''}>
            {STAGE_LABEL[s]}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Seat-side timer controls: Ready, one +30 seconds, and Close the phase once time is up. */
export function FlowBar({ view, token, serverNow, me }: { view: RoomView; token: string; serverNow: () => number; me: NationId }) {
  const flow = view.flow!;
  const p = view.projection;
  const [err, setErr] = useState<string | null>(null);
  // Re-render every half second: reaching 0:00 changes nothing on the server, so no new view arrives to show the close button.
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((x) => x + 1), 500);
    return () => clearInterval(t);
  }, []);
  const clock = view.clock;
  const closable = flow.closable || (clock.running && clock.endsAt != null && clock.endsAt <= serverNow());
  const humans = view.seats.filter((s) => s.claimed).map((s) => s.nation);
  const bots = view.seats.filter((s) => s.bot).map((s) => s.nation);
  const iAmReady = flow.ready.includes(me);
  const waitingOn = humans.filter((n) => !flow.ready.includes(n));
  const at = { round: p.round, phase: p.phase };
  const call = async (path: string, body: object) => {
    setErr(null);
    try {
      await api(path, token, { ...body, ...at });
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  if (flow.stage === 'FINAL') return null;
  if (flow.stage === 'LOBBY') {
    return (
      <div className="flowbar">
        <div className="flowbar-text">
          <b>Waiting for the facilitator to start the game.</b>
          <span className="muted small">
            Players: {humans.map((n) => SHORT[n]).join(', ') || 'none yet'}
            {bots.length > 0 && ` · computer: ${bots.map((n) => SHORT[n]).join(', ')}`}
          </span>
        </div>
      </div>
    );
  }
  return (
    <div className={`flowbar ${closable ? 'timeup' : ''}`}>
      <ClockFace clock={view.clock} serverNow={serverNow} />
      <div className="flowbar-text">
        <b>{STAGE_LABEL[flow.stage]}</b>
        <span className="flowbar-short muted small">
          {iAmReady ? (waitingOn.length ? `Waiting for ${waitingOn.map((n) => SHORT[n]).join(', ')}` : 'Everyone is ready') : `${flow.ready.length} of ${humans.length} ready`}
          {closable && ' · time is up'}
        </span>
        <span className="muted small">
          {iAmReady
            ? waitingOn.length
              ? `You are ready. Waiting for ${waitingOn.map((n) => SHORT[n]).join(', ')}.`
              : 'Everyone is ready.'
            : `${flow.ready.length} of ${humans.length} player${humans.length === 1 ? '' : 's'} ready. The phase ends when everyone is ready${closable ? ', or now that time is up, when anyone closes it' : ''}.`}
          {bots.length > 0 && ` Computer players (${bots.map((n) => SHORT[n]).join(', ')}) are always ready.`}
        </span>
      </div>
      <div className="flowbar-actions">
        <button className="btn ghost small" disabled={flow.extended.includes(me)} title="Each player can add time once per phase" onClick={() => call('/api/extend', {})}>
          +{flow.extendSeconds}s
        </button>
        {closable && (
          <button className="btn danger small" onClick={() => call('/api/close-phase', {})}>
            Close the phase
          </button>
        )}
        <button className={`btn ${iAmReady ? 'ghost' : 'primary'}`} onClick={() => call('/api/ready', { ready: !iAmReady })}>
          {iAmReady ? 'Not ready yet' : flow.stage === 'RESULTS' ? "I've read the results" : "I'm ready"}
        </button>
      </div>
      {err && <Notice kind="err">{err}</Notice>}
    </div>
  );
}

/** What to do now, for the three v0.2 phases. */
export function FlowWhatNow({ view, me, goTo }: { view: RoomView; me: OwnNationView; goTo: (tab: 'trade' | 'harbors' | 'orders' | 'nation') => void }) {
  const flow = view.flow!;
  const p = view.projection;
  const rules = rulesFor(p.scenarioVersion);
  const o = me.outlook;
  const link = (tab: Parameters<typeof goTo>[0], text: string) => (
    <button className="linklike" onClick={() => goTo(tab)}>
      {text}
    </button>
  );
  const toAnswer = me.trades.filter((t) => t.round === p.round && t.status === 'PROPOSED' && t.requiredApprovers.includes(me.id) && !t.approvals.includes(me.id)).length;
  let title = '';
  let steps: ReactNode[] = [];
  switch (flow.stage) {
    case 'LOBBY':
      title = 'Get ready';
      steps = [
        'You win with National Power: a busy economy, steady income and savings (up to 50 points), harbors (up to 40) and a paid army (up to 10). Only rounds 4 and 5 count, so build up first.',
        <>Look at {link('nation', 'your nation')}: what you produce, what your factories need, and the opportunities listed there.</>,
        <>Open How to play (top right) for the one-page rules.</>,
      ];
      break;
    case 'NEGOTIATE':
      title = 'Negotiate: trade and bid for harbors';
      steps = [
        o && o.shortages.length
          ? `You are short of ${o.shortages.map((s) => `${s.need - s.have} ${s.good}`).join(' and ')}. ${o.shortages.find((s) => s.good !== 'grain') ? 'Getting it lets every factory run.' : ''}`
          : 'You have what your factories and people need this round.',
        <>
          Talk to the other players, then {link('trade', 'propose a trade')}. When both sides accept it locks, and it is delivered when this phase ends.{' '}
          {rules.autoShipping ? 'Shipping is picked for you: the sender carries first, then the receiver.' : 'Goods need a carrier.'}
        </>,
        <>Optional: {link('harbors', 'request harbor rights')}. They start next round and earn points every round they are active.</>,
        "Press I'm ready when you are done. The phase ends when every player is ready, or anyone can close it once the clock reaches 0:00.",
      ];
      break;
    case 'ORDERS':
      title = 'Orders: run your economy, build, move your army';
      steps = [
        rules.market
          ? `Buy missing iron or fuel from the outside market (${rules.market.buyPrice.iron} capital a unit), or sell spare goods. Trading with players is cheaper.`
          : 'Choose which factories run and what to sell.',
        `Run your factories: each turns ${S.factory.iron} iron + ${S.factory.fuel} fuel into ${S.factory.capital} capital.`,
        'Order builds (active next round) and army moves. The screen shows what you will have after this round\'s income.',
        <>Everything is on {link('orders', 'one Orders screen')}. Save, then press I'm ready.</>,
      ];
      break;
    case 'RESULTS':
      title = 'Results: what happened this round';
      steps = [
        'Read the news on the left: trades, battles and harbor changes.',
        <>Check {link('nation', 'your nation')}: your National Power so far, and what to aim for next round.</>,
        "Press I've read the results to move on to the next round.",
      ];
      break;
    case 'FINAL':
      title = 'The campaign is over';
      steps = ['Final National Power is revealed for every nation, with each private objective.'];
      break;
  }
  const notices = (view.seatFlow?.notices ?? []).filter((n) => n.round === p.round);
  return (
    <section className="whatnow">
      <h2>{title}</h2>
      <ol>
        {steps.map((s, i) => (
          <li key={i}>{s}</li>
        ))}
      </ol>
      {toAnswer > 0 && (
        <p className="whatnow-alert">
          {toAnswer} {toAnswer === 1 ? 'trade is' : 'trades are'} waiting for your answer. {link('trade', 'Open Trade')}
        </p>
      )}
      {notices.map((n, i) => (
        <Notice key={i} kind="warn">
          {n.text}
        </Notice>
      ))}
    </section>
  );
}

const PART_LABEL: [keyof NonNullable<NonNullable<OwnNationView['outlook']>['provisional']>, string, number][] = [
  ['utilization', 'Economy in use', S.scoring.utilizedCap],
  ['income', 'Net income', S.scoring.incomeCap],
  ['reserves', 'Savings', S.scoring.reservesCap],
  ['harbors', 'Harbors', 2 * S.scoring.harborCap],
  ['military', 'Paid army', S.scoring.militaryCap],
];

/** The seat's own position: provisional National Power, projected income, shortages, opportunities. */
export function OutlookPanel({ me, round, over = false }: { me: OwnNationView; round: number; over?: boolean }) {
  const o = me.outlook;
  if (!o) return null;
  const pv = o.provisional;
  return (
    <Panel title="Your position" aside={<small className="muted">only you see this</small>} className="outlook">
      <div className="power">
        <div className="power-total">
          <b>{pv ? fmt(pv.total) : '–'}</b>
          <span>National Power{pv ? `, round ${pv.round}` : ''}</span>
        </div>
        {pv ? (
          <ul className="power-parts">
            {PART_LABEL.map(([k, label, cap]) => (
              <li key={k}>
                <span>{label}</span>
                <span className="bar">
                  <i style={{ width: `${Math.min(100, (100 * (pv[k] as number)) / cap)}%` }} />
                </span>
                <b>
                  {fmt(pv[k] as number)}
                  <small>/{cap}</small>
                </b>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted small">Shown after round 1. The final score averages rounds 4 and 5 the same way.</p>
        )}
      </div>
      {o.projectedIncome.lines.length > 0 && (
        <>
          <h4>This round's income, if nothing changes</h4>
          <ul className="facts">
            {o.projectedIncome.lines.map((l) => (
              <li key={l.label}>
                {l.label} <b>{l.amount >= 0 ? `+${l.amount}` : l.amount}</b>
              </li>
            ))}
            <li>
              Total <b>{o.projectedIncome.total >= 0 ? `+${o.projectedIncome.total}` : o.projectedIncome.total}</b> capital
            </li>
          </ul>
        </>
      )}
      {o.shortages.length > 0 && (
        <>
          <h4>Short of</h4>
          <ul className="facts">
            {o.shortages.map((s) => (
              <li key={s.good} className="warn">
                {s.need - s.have} {s.good} {s.why}
              </li>
            ))}
          </ul>
        </>
      )}
      {o.opportunities.length > 0 && (
        <>
          <h4>Opportunities</h4>
          <ul className="facts">
            {o.opportunities.map((x, i) => (
              <li key={i}>{x.text}</li>
            ))}
          </ul>
        </>
      )}
      {round === S.rounds && !over && <p className="warn small">Final round: builds ordered now never activate.</p>}
    </Panel>
  );
}

const fmt = (x: number) => (Number.isInteger(x) ? String(x) : x.toFixed(1));
