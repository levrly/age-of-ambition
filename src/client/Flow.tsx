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
export function FlowBar({ view, token, serverNow, me, unsaved = null }: { view: RoomView; token: string; serverNow: () => number; me: NationId; /** Saves unsaved Orders changes (true on success); null when there are none. */ unsaved?: (() => Promise<boolean>) | null }) {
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
  // Proposals still open this round expire when the phase ends: ask before Ready ends it for this player.
  const open = (p.me?.trades ?? []).filter((t) => t.round === p.round && t.status === 'PROPOSED');
  const toAnswer = open.filter((t) => t.requiredApprovers.includes(me) && !t.approvals.includes(me)).length;
  const waitingOthers = open.length - toAnswer;
  // Which question the bar is asking before Ready or Close: open trades, or Orders changes that aren't saved.
  const [confirming, setConfirming] = useState<false | 'trades' | 'orders-ready' | 'orders-close'>(false);
  useEffect(() => setConfirming(false), [p.round, p.phase]);
  const ready = () => call('/api/ready', { ready: true });
  const close = () => call('/api/close-phase', {});
  const saveThen = async (next: () => Promise<void>) => {
    setConfirming(false);
    if (unsaved && !(await unsaved())) return setErr('Your orders could not be saved: see the message under the orders.');
    await next();
  };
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
    <div className={`flowbar ${closable ? 'timeup' : ''} ${flow.solo ? 'solo' : ''}`}>
      {!flow.solo && <ClockFace clock={view.clock} serverNow={serverNow} />}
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
            : flow.solo
              ? 'No clock: take as long as you like. Press I\'m ready to move on.'
              : `${flow.ready.length} of ${humans.length} player${humans.length === 1 ? '' : 's'} ready. The phase ends when everyone is ready${closable ? ', or now that time is up, when anyone closes it' : ''}.`}
          {bots.length > 0 && !flow.solo && ` Computer players (${bots.map((n) => SHORT[n]).join(', ')}) are always ready.`}
        </span>
      </div>
      <div className="flowbar-actions">
        {!flow.solo && (
          <button className="btn ghost small" disabled={flow.extended.includes(me)} title="Each player can add time once per phase" onClick={() => call('/api/extend', {})}>
            +{flow.extendSeconds}s
          </button>
        )}
        {closable && (
          <button className="btn danger small" onClick={() => (unsaved ? setConfirming('orders-close') : close())}>
            Close the phase
          </button>
        )}
        <button
          className={`btn ${iAmReady ? 'ghost' : 'primary'}`}
          onClick={() => {
            if (!iAmReady && flow.stage === 'NEGOTIATE' && open.length > 0 && confirming !== 'trades') return setConfirming('trades');
            if (!iAmReady && unsaved) return setConfirming('orders-ready');
            setConfirming(false);
            return call('/api/ready', { ready: !iAmReady });
          }}
        >
          {iAmReady ? 'Not ready yet' : confirming === 'trades' ? 'Ready anyway' : flow.stage === 'RESULTS' ? "I've read the results" : "I'm ready"}
        </button>
      </div>
      {(confirming === 'orders-ready' || confirming === 'orders-close') && (
        <Notice kind="warn">
          You changed your orders but haven't saved them.{' '}
          <button className="btn primary small" onClick={() => saveThen(confirming === 'orders-ready' ? ready : close)}>
            {confirming === 'orders-ready' ? "Save and I'm ready" : 'Save and close the phase'}
          </button>{' '}
          <button
            className="btn ghost small"
            onClick={() => {
              const go = confirming === 'orders-ready' ? ready : close;
              setConfirming(false);
              void go();
            }}
          >
            {confirming === 'orders-ready' ? 'Ready without these changes' : 'Close without these changes'}
          </button>{' '}
          <button className="linklike" onClick={() => setConfirming(false)}>
            Keep editing
          </button>
        </Notice>
      )}
      {confirming === 'trades' && !iAmReady && (
        <Notice kind="warn">
          {[
            toAnswer > 0 && `${toAnswer} trade${toAnswer === 1 ? ' is' : 's are'} waiting for your answer`,
            waitingOthers > 0 && `${waitingOthers} of your proposals ${waitingOthers === 1 ? 'is' : 'are'} still waiting for the other side`,
          ]
            .filter(Boolean)
            .join(', and ')}
          . Proposals that are still open when the phase ends expire. Press <b>Ready anyway</b> if that's fine.{' '}
          <button className="linklike" onClick={() => setConfirming(false)}>
            Keep negotiating
          </button>
        </Notice>
      )}
      {err && <Notice kind="err">{err}</Notice>}
    </div>
  );
}

/** When a right bought this round is active, and how much of it the final score counts (rounds 4 and 5 are averaged). */
export function harborWindow(round: number): string {
  const [ra, rb] = S.scoring.sustainedRounds as [number, number];
  const from = round + 1;
  const to = round + 2; // secured access and both concessions last 2 rounds; ordinary access only the first of these
  const scored = [ra, rb].filter((r) => r >= from && r <= to).length;
  if (from > rb) return `Rights bought now would start in round ${from}, after the game ends, so they score nothing.`;
  const when = `A 2-round right bought now is active in rounds ${from} and ${to}`;
  if (scored === 2) return `${when}: both scored rounds, so it counts in full.`;
  if (scored === 1) return `${when}: one of the two scored rounds (${ra} and ${rb}), so it counts half.`;
  return `${when}. Only rounds ${ra} and ${rb} score, so it adds shipping and income now but no points unless you renew it.`;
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
        `You win with National Power. Economy in use (up to 20), income (up to 20) and harbors (up to 40) are averaged over rounds ${S.scoring.sustainedRounds[0]} and ${S.scoring.sustainedRounds[1]}. Savings (up to 10) and paid army groups (up to 10) count what you hold at the end. Earlier rounds score nothing directly: use them to build up.`,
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
          {flow.solo ? 'Answer any offers the computer players made you, or ' : 'Talk to the other players, then '}
          {link('trade', 'propose a trade')}. When both sides accept it locks, and it is delivered when this phase ends.{' '}
          {rules.autoShipping ? 'Shipping is picked for you: the sender carries first, then the receiver.' : 'Goods need a carrier.'}
        </>,
        <>Optional: {link('harbors', 'request harbor rights')}. {harborWindow(p.round)}</>,
        flow.solo
          ? "Press I'm ready when you are done. The computer players answer your offers at once."
          : "Press I'm ready when you are done. The phase ends when every player is ready, or anyone can close it once the clock reaches 0:00.",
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

const INCOME_TITLE: Record<NonNullable<OwnNationView['outlook']>['projectedIncome']['basis'], string> = {
  estimate: "This round's income, estimated (if every factory you can supply runs)",
  saved: "This round's income with your saved orders",
  default: "This round's income with the default orders (nothing saved yet)",
  actual: "This round's income",
};

const PART_LABEL: [Exclude<keyof NonNullable<NonNullable<OwnNationView['outlook']>['provisional']>, 'round' | 'total'>, string, number][] = [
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
  const fin = o.final;
  const pv = o.provisional;
  const shown = fin ?? pv;
  const ra = S.scoring.sustainedRounds[0]!;
  const rb = S.scoring.sustainedRounds[1]!;
  return (
    <Panel title="Your position" aside={<small className="muted">only you see this</small>} className="outlook">
      <div className="power">
        <div className="power-total">
          <b>{shown ? fmt(shown.total) : '–'}</b>
          <span>{fin ? 'Your final National Power' : pv ? `National Power if the game were scored on round ${pv.round} alone` : 'National Power'}</span>
        </div>
        {shown ? (
          <ul className="power-parts">
            {PART_LABEL.map(([k, label, cap]) => (
              <li key={k}>
                <span>{label}</span>
                <span className="bar">
                  <i style={{ width: `${Math.min(100, (100 * shown[k]) / cap)}%` }} />
                </span>
                <b>
                  {fmt(shown[k])}
                  <small>/{cap}</small>
                </b>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted small">Shown after round 1. The final score averages rounds {ra} and {rb}.</p>
        )}
        {fin && pv ? (
          <p className="muted small">
            This is exactly what final scoring counts: rounds {ra} and {rb} averaged, plus the capital you hold now. Round {pv.round} alone would have scored {fmt(pv.total)}.
          </p>
        ) : pv ? (
          <p className="muted small">
            Economy in use, income and harbors are averaged over rounds {ra} and {rb}; savings and army count what you hold at the end.{' '}
            {pv.round < ra
              ? `Round ${pv.round} itself scores nothing: this shows where you stand.`
              : `Round ${pv.round} is half of the averaged parts, and round ${rb} is the other half, so anything that starts in round ${rb} (a harbor right, a build) adds half its value.`}
          </p>
        ) : null}
      </div>
      {o.projectedIncome.lines.length > 0 && (
        <>
          <h4>{INCOME_TITLE[o.projectedIncome.basis]}</h4>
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
