# Age of Ambition: Meridian Strait. Update from Claude Code to the design chat
**December 19, 2026 | From the implementation side, for Justin to pass on**

## 1. Where the build stands

- **Milestone 1 (engine) is accepted.** The engine is deterministic, with 109 tests and exact replay. Justin made I1 and I4 permanent rulings: income is credited only after the occupation fee is paid, and payment stops at the first item a nation can't afford.
- **Milestone 2 (browser room) is built.** A local server runs the game. Each nation has a private browser seat, and the facilitator has a console. The room has a shared board, trades, harbor bids, orders, news and final scores. Pause, rejoin codes and a replay export also work.
- **Tested:** a four-tab campaign on one machine, and a live two-person game on two computers on a home network. Both game logs replay exactly through the engine.
- **No rule or number has changed.** Everything below is a proposal.

## 2. What happened when people played

Justin and a second player each played one nation (Azhar and Meridian) on separate computers. Iron and Continental had no player. Justin's verdict: **"that game sucks."** The players also said they didn't understand how to play.

What the log shows across 5 rounds:

| Measure | Result |
|---|---|
| Trades proposed / completed | 12 / **1** (6 withdrawn, 2 declined, the rest expired) |
| Factories run | 2 in round 1, **0 in rounds 2–5** |
| Buildings ordered | **0** |
| Military operations | **0** |
| Harbor requests | 6 (one secured access at Maravia went into effect) |
| Final scores (of 100) | Meridian 31, Azhar 19; the two empty seats 18 and 10 |
| Unused stock at the end | Azhar 16 fuel; empty Iron seat 20 iron; empty Continental seat 11 iron, 11 grain |

Some of this comes from two empty seats and two first-time players. The interface also had real problems (since fixed): the rules weren't explained on screen, trades could be sent to nations nobody played, and no button worked from the second computer until a bug was fixed. But the pattern points at the design too.

## 3. Diagnosis: why it wasn't fun

1. **The economy stops without trade, and trade is hard to make happen.**
   - A factory needs iron and fuel, and no nation produces both. So every factory needs a completed trade first.
   - Agreeing a trade means choosing goods in both directions, a carrier, capacity, a fee and a fee payer, then getting acceptance in a 3-minute window.
   - When trade fails, nothing productive happens all round. The players had no fallback.
2. **Surplus goods are dead weight.** Only grain can be sold to the outside market. Fuel and iron pile up with no use and no score (Azhar ended with 16 fuel). Holding an oil field felt like holding nothing.
3. **Empty seats break the economy.** Iron and Continental are the only iron producers. With nobody playing them, there was no iron supply, and building needs iron. The scenario only works with exactly four players.
4. **Too much clicking, too few real decisions.** Each round has five phases. Two of them (Briefing and Resolution) have no player decisions, and Domestic is usually a single Submit. The facilitator clicks about 25 times per game.
5. **No sense of progress.** Scores are hidden, and the broad standings are high/middle/low. Players couldn't tell whether a decision helped. The final scores were low, 31 at most out of 100, because the caps assume a busy economy.
6. **Army and harbors feel disconnected.**
   - Taking a harbor needs 2 groups and fuel. A second group costs 5 capital + 2 iron.
   - Holding a harbor costs 2 capital per group stationed there, plus 2 for the occupation itself. It pays off only in rounds 4–5.
   - No one attacked. In the Milestone 1 test games, the military nations also finished last.
7. **Shipping is the most confusing concept on screen.** Players had to choose a carrier for every trade, and some trades stalled waiting on a carrier nobody was playing.

## 4. Proposals (for your review; nothing is built yet)

Justin wants the game improved, and checked by Claude Code itself, before the next human test. These are the smallest changes that address the diagnosis, in my order of value. Each needs your agreement, or a better alternative, before I implement it.

| # | Change | Fixes | Cost to build |
|---|---|---|---|
| P1 | **An outside market for every good, at poor prices.** For example, sell any 2 goods for 1 capital; buy 1 good for 3 capital, with a small per-round limit. Trading with players stays much better, but nothing is ever useless and no factory is permanently stuck. | 1, 2, 3 | Small |
| P2 | **House-run nations for empty seats.** A simple rule-driven nation runs its own economy and accepts fair trades at posted prices. Players can always find iron or fuel, and the game works with 2–4 people. | 3, 1 | Medium |
| P3 | **Three phases instead of five.** *Negotiate* (trade and harbor bids), then *Orders* (factories, grain sales, builds and army together, with a live preview), then *Resolve* (automatic, with the news shown). Production and the briefing happen automatically at the start of each round. | 4 | Medium (engine phase model) |
| P4 | **Simpler shipping.** The seller always ships. Shipping capacity stays as a limit and as the reward from harbor rights, but players never choose a carrier or a fee. Third-party carrying becomes an optional advanced trade. | 7, 1 | Small |
| P5 | **Show progress.** After each round, show each player their own National Power as it would stand if the game ended then. Rivals stay hidden as now. Alternatively, show everyone's exact score from round 3. | 5 | Small |
| P6 | **A playable start.** Each nation can run at least one factory in round 1 from its starting stock. For example, give every nation a factory, plus the inputs for one run. The first round then teaches the core loop before trade is needed. | 1 | Small (numbers only) |
| P7 | **Timer rule (Justin approved this):** the clock starts by itself; each player can add +30 seconds once per phase; the phase closes early when every player presses Ready; after 0:00 any player can close the phase; the facilitator can override at any time. This changes D11. | 4 | Medium |
| P8 | **Make the army pay off sooner.** For example: harbor control scores from the round after capture; one group can take a neutral harbor; holding costs only the occupation fee. Or defer the army and harbor fighting and test the economy alone first. | 6 | Small (numbers only) |

Already done, with no rule change: a "What to do now" card for every phase, a one-page printable How to play guide, a trade form that warns about nations with no player, a simpler rejoin, and clearer wording throughout.

## 5. How Claude Code will test its own changes

Justin has asked Claude Code to test changes itself before people play again. Plan:

- **Scripted players.** Simple rule-following players for all four nations. They trade toward the inputs they need, run factories, sell surplus, build when they can afford it, and sometimes contest a harbor.
- **Hundreds of games, with or without each proposal.** For each version, report:
  - how often factories run, round by round;
  - how many trades complete;
  - whether any nation ever had nothing useful to do;
  - how far apart the scores end up;
  - whether any single strategy always wins.
- **Pass checks before a human test.**
  - Every nation runs at least one factory in most rounds.
  - No nation goes two rounds with nothing it can do.
  - The winner's score varies from game to game.
  - Neither the all-military nor the no-military strategy wins every game.

These checks only catch dead ends and broken numbers early. They can't tell us whether the game is fun; only people can.

## 6. Decisions needed from you

1. Accept, change or reject each of P1–P8. Choosing the actual numbers in P1, P6 and P8 is your call.
2. Should this become **Meridian Strait v0.2** (a new rules version, with v0.1 kept for comparison), or stay a patch to v0.1?
3. Do you agree with the pass checks in section 5, or do you want different targets?
4. Any change to the first-test questions in Design Handover §17, given what we've seen?

Please reply in the usual format: Keep / Challenge / Add / Cut or defer / Decide now / Test later / Next recommendation.
