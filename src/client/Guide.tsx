/**
 * Player and facilitator guidance: the per-phase "What to do now" card and the one-page "How to play".
 * Plain-language summaries of the Playable Foundation (F§2–F§9). Every number comes from the scenario
 * config, so the guide cannot drift from the rules the engine applies. Nothing here changes a rule.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { OwnNationView, Projection } from '../engine/projection.js';
import type { NationId } from '../engine/types.js';
import { S, setScenario } from '../scenario/active.js';
import { RULES_V0_1_VERSION, rulesFor } from '../scenario/rulesets.js';
import { NATIONS, SHORT } from './ui.js';

const I = S.investments;
const T = S.tiers;
const M = S.military;

// ---------------- What to do now (player) ----------------

export function WhatNow({ p, me, seated, goTo }: { p: Projection; me: OwnNationView; seated: NationId[]; goTo: (tab: 'trade' | 'harbors' | 'domestic' | 'orders' | 'final') => void }) {
  const a = me.available;
  const players = seated.filter((n) => n !== me.id);
  const empty = NATIONS.filter((n) => n !== me.id && !seated.includes(n));
  const roundTrades = me.trades.filter((t) => t.round === p.round);
  const toAnswer = roundTrades.filter((t) => t.status === 'PROPOSED' && t.requiredApprovers.includes(me.id) && !t.approvals.includes(me.id)).length;
  const runnable = Math.min(me.assets.factory, a.iron, a.fuel);
  const factoryLine =
    me.assets.factory === 0
      ? 'You have no factories yet.'
      : `You have ${me.assets.factory} ${me.assets.factory === 1 ? 'factory' : 'factories'}. Each turns ${S.factory.iron} iron + ${S.factory.fuel} fuel into ${S.factory.capital} capital, and you have ${a.iron} iron and ${a.fuel} fuel free, so you can run ${runnable} right now.`;
  const link = (tab: Parameters<typeof goTo>[0], text: string) => (
    <button className="linklike" onClick={() => goTo(tab)}>
      {text}
    </button>
  );

  let title = '';
  let steps: ReactNode[] = [];
  let status: ReactNode = null;
  switch (p.phase) {
    case 'BRIEFING':
      title = 'Briefing: your production has arrived';
      steps = [
        `Your farms, mines and wells have produced. You now hold ${me.inventory.capital} capital, ${me.inventory.grain} grain, ${me.inventory.iron} iron and ${me.inventory.fuel} fuel.`,
        'Read the news on the left. There is nothing to submit in this phase.',
        'The facilitator opens Diplomacy next.',
      ];
      break;
    case 'DIPLOMACY':
      title = 'Diplomacy: trade and bid for harbors';
      steps = [
        <>Work out what you are short of. {factoryLine}</>,
        <>
          Talk to the other players, then {link('trade', 'propose a trade')}. Both sides accept, and it locks. Goods need a carrier with free shipping; capital needs none.
        </>,
        <>Optional: {link('harbors', 'request harbor rights')}. Rights start next round and give shipping, income and points.</>,
        'When the facilitator closes Diplomacy, locked trades are delivered and harbor bids are decided.',
      ];
      status = (
        <>
          {toAnswer > 0 && (
            <p className="whatnow-alert">
              {toAnswer} {toAnswer === 1 ? 'trade is' : 'trades are'} waiting for your answer. {link('trade', 'Open Trade')}
            </p>
          )}
          {players.length > 0 && <p className="muted small">Players in this game: {players.map((n) => SHORT[n]).join(', ')}.</p>}
          {empty.length > 0 && <p className="muted small">Nobody is playing {empty.map((n) => SHORT[n]).join(', ')}. A trade with them, or one they must carry, can never lock.</p>}
        </>
      );
      break;
    case 'DOMESTIC':
      title = 'Domestic: feed your people and run your factories';
      steps = [
        `Your people eat up to ${S.food.demand} grain and pay you ${S.food.capitalPerGrain} capital for each.`,
        <>{factoryLine}</>,
        `Spare grain can be sold, ${S.grainMarket.grainPerSale} grain for ${S.grainMarket.capitalPerSale} capital.`,
        `Army upkeep is paid now: ${M.homeUpkeep} capital per task group at home, ${M.foreignUpkeep} at a harbor.`,
        <>In {link('domestic', 'Domestic')}, choose factories and grain sales, check the preview, then press Submit.</>,
      ];
      status = me.orders.domestic ? <p className="whatnow-done">✓ Submitted. You can still change it until the phase closes.</p> : <p className="muted small">Not submitted yet. If you skip it, you run every factory you can and sell no grain.</p>;
      break;
    case 'ORDERS':
      title = 'Orders: build, and move your army';
      steps = [
        a.iron === 0
          ? `You have ${a.capital} capital and no iron free. Every build needs iron, so you can't build this round unless you traded for some.`
          : `You have ${a.capital} capital and ${a.iron} iron free to build with.`,
        <>
          In {link('orders', 'Orders')}, build things that start working next round. A farm costs {I.farm.capital} capital + {I.farm.iron} iron, a factory {I.factory.capital} + {I.factory.iron}, extra shipping {I.merchant.capital} + {I.merchant.iron}, a task group {I.group.capital} + {I.group.iron}.
        </>,
        `To take a harbor, send task groups to attack it (${M.fuelPerAttackingGroup} fuel each). A neutral harbor defends with ${S.neutralDefense}, and ties go to the defender, so you need at least ${S.neutralDefense + 1} groups.`,
        'Press Submit for builds and for army orders separately. If you skip, nothing is built and your groups stay where they are.',
      ];
      if (p.round === S.rounds) steps.unshift('This is the last round: anything you build now never starts working.');
      status = (
        <p className="muted small">
          Builds: {me.orders.investment ? '✓ submitted' : 'not submitted'} · Army: {me.orders.military ? '✓ submitted' : me.groups.some((g) => g.upkeepPaidRound === p.round) ? 'not submitted' : 'no active groups'}
        </p>
      );
      break;
    case 'RESOLUTION':
      title = 'Resolution: see what happened';
      steps = ['Battles at the harbors are decided and the round is recorded. Watch the board and the news.', p.round === S.rounds ? 'The facilitator reveals the final scores next.' : 'The facilitator starts the next round.'];
      break;
    case 'FINAL':
      title = 'The game is over';
      steps = [<>See {link('final', 'Final scores')} for everyone's National Power and secret objectives.</>];
      break;
  }

  return (
    <section className="whatnow">
      <h2>{title}</h2>
      <ol>
        {steps.map((s, i) => (
          <li key={i}>{s}</li>
        ))}
      </ol>
      {status}
    </section>
  );
}

// ---------------- What to do now (facilitator) ----------------

const FACILITATOR_STEPS: Record<string, string[]> = {
  BRIEFING: ['Read out last round\'s news (shown on the board panel).', 'Click Open Diplomacy.'],
  DIPLOMACY: [
    'Start the timer (3 minutes suggested). Players trade and bid for harbors.',
    'Remind them: both sides must accept a trade, and goods need a carrier.',
    'When time is up, close Diplomacy. Trades are delivered and harbor bids decided.',
  ],
  DOMESTIC: ['Start the timer (1 minute). Each player checks their Domestic screen and presses Submit.', 'Close Domestic when everyone has submitted or time is up.'],
  ORDERS: ['Start the timer (2 minutes). Players order builds and army moves.', 'Close Orders when everyone has submitted or time is up.'],
  RESOLUTION: ['Read out what happened at the harbors (news and board).', 'Start the next round.'],
  FINAL: ['Ask each player to open Final scores. Talk through what worked, what confused them, and whether their secret objective mattered.'],
};

export function FacilitatorWhatNow({ phase }: { phase: string }) {
  return (
    <div className="whatnow facilitator-script">
      <b>Your job now</b>
      <ol>
        {(FACILITATOR_STEPS[phase] ?? []).map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
    </div>
  );
}

// ---------------- How to play ----------------

export function HowToPlayButton({ className, rules }: { className?: string; rules?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className={className ?? 'btn ghost small'} onClick={() => setOpen(true)}>
        How to play
      </button>
      {open && <HowToPlay onClose={() => setOpen(false)} rules={rules} />}
    </>
  );
}

export function HowToPlay({ onClose, rules: version }: { onClose: () => void; rules?: string }) {
  const R = rulesFor(version ?? RULES_V0_1_VERSION);
  setScenario(R.version); // the numbers below follow this ruleset (the home screen shows the one new games use)
  const v2 = R.playerPhases === 'three';
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    document.body.classList.add('guide-open');
    return () => {
      window.removeEventListener('keydown', k);
      document.body.classList.remove('guide-open');
    };
  }, [onClose]);
  const n = S.nations;
  return createPortal(
    <div className="guide-backdrop" onClick={onClose}>
      <article className="guide" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="How to play">
        <header className="guide-head">
          <h2>How to play Meridian Strait</h2>
          <div>
            <button className="btn ghost small" onClick={() => window.print()}>
              Print
            </button>
            <button className="btn small" onClick={onClose}>
              Close
            </button>
          </div>
        </header>

        <h3>The goal</h3>
        <p>
          Four nations compete for {S.rounds} rounds. At the end, the nation with the most <b>National Power</b> (out of 100) wins. It counts three things, mostly from rounds{' '}
          {S.scoring.sustainedRounds.join(' and ')}:
        </p>
        <ul>
          <li>
            <b>Economy (up to 50):</b> farms, mines, wells and factories that are actually used (up to {S.scoring.utilizedCap}: {S.scoring.utilizedPointsPerFactory} per factory run, {S.scoring.utilizedPointsPerUnit} per unit of this round's production you use, trade away or sell), steady income each round (up to {S.scoring.incomeCap}: {S.scoring.incomePointsPerCapital * S.capitalUnit} per {S.capitalUnit === 1 ? '' : `${S.capitalUnit} `}capital of net income), and the capital you save (up to {S.scoring.reservesCap}: 1 per {S.scoring.reservesCapitalPerPoint} capital). Capital beyond {S.scoring.reservesCap * S.scoring.reservesCapitalPerPoint} adds nothing.
          </li>
          <li>
            <b>Harbors (up to 40):</b> rights at, or control of, Maravia and Estoria, up to {S.scoring.harborCap} each. Your best right at a harbor scores: ordinary access {T.ORDINARY.score}, secured {T.SECURED.score}, preferential {T.PREFERENTIAL.score}, primary {T.PRIMARY.score}. Holding a captured harbor scores {S.occupation.disrupted.score} while damaged, {S.occupation.restored.score} once repaired.
          </li>
          <li>
            <b>Army (up to {S.scoring.militaryCap}):</b> {S.scoring.pointsPerGroup} for each task group you have paid for and still hold at the end.
          </li>
        </ul>
        {v2 ? (
          <p>
            You see your own National Power after every round: what you would score if the game were scored on that round alone. The final score <b>averages rounds {S.scoring.sustainedRounds.join(' and ')}</b>, so a harbor right that only starts in round {S.scoring.sustainedRounds[1]} counts half. After round {S.rounds} your screen shows your exact final score. Rivals' scores stay hidden until the end. Each nation also has a secret objective: it scores nothing, but it is revealed at the end.
          </p>
        ) : <p>Exact scores stay hidden until the end. After rounds {S.scoring.standingsRounds.join(' and ')} everyone sees who is high, middle or low. Each nation also has a secret objective: it scores nothing, but it is revealed at the end.</p>}

        <h3>Your economy</h3>
        <ul>
          <li>
            Each farm makes {S.output.farm} grain, each mine {S.output.mine} iron, each oil well {S.output.well} fuel, every round.
          </li>
          <li>
            A factory turns {S.factory.iron} iron + {S.factory.fuel} fuel into {S.factory.capital} capital. That is the main way to make money.
          </li>
          <li>
            Your people eat up to {S.food.demand} grain a round and pay {S.food.capitalPerGrain} capital for each. Spare grain sells at {S.grainMarket.grainPerSale} for {S.grainMarket.capitalPerSale}.
          </li>
          {R.market && (
            <li>
              <b>Outside market</b> (in the Orders phase): buy grain at {R.market.buyPrice.grain} capital a unit, iron or fuel at {R.market.buyPrice.iron}. Sell {R.market.sellLot.iron} iron or {R.market.sellLot.fuel} fuel for {R.market.lotPrice} capital. It always works, but trading with another player is almost always the better deal.
            </li>
          )}
          <li>There is no debt. If you can't pay for something, it doesn't happen.</li>
        </ul>
        <table className="guide-table">
          <thead>
            <tr>
              <th>Nation</th>
              <th>Starts with</th>
              <th>Short of</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Iron Republic</td>
              <td>
                {n.IRON.mines} mines, {n.IRON.factories} factory, {n.IRON.capital} capital
              </td>
              <td>fuel and grain</td>
            </tr>
            <tr>
              <td>Meridian Commonwealth</td>
              <td>
                {n.MERIDIAN.factories} factories, {n.MERIDIAN.farms} farm, the most shipping ({n.MERIDIAN.shipping}), {n.MERIDIAN.capital} capital
              </td>
              <td>iron and fuel</td>
            </tr>
            <tr>
              <td>Continental Union</td>
              <td>
                {n.CONTINENTAL.farms} farms, {n.CONTINENTAL.mines} mine, {n.CONTINENTAL.capital} capital
              </td>
              <td>fuel, and has no factory</td>
            </tr>
            <tr>
              <td>Azhar Federation</td>
              <td>
                {n.AZHAR.wells} oil wells, {n.AZHAR.farms} farm, {n.AZHAR.capital} capital
              </td>
              <td>iron, and has no factory</td>
            </tr>
          </tbody>
        </table>
        <p>Nobody can do everything alone. That is why you trade.</p>

        <h3>A round, step by step</h3>
        {v2 ? (
          <>
            <ol>
              <li>
                <b>Negotiate (about 4 minutes).</b> Production has arrived. Talk, trade and bid for harbor rights. A trade locks when both sides accept and is delivered when the phase ends. Shipping is picked for you: the nation sending goods carries what it can, the other side carries the rest. If you both run out, name a third nation as carrier, usually for a fee.
                {R.carrierFee !== null && (
                  <>
                    {' '}
                    <b>Carrier fee:</b> every trade that ships goods pays at least {R.carrierFee} capital a unit of goods (capital itself is not cargo), and the carrier may ask more. The trade names which of the two sides pays{R.feeSplit ? ', or splits it half each' : ''}. The fee goes to whoever carries the goods; a share the payer carries on its own ships stays with it.
                  </>
                )}
              </li>
              <li>
                <b>Orders (about 3 minutes).</b> One screen: buy or sell on the outside market, run your factories, order builds for next round and send task groups to attack a harbor. Army upkeep is paid: {M.homeUpkeep} capital per group at home, {M.foreignUpkeep} at a harbor. The screen shows exactly what you will have after income and upkeep.
              </li>
              <li>
                <b>Results.</b> Harbor battles are decided and the news is published. Check your National Power.
              </li>
            </ol>
            <p>
              The clock starts by itself. When you are done, press <b>I'm ready</b>; the phase ends as soon as every player is ready. Each player can add 30 seconds once per phase. When the clock reaches 0:00 anyone may close the phase. Anything you haven't saved is skipped: your factories still run as far as they can, and your groups stay put. Empty seats may be played by the computer, under exactly the same rules.
            </p>
          </>
        ) : (
        <>
        <ol>
          <li>
            <b>Briefing.</b> Production arrives. Nothing to do.
          </li>
          <li>
            <b>Diplomacy (about 3 minutes).</b> Talk, trade and bid for harbor rights. A trade locks when both sides accept, and is delivered when the phase closes. Goods (not capital) take up shipping:
            one unit of capacity per unit of goods, from whoever carries them. That can be you, the other side, or a third nation who agrees, often for a fee.
          </li>
          <li>
            <b>Domestic (about 1 minute).</b> Choose how many factories to run and how much grain to sell. Army upkeep is paid: {M.homeUpkeep} capital per group at home, {M.foreignUpkeep} at a harbor.
          </li>
          <li>
            <b>Orders (about 2 minutes).</b> Build things for next round and send task groups to attack a harbor.
          </li>
          <li>
            <b>Resolution.</b> Harbor battles are decided and the news is published.
          </li>
        </ol>
        <p>The facilitator closes each phase. Anything you haven't submitted by then is skipped: your factories still run as far as they can, and your groups stay put.</p>
        </>
        )}

        <h3>Building (Orders phase)</h3>
        <table className="guide-table">
          <thead>
            <tr>
              <th>Build</th>
              <th>Cost</th>
              <th>Gives you, from next round</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Farm</td>
              <td>
                {I.farm.capital} capital + {I.farm.iron} iron
              </td>
              <td>+{S.output.farm} grain a round</td>
            </tr>
            <tr>
              <td>Mine (Iron, Continental only)</td>
              <td>
                {I.mine.capital} + {I.mine.iron} iron
              </td>
              <td>+{S.output.mine} iron a round</td>
            </tr>
            <tr>
              <td>Oil well (Azhar only)</td>
              <td>
                {I.well.capital} + {I.well.iron} iron
              </td>
              <td>+{S.output.well} fuel a round</td>
            </tr>
            <tr>
              <td>Factory</td>
              <td>
                {I.factory.capital} + {I.factory.iron} iron
              </td>
              <td>
                {S.factory.iron} iron + {S.factory.fuel} fuel → {S.factory.capital} capital
              </td>
            </tr>
            <tr>
              <td>Merchant fleet</td>
              <td>
                {I.merchant.capital} + {I.merchant.iron} iron
              </td>
              <td>+{S.merchantCapacity} shipping</td>
            </tr>
            <tr>
              <td>Task group</td>
              <td>
                {I.group.capital} + {I.group.iron} iron
              </td>
              <td>one more army unit</td>
            </tr>
          </tbody>
        </table>
        <p>Builds in the last round never start working, so they're wasted.</p>

        <h3>Harbors</h3>
        <p>Maravia and Estoria start neutral. During Diplomacy you can buy rights there. They start next round.</p>
        <table className="guide-table">
          <thead>
            <tr>
              <th>Right</th>
              <th>Price</th>
              <th>Lasts</th>
              <th>Gives each round</th>
              <th>Score</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Ordinary access</td>
              <td>{T.ORDINARY.price} capital</td>
              <td>{T.ORDINARY.term} round</td>
              <td>+{T.ORDINARY.capacity} shipping</td>
              <td>{T.ORDINARY.score}</td>
            </tr>
            <tr>
              <td>Secured access</td>
              <td>{T.SECURED.price} capital</td>
              <td>{T.SECURED.term} rounds</td>
              <td>+{T.SECURED.capacity} shipping</td>
              <td>{T.SECURED.score}</td>
            </tr>
            <tr>
              <td>Preferential concession</td>
              <td>bid, at least {T.PREFERENTIAL.minBid}</td>
              <td>{T.PREFERENTIAL.term} rounds</td>
              <td>
                +{T.PREFERENTIAL.capacity} shipping, +{T.PREFERENTIAL.commerce} capital
              </td>
              <td>{T.PREFERENTIAL.score}</td>
            </tr>
            <tr>
              <td>Primary concession</td>
              <td>bid, at least {T.PRIMARY.minBid}</td>
              <td>{T.PRIMARY.term} rounds</td>
              <td>
                +{T.PRIMARY.capacity} shipping, +{T.PRIMARY.commerce} capital
              </td>
              <td>{T.PRIMARY.score}</td>
            </tr>
          </tbody>
        </table>
        <p>
          Anyone can buy access. Each harbor has only one concession at a time: the highest bid wins it (on a tie, the bid that was locked in first), and losing bids pay nothing. Bids are secret until the phase ends. Rights bought in round {S.rounds} start after the game is over, so they score nothing.
        </p>

        <h3>Army</h3>
        <ul>
          <li>Each active task group has strength 1. A neutral harbor defends with strength {S.neutralDefense}. The higher strength wins, and a tie goes to the defender.</li>
          <li>Attacking costs {M.fuelPerAttackingGroup} fuel per group. You need at least {S.neutralDefense + 1} groups to take a neutral harbor.</li>
          <li>
            Capturing a harbor cancels everyone's rights there. Holding it costs {S.occupation.upkeep} capital a round on top of {M.foreignUpkeep} per group stationed there. It starts damaged; repairing it costs {S.occupation.restoration.capital} capital + {S.occupation.restoration.iron} iron.
          </li>
          <li>Nobody can attack another nation's homeland or its shipping.</li>
        </ul>

        <h3>Tips for your first game</h3>
        <ul>
          <li>Start with a trade that gets your factories running. That is usually the fastest money.</li>
          <li>Talk out loud. Offers are easier to agree face to face, then enter on screen.</li>
          <li>The board and the news show what everyone can see. Your tabs on the right are private.</li>
          <li>If you lose your seat, ask the facilitator for your rejoin code.</li>
        </ul>
      </article>
    </div>,
    document.body,
  );
}
