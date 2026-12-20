# Age of Ambition: full project handoff for an outside review

December 20, 2026. Written by Claude Code, the implementation side, for Manus to review.

- **Repository (public):** https://github.com/levrly/age-of-ambition
- **Latest commit when written:** `c6d4490`

This handoff stands on its own. Each section links to the file in the repository that holds the full detail.

---

## 0. What we'd like from you

Please review the project as an outside reviewer: the design, the build, the evidence and the process. You don't need to
be polite about it. The most useful answers would be:

1. **The game.**
   - Does the current prototype test the right question for this vision?
   - What is most likely to stop it from becoming fun?
   - Which of the open rule questions in section 8 would you decide now, and how?
2. **The evidence.**
   - What can and can't be concluded from:
     - one short human session;
     - 400 bot games;
     - two games played by AI players?
   - What should the next human session measure?
3. **The build.**
   - Is the engine, room and client architecture sound for where this is going?
   - Anything risky, over-built or missing?
   - Code review findings are welcome. Section 6 says how to run it.
4. **The process.**
   - Roles are split across a product owner, a design chat and an implementation agent (section 1).
   - Is anything falling through the gaps?

Please use the design side's usual format: **Keep / Challenge / Add / Cut or defer / Decide now / Test later / Next
recommendation.**

---

## 1. The project and who does what

**Age of Ambition** is an original multiplayer strategy game in an alternate-history world, 1900–1970. Players take
established nations from agrarian or early-industrial economies to modern powers.
- **Tagline:** "Strategically serious. Visually playful. Socially competitive."
- **Wars and alliances:** there is no scripted world war. War and alliances come from competition over resources,
  markets, shipping and security.
- **Inspirations:** board and PC strategy games, such as trade-and-negotiation games, territory games and 1990s nation
  builders. It is not a remake of any of them.
- **Full vision:** [Design Handover v0.2](https://github.com/levrly/age-of-ambition/blob/main/docs/design/Age_of_Ambition_Design_Handover_v0.2.md),
  section 3 (the decision register D01–D19).

The vision document itself names the risk: **scope inflation**. Its recommendation (§17) is to "make one great round"
first: a small fictional map, four nations, a contested harbor, simultaneous orders and a news digest. Only if that is fun
does the larger game make sense. **Everything built so far is that small prototype, called *Meridian Strait*.** None of
the wider vision is implemented: the calendar, technology, population, press warfare, tactical combat or art.

| Role | Who | Owns |
|---|---|---|
| Product owner | Justin | Direction, approvals, final say on rulings |
| Design side ("the design chat") | ChatGPT, with Justin | The rules and every number. Writes the rulebooks and approves rule changes |
| Implementation | Claude Code | Engine, room, client, tests, automated and simulated testing, reports back to the design chat |
| Earlier technical review | Grok | Produced the accepted Implementation Defaults v0.1 |
| This review | Manus | See section 0 |

**Working rules the implementation side follows:**
- The design side owns the rules. Claude Code never changes a number on its own. Any interpretation that could change an
  outcome is asked first and recorded in the [decision log](https://github.com/levrly/age-of-ambition/blob/main/docs/decision-log.md).
- From the starting brief: "Do not substitute automated simulations for human playtesting." Bot runs and AI-player games
  are labelled as such and are only used to find problems before people play.
- Every rules version is kept, and the old one stays playable, so versions can be compared.
- Nothing is deployed or hosted publicly. The game runs on a local machine or home network.

---

## 2. Timeline

All on December 19–20, 2026, in order (commit hashes in brackets).

1. **Milestone 0: plan** (`fab3a3a`).
   - Claude Code read the frozen rulebook, the defaults and the build handoff.
   - It produced an [implementation plan](https://github.com/levrly/age-of-ambition/blob/main/docs/implementation-plan.md)
     and 15 blocking ambiguities (B1–B15), each with a proposed default.
   - Justin approved all of them, with three clarifications.
2. **Milestone 1: headless engine** (`12ab57f` → `9a7bb18`).
   - A deterministic rules engine with no user interface.
   - Acceptance gates G1–G14, a worked-example fixture, two scripted five-round campaigns and replay fingerprints.
   - Justin accepted it ([report](https://github.com/levrly/age-of-ambition/blob/main/docs/acceptance/milestone-1.md)) and
     ruled on implementation notes I1 and I4.
3. **Milestone 2: local browser room** (`c745164` → `705310d`).
   - A local server with four private browser seats and a facilitator console.
   - Verified with a four-tab campaign whose log replays to the same fingerprint
     ([report](https://github.com/levrly/age-of-ambition/blob/main/docs/acceptance/milestone-2.md)).
4. **First human session: a LAN dry run** (`8a68957` → `d507b85`).
   - Justin and a second player each played one nation, on separate computers. The other two seats were empty.
   - Verdict: **"that game sucks."** The players also said they didn't understand how to play. Section 5.1 has the
     numbers.
   - Claude Code diagnosed why and proposed eight changes (P1–P8) to the design chat
     ([note](https://github.com/levrly/age-of-ambition/blob/main/docs/updates/2026-12-19-update-for-design-chat.md)).
5. **Ruleset v0.2** (`7f79502` → `b87ab1d`).
   - The design chat approved a version of P1–P8 as "notes 1–8".
   - Claude Code built them as a new ruleset. v0.1 is kept and is still the engine default.
   - It ran 200 bot games under each ruleset ([results](https://github.com/levrly/age-of-ambition/blob/main/docs/playtest/automated-campaigns.md)).
6. **Getting ready for playtest 2** (`3eb91a1` → `f21c950`).
   - A four-tab self-test of the real room ([self-test](https://github.com/levrly/age-of-ambition/blob/main/docs/playtest/playtest-2-self-test.md)).
   - A facilitator script with debrief questions
     ([script](https://github.com/levrly/age-of-ambition/blob/main/docs/playtest/playtest-2-facilitator-script.md)).
   - A phone layout and an end-of-game story screen.
7. **Simulated playtest 2** (`ea4ad29`).
   - Justin has no group to play with yet, so he asked for a simulation.
   - Eight AI players (Claude Sonnet) played two full games in a real v0.2 room, with table talk, notes and debriefs
     ([report](https://github.com/levrly/age-of-ambition/blob/main/docs/playtest/simulated-playtest-2-report.md)).
8. **Screen fixes from the simulation** (`c812ca6`). Six changes to the screens only, with no rule changes. Section 3.4
   lists them.
9. **Handoff to the design chat** (`c6d4490`). Five rule questions are waiting for an answer
   ([note](https://github.com/levrly/age-of-ambition/blob/main/docs/updates/2026-12-20-simulated-playtest-for-design-chat.md)).

---

## 3. The game as it stands: Meridian Strait

### 3.1 Core rules (v0.1, frozen)

Source: [Playable Foundation v0.1](https://github.com/levrly/age-of-ambition/blob/main/docs/design/Age_of_Ambition_Meridian_Strait_Playable_Foundation_v0.1.md)
plus [Implementation Defaults v0.1](https://github.com/levrly/age-of-ambition/blob/main/docs/design/Meridian_Strait_Implementation_Defaults_v0.1.md)
(D1–D9). The rulebook calls every number "a balance hypothesis, not a proven rule".

**The setup**
- Four nations play five rounds, with a target of 45–60 minutes.
- Two neutral harbors, Maravia and Estoria, sit in the strait between them.
- Every nation can trade with every other. There is no map movement, no conquest of home countries and no attacks on
  shipping.

**Starting positions.** Every nation also starts with 1 grain, 1 iron, 1 fuel and 1 task group.

| Nation | Capital | Farms | Mines | Oil wells | Factories | Shipping | Private objective (not scored) |
|---|---:|---:|---:|---:|---:|---:|---|
| Iron Republic | 10 | 0 | 2 | 0 | 1 | 3 | Run two factories in one round |
| Meridian Commonwealth | 14 | 1 | 0 | 0 | 2 | 6 | Hold preferential or primary rights at both harbors |
| Continental Union | 10 | 2 | 1 | 0 | 0 | 3 | Export the most grain |
| Azhar Federation | 10 | 1 | 0 | 2 | 0 | 3 | Supply fuel to every other nation once |

**The economy**
- Production: a farm makes 2 grain, a mine 2 iron, a well 2 fuel.
- A factory turns 1 iron + 1 fuel into 5 capital. No nation produces both iron and fuel, so factories depend on trade.
- Each nation eats up to 2 grain a round, and each grain eaten gives 1 capital.
- Builds:
  - farm: 4 capital + 1 iron;
  - mine: 4 + 1 (Iron and Continental only);
  - well: 5 + 1 (Azhar only);
  - factory: 5 + 2;
  - merchant shipping (+2 capacity): 3 + 1;
  - task group: 5 + 2.
- Everything you build starts working the round after. A round-5 build is paid for but does nothing.

**Trade.** Prices are free-form, and goods and capital trade together. Each trade:
- reserves its goods when both sides accept;
- settles at the end of the phase;
- uses shipping capacity, 1 per unit of goods.

**Harbor rights.** These are bought in Diplomacy and start next round.

| Right | Price | Term | Benefit | Score per round |
|---|---|---|---|---|
| Ordinary access | 1 | 1 round | +1 shipping | 5 |
| Secured access | 3 | 2 rounds | +2 shipping | 10 |
| Preferential concession | bid, min 3 | 2 rounds | +3 shipping, +1 capital | 15 |
| Primary concession | bid, min 6 | 2 rounds | +4 shipping, +2 capital | 20 |

- Access is open to everyone.
- Each harbor has one exclusive concession slot. The highest bid wins it, and on a tie the bid locked first wins.

**Military**
- Upkeep: a group costs 1 capital a round at home and 2 at a harbor.
- Attacking costs 1 fuel per group. A neutral harbor defends at 1, and ties go to the defender, so taking one needs 2
  groups.
- Occupying a harbor costs 2 capital a round. It scores 15 while damaged and 20 once restored, which costs 2 capital + 1
  iron.

**Score: National Power out of 100**, using the average of rounds 4 and 5 where marked.

| Part | Maximum | How it is earned |
|---|---:|---|
| Economy in use (rounds 4–5) | 20 | 4 per factory run; 2 per produced unit used, exported or sold |
| Net income (rounds 4–5) | 20 | 2 per capital of net income |
| Savings (end) | 10 | 1 per 2 capital |
| Harbors (rounds 4–5) | 20 each, 40 in all | Your best right at each harbor, by tier |
| Army (end) | 10 | 5 per paid group still held |

Ties are broken by economy, then harbors, then the win is shared.

**Turn order (v0.1).** Each round has five phases: Briefing, Diplomacy, Domestic, Orders and Resolution. A facilitator
advances them by hand.

### 3.2 Ruleset v0.2 (built for playtest 2)

The design chat approved notes 1–8. The full delta is in
[meridian-strait-v0.2-delta.md](https://github.com/levrly/age-of-ambition/blob/main/docs/rules/meridian-strait-v0.2-delta.md),
and the rulings are V1–V8 in the decision log.

1. **Outside market.**
   - Buy grain for 2 capital, and iron or fuel for 3.
   - Sell 2 grain, 3 iron or 3 fuel for 1 capital.
   - The prices are deliberately poor, so that it acts as a floor and backstop and trading with players stays better.
2. **No new factories.** Starting stock is unchanged, but the market means every factory can run from round 1.
3. **Automatic shipping.** The sender carries first, then the receiver. Third-party carriers with a fee are kept as an
   option.
4. **Computer players fill empty seats.** They see only their own seat's view and act through ordinary commands. Both are
   enforced by tests.
5. **Three player phases:** Negotiate, Orders and Results. Underneath, the engine still runs its five tested phases.
6. **Each player sees their own estimated National Power** and its parts, plus projected income, shortages and
   opportunities. Rivals stay hidden.
7. **Timer.**
   - The clock starts by itself.
   - Each player can add 30 seconds once per phase.
   - The phase closes when everyone is Ready, or when anyone closes it after 0:00. The facilitator can override.
   - Phase lengths are 4, 3 and 3 minutes.
8. **No rebalancing yet.** Military costs, combat, harbor values, build costs and scoring weights are unchanged.

### 3.3 Rulings that pin the interpretation

The [decision log](https://github.com/levrly/age-of-ambition/blob/main/docs/decision-log.md) records each ruling with its
source, its status and the test that pins it:
- **B1–B15:** blocking ambiguities, all approved by Justin. Examples:
  - B1: concession bids rank by amount, and a tie goes to the earlier bid.
  - B4: what counts as "used" production.
  - B6: the payment order when capital is short.
  - B13: round-5 builds are allowed but do nothing.
- **N1–N3:** what is public and what is private.
- **I1–I4:** engine choices. Justin made I1 and I4 permanent for the prototype.
- **M1–M6:** room behaviour with no rule effect.
- **V1–V8:** v0.2. V1–V3 include implementation choices that can change outcomes, and these are still waiting for the
  design chat's explicit confirmation (section 8, part A).

### 3.4 Screen changes since the simulation (no rule change)

1. After round 5, "Your position" shows your exact final score. A test checks that it equals the revealed score. Earlier
   rounds are labelled "if the game were scored on round N alone".
2. "How to play" lists every score part's maximum and how it is earned, the harbor tier scores, the tie rule, and that
   bids are secret.
3. Pressing Ready while trade offers are still open asks first, because open offers expire when the phase ends.
4. Each offer shows what you can still spare, and whether you lack a good or have already promised it elsewhere.
5. The harbor screen warns that rights bought in round 4 count half and rights bought in round 5 score nothing.

---

## 4. The build

**Stack.** TypeScript throughout, on Node 20 or later.
- Engine: pure functions with no I/O.
- Server: a small local Node HTTP server. Clients poll it.
- Client: React and Vite.
- Tests: Vitest. There are about 10,600 lines of TypeScript across `src/`, `scripts/` and `tests/`.

**Layout**

```
src/scenario/   all v0.1 numbers (meridian-strait.v0_1.ts); v0.2 differences (rulesets.ts); objectives (server only)
src/engine/     createGame/apply; one module per phase; reservations; invariants; scoring; projection (what each seat
                may see); outlook (own-score panel); story (end-of-game recap); replay and SHA-256 state fingerprints
src/server/     room: seats and tokens, idempotent commands, pause, clock, Ready, bots tick, save/restore, export
src/client/     React seat view, facilitator console, board, three-phase flow, How to play guide, final story
src/bots/       simple deterministic computer players (seat view only) and the campaign runner
scripts/        replay CLI, fixture builder, room launcher, bot campaigns, AI-player simulation harness (scripts/sim)
tests/          engine (gates G1–G14, rulings), server (room, HTTP, flow), bots; 140 tests in all
fixtures/       two scripted five-round campaigns with golden fingerprints
docs/           design sources, plan, decision log, acceptance reports, playtest reports, updates
```

**Design choices worth reviewing**
- **Determinism and replay.**
  - The engine never mutates its input. A rejected command leaves the state unchanged.
  - Every game exports a command log that replays to the same SHA-256 fingerprint.
  - Each human, bot or simulated game can be audited this way, and the reports' numbers are checked against replays.
- **Invariants after every command:**
  - no negative or fractional quantities;
  - nothing committed twice;
  - carrier capacity never exceeded;
  - groups stationed only where allowed.
- **Privacy by projection.**
  - Each seat receives only `projectFor(game, seat)`.
  - The tests check that rivals' private state never reaches a seat, and that changing a rival's hidden state doesn't
    change a bot's decisions.
  - National objectives are kept out of the browser bundle.
- **Versioned rules.** Every number lives in scenario config, and a test pins each one to the rulebook. v0.1 and v0.2 run
  side by side from the same seed.
- **The room.**
  - Each seat has a secret token, plus a short rejoin code for moving to another device.
  - Retried requests are applied once.
  - Refusals are normal answers, not errors.
  - The game saves to disk after every action, and a server restart resumes it.

**Known limits.** These are deliberate prototype cuts:
- plain HTTP;
- trust for everyone on the local network;
- no accounts;
- no realtime transport (the clients poll);
- no deployment;
- no art beyond a schematic board.

---

## 5. The evidence so far

### 5.1 The first human session: LAN dry run, v0.1, two humans and two empty seats

| Measure | Result |
|---|---|
| Trades proposed / completed | 12 / **1** |
| Factories run | 2 in round 1, **0 in rounds 2–5** |
| Builds / attacks | 0 / 0 |
| Final scores (of 100) | 31 and 19 for the two humans; 18 and 10 for the empty seats |
| Verdict | "that game sucks"; the players didn't understand how to play |

**The diagnosis**
1. Factories stall without trade, and trade was hard to make happen.
2. Surplus goods were worthless.
3. With empty seats, the scenario had no iron supply.
4. There were too many clicks for too few decisions.
5. Players had no sense of progress.
6. The army didn't pay off.
7. Shipping confused people.

v0.2 was the response. **v0.2 has not yet been played by people.**

### 5.2 Bot campaigns: 200 games per ruleset, the same seeds, simple deterministic bots

These measure dead ends, not fun.

| Measure | v0.1 | v0.2 |
|---|---:|---:|
| Rounds where a nation's factories all sat idle | 11% | 1% |
| Trades completed per game | 15.4 | 16.3 |
| Market share of factory inputs | – | 4% |
| Peak unused stockpile held by one nation | 30 | 13 |
| Games with a soft lock (a nation passive 2 rounds running) | 10% | 7% |
| Games with at least one attack | 20% | 20% |

**Win share by nation, v0.1 → v0.2**

| Nation | v0.1 | v0.2 |
|---|---:|---:|
| Iron | 33% | 37% |
| Azhar | 19% | 36% |
| Continental | 34% | 24% |
| Meridian | 14% | 4% |

**What the bot runs flagged**
- Continental is the weakest economic identity: 12% passive rounds, against 0–1% for the other nations.
- The market helps Azhar most and Meridian least.

### 5.3 Simulated playtest 2: AI players, v0.2, two games

**How it was run**
- Eight Claude Sonnet agents each played one nation, in a real room through a text view of their own seat.
- They negotiated in shared table talk, out loud or in whispers.
- Each was told to play like a first-timer, a strategist, a dealmaker or an optimizer, and the two games swapped these
  around.
- Each player answered the facilitator's debrief questions.

**Results**

| Nation | Game A | Game B |
|---|---|---|
| Iron | 83, 1st | 65, 3rd |
| Continental | 66, 2nd | 80, tied 1st |
| Azhar | 63, 3rd | 80, tied 1st |
| Meridian | 28, 4th | 34, 4th |

**What it suggests.** Each finding was checked against the replay.
- Harbors decided both games.
  - In game B, a cheap round-1 concession (minimum bid 3) gave Meridian about half of its interim score after round 2, but those rights expired before the scored rounds 4 and 5, and Meridian finished last. (Corrected after review: an earlier version said it was half of a leader's final score.)
  - Two bids tied, and no player knew the tie rule.
- Meridian came last twice, with two different player types.
- There were no attacks in either game.
- The on-screen score confused players: it showed one round, while the final averages rounds 4 and 5.
- Trade offers expired without warning when everyone pressed Ready.
- Round 5 felt flat.
- All eight players said they would play again. **This is the least trustworthy finding**, because AI players are polite.

**One correction.** Some complaints came from the simulation's text view, which left out tier scores and caps that the
real screens already showed. The report says so.

**Limits.** AI players don't bluff, tire or get bored, and two games is a small sample.

---

## 6. How to run it

```bash
git clone https://github.com/levrly/age-of-ambition && cd age-of-ambition
npm install
npm test                                  # 140 tests
npm run typecheck
npm run replay -- fixtures/economic-5r.json
npm run replay -- docs/playtest/sim/session-A-log.json   # replays a simulated game to its fingerprint
npm run room -- --new                     # http://localhost:5174, v0.2, computer players in empty seats
npm run campaigns -- --seeds 200          # bot comparison v0.1 vs v0.2
```

**To play alone:** run `npm run room -- --new`. Open the printed facilitator link in one tab and `http://localhost:5174`
in another, join any nation with the room code, and press Start. The computer plays the other three nations.

---

## 7. Where things stand

**Done**
- A v0.2 build, ready for a human playtest. It has been checked in the browser on desktop and at phone width.
- A facilitator script with debrief questions.
- Bot and simulated evidence.
- Screen fixes from the simulation.

**Not done**
- **A real human playtest of v0.2.** This is the main gap. Justin doesn't have a group yet.
- **No rule changes since v0.2.** Every balance problem found so far is reported, not fixed, as the design chat asked
  ("no rebalancing yet").
- **Nothing from the wider vision**, such as the calendar, technology, population, press or tactical combat, and no art.

**Waiting on**
- The design chat's answers to the open questions in section 8.
- People for playtest 2.

---

## 8. Open questions

### A. Waiting on the design chat since v0.2 (no answer recorded in the repository)

1. **Market scoring and timing.** Do you accept these implementation choices?
   - Market purchases count against net income, and market sales count as used production.
   - Purchases arrive before factories run, and sales happen after.
   - There is no volume cap.
2. **Meridian's start.** Is a market purchase enough to run its second factory in round 1, or should it start with 1
   extra iron and 1 extra fuel?
3. **Continental and Meridian.** Should Continental's soft locks and Meridian's low win share be fixed in the next
   ruleset, or should we wait for human data?
4. **Playtest 2 seating.** Should Continental always be a human seat in playtest 2?

### B. Raised by the simulated playtest (sent to the design chat on December 20)

1. **Harbor weight.** Harbors decided both games. Is their weight intended? If not,
   which lever should change: tier scores, minimum bids or the 40-point cap?
2. **Bid information.** Should players learn anything about rivals' bids, either the winning margin afterwards or live
   bids?
3. **Meridian.** Give it the alternative start, or change the factory return for everyone?
4. **Army.** Is a peaceful table fine for this scenario, or should attacking be cheaper or more rewarding?
5. **Late game.** The caps on economy, savings and income are often reached, so late capital is wasted. Should round 5
   offer something worth spending on?

### C. Bigger questions we'd value your view on

- **Fun.** Is "trade for inputs, run factories, bid for harbors" a strong enough core loop for the vision? Or is the fun
  supposed to come from systems this prototype deliberately leaves out, such as press, rivalry and conflict?
- **The army.** Military play is rare in every test, by humans, bots and AI players alike. Is that a tuning problem, or a
  sign the scenario has no reason to fight?
- **The next human test.** What is the smallest test that would give a clear go or no-go on the core loop?

---

## 9. Where to look, in priority order

1. [Design Handover v0.2](https://github.com/levrly/age-of-ambition/blob/main/docs/design/Age_of_Ambition_Design_Handover_v0.2.md): the vision.
2. [Playable Foundation v0.1](https://github.com/levrly/age-of-ambition/blob/main/docs/design/Age_of_Ambition_Meridian_Strait_Playable_Foundation_v0.1.md) and the [v0.2 delta](https://github.com/levrly/age-of-ambition/blob/main/docs/rules/meridian-strait-v0.2-delta.md): the rules.
3. [Decision log](https://github.com/levrly/age-of-ambition/blob/main/docs/decision-log.md): every interpretation and approval.
4. [Dry-run update](https://github.com/levrly/age-of-ambition/blob/main/docs/updates/2026-12-19-update-for-design-chat.md), [v0.2 results](https://github.com/levrly/age-of-ambition/blob/main/docs/updates/2026-12-19-v0.2-results-for-design-chat.md) and [simulated playtest update](https://github.com/levrly/age-of-ambition/blob/main/docs/updates/2026-12-20-simulated-playtest-for-design-chat.md): what was sent to the design chat, in order.
5. [Simulated playtest report](https://github.com/levrly/age-of-ambition/blob/main/docs/playtest/simulated-playtest-2-report.md) and the [game A](https://github.com/levrly/age-of-ambition/blob/main/docs/playtest/sim/session-A-transcript.md) and [game B](https://github.com/levrly/age-of-ambition/blob/main/docs/playtest/sim/session-B-transcript.md) transcripts.
6. [Bot campaigns](https://github.com/levrly/age-of-ambition/blob/main/docs/playtest/automated-campaigns.md).
7. [Milestone 1](https://github.com/levrly/age-of-ambition/blob/main/docs/acceptance/milestone-1.md) and [Milestone 2](https://github.com/levrly/age-of-ambition/blob/main/docs/acceptance/milestone-2.md) acceptance reports, and the [README](https://github.com/levrly/age-of-ambition/blob/main/README.md).
8. Code: `src/engine/` first, then `src/server/room.ts`, `src/client/`, `src/bots/`.
