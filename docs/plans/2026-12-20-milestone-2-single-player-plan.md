# Milestone 2 plan: single-player Meridian Strait

December 20, 2026. Status: **approved** (Justin; design chat: "Approved. Proceed"; Manus brief "Get Justin playing").
Implementation in progress.

**Added at approval:**
- **Start screen and lifecycle:** Start Solo, Continue and Play Again, with the old game archived and recoverable.
  The group-game entry stays as a separate choice.
- **Flag this moment:** one sentence, saved locally with the round, phase, nation, rules version, command-log position
  and time.
- **Three first-turn prompts** for the chosen nation.
- **Fewer interruptions:** computer actions and accounting are automatic, and Results is short and skippable.
- **Unsaved orders** are never approved or thrown away silently.
- **The board** is a contained visual upgrade with a clear board-game identity: a small, coherent set of pieces designed
  in Figma, not a large redesign.
- **Next milestone:** checkpoints, rewind and branching, then the World Analyst.

**Goal:** Justin can start a game alone, pick a nation, play all five rounds against three computer players on a
board that's clear at a glance, and start again, without a facilitator or other people.

---

## 1. Decisions taken (Justin, December 20)

| # | Decision | Effect |
|---|---|---|
| S1 | Two computer-player levels: **Steady** (today's behaviour, unchanged) and **Competitive** (bids for concessions, attacks when it can afford to and is likely to win) | Steady keeps every existing test and the 400-game comparison valid |
| S2 | **No clock in solo games.** You press Ready when done. The timer stays available as an option | The approved timer rule V7 still applies to group games |
| S3 | **Hints use only public facts and your own state.** Your idea is recorded for later: better information about a rival through newspapers or an embassy in their country. It needs its own rules, so it is not built now | See section 6 |
| S4 | **Justin approves every rule.** A new Creative Vision Bible (v0.3) records the long-term vision from the directive. The 1900–1970 vision document is kept for the record. Nothing in the Bible is built yet | A new document only |
| S5 | **The board is designed in Figma first**, then built in code from that design | See section 4 |
| S6 | When a computer player declines your trade, it says why, using only what it can see. No haggling or counter-offers yet | This was the default; tell me if you want counter-offers |

## 2. What exists, and what's missing

| Needed for the goal | Status |
|---|---|
| Rules engine, all five rounds, scoring, replay | ✅ Built and tested |
| Computer players for empty seats, under the same rules and information limits | ✅ Built (Steady level) |
| Trade, harbor bids, builds, army, outside market | ✅ Built |
| Final scores and the end-of-game story | ✅ Built |
| Reliability fixes from the outside review (drafts, Ready, previews, forecasts, clock, wording) | ✅ Built (7682269) |
| One-click solo start: pick a nation and go | ❌ Today it takes a facilitator link, joining and pressing Start |
| "New game" at the end | ❌ |
| A board that shows the game at a glance, with clickable actions | ⚠️ Today's board is a simple diagram; the actions live in tabs |
| Hints based on the game state | ⚠️ Partly: the "Your position" panel lists shortages and opportunities |
| A stronger computer opponent | ❌ |

## 3. The work, in order

Each step ends in something you can see or play. **You can start playing after step 1**, on today's board, while
steps 2–5 continue.

### Step 1. Play solo (first playable)

- **What you get:** run `npm run play`, and your browser opens on a start screen. Pick a nation (four cards, each with
  what it produces and what it's short of) and a computer level. The game starts at once.
- **How it works:**
  - A solo room is an ordinary v0.2 room. You hold one seat, the computer holds the other three, the clock is off, and
    Start happens automatically. There's no facilitator screen, though a hidden facilitator key is still kept so the
    game can be exported and replayed.
  - "New game" (at the end, or from a menu during play) archives the current game and starts a fresh one. Closing the
    browser and running `npm run play` again resumes the game in progress.
  - Every solo game records its computer-player seed and level, so it can be replayed exactly.
- **Group games are unchanged:** `npm run room` works exactly as today. The solo launcher is a separate entry point
  that uses the same room code.
- **Tests:**
  - a solo game for each of the four nations, played to the end through the real server;
  - New game and resume;
  - the clock never blocks anything;
  - all the existing tests still pass.

### Step 2. Competitive computer players

- **Steady** stays exactly as it is. The tests check that its decisions are unchanged, seed for seed.
- **Competitive** changes how the computer decides. It never changes a rule or what the computer can see:
  - bids for preferential and primary concessions when it can afford them, up to a limit based on what it can see;
  - attacks a neutral or lightly held harbor when it has enough groups, fuel and capital to hold it, in rounds 2–4;
  - builds a second task group to make that possible;
  - sells surplus grain and other spare goods instead of hoarding them;
  - prices trades nearer the market price.
- **What's reported:** 200 computer-only games with Steady and Competitive players. The figures are win share by nation,
  attacks per game, concessions contested and how often a player gets stuck. The point is to show that Competitive
  players actually use the army and harbors. These games say nothing about whether the game is fun.
- **Information boundary:** both levels still read only their own seat's view, and the existing test (changing a
  rival's hidden state must not change a computer's decision) covers both.

### Step 3. Board design in Figma

The design is made in a Figma file in your team, and you review it there before any code is written.

1. **Foundations:**
   - nation colours, the sea and land palette, type, and resource symbols (grain, iron, fuel, capital);
   - harbor states: neutral, damaged, occupied, restored.

   The style follows the vision's "retro-1995 charm, stylized miniature world": flat, warm, board-game pieces. No 3D
   and no photorealism.
2. **Pieces (components):**
   - **nation territory:** name, what it produces, factories, task groups at home, and, on your own territory only, your
     stock and shortages;
   - **harbor medallion:** control, condition, current rights by tier with the rounds left, and stationed groups;
   - **task group token**;
   - **shipment route:** goods on the move this round, drawn from the public trade record;
   - **round and phase track**, with the Ready button;
   - **action card:** opens when you click a harbor or a nation, and shows the cost, what happens and when it takes
     effect.
3. **Board layouts:** the four nations around the strait and the two harbors in it, laid out for a laptop screen and for
   a phone.
4. **Review:** I'll send you the Figma link with screenshots. You comment in Figma or tell me what to change. Once you
   approve it, step 4 starts.

### Step 4. Build the board from the design

- The board becomes the main screen:
  - **Click a harbor** to request rights, bid, or plan an attack or restoration there.
  - **Click a nation** to propose a trade with it, already set up with what it produces and what you need.
  - **Your territory** shows your shortages and what this round will earn.
- Each action card shows the cost, what happens, and when it takes effect, all from the rules engine. For example: "Secured
  access at Maravia: 3 capital now, active in rounds 4 and 5, counts in full".
- The tabs stay for the details (trade list, orders, news), so nothing that works today is lost.
- Pieces are built as code components that match the Figma pieces one to one, and are linked back to Figma (Code
  Connect), so later design changes are easy to carry over.
- **Tests:** the board shows only public facts plus your own seat (the same privacy check as today), at laptop and phone
  widths.

### Step 5. Hints from the game state

Every hint is a fixed rule that reads your own state and public facts. Each one names its source, so it can be checked:

| Directive example | What the hint says | Source |
|---|---|---|
| A factory without fuel | "Your factory can't run: it needs 1 fuel." | Your stock |
| Who has fuel | "Azhar produces fuel (2 wells)." and, after trades, "Azhar sold 2 fuel to Iron last round." | Starting table; settled trades (public news) |
| Market cost against factory income | "Buying both inputs costs 6; a factory run earns 5. Only one missing input is worth buying." | Rules numbers |
| When something takes effect | "Builds ordered now are active next round." / "This right is active in rounds 4–5." | Rules |
| An attack you can't afford | "This attack needs 2 fuel; you have 1." | Your stock; rules |

- **No strategy advice** that the state doesn't support. A hint never states a rival's stockpile.
- **Ready for your intelligence idea:** each hint is tagged with where its information came from ("your nation", "public
  record", "rules"), so an "intelligence" source can be added later without rebuilding the hints.

### Step 6. Check every nation, then hand over

- **Automated:** for each of the four nations and both computer levels, a full solo game through the real server, with:
  - one trade, one build and one harbor right;
  - at least one attack, where the nation can make one;
  - the final screen;
  - New game.
- **Browser:**
  - one full game, played by me, as the nation most likely to feel stuck;
  - the start, a trade and the end for each of the other three nations;
  - a laptop and a phone width;
  - no console errors.
- **Hand-over:** a short "how to play solo" note, plus the acceptance list below with each item checked.

## 4. Acceptance (from the directive, §9)

- [ ] Start a local game with one command
- [ ] Choose any of the four nations
- [ ] Play against three computer players (Steady or Competitive)
- [ ] Trade with them; see why a trade was declined
- [ ] Make economic and military decisions, with costs and consequences shown before you commit
- [ ] Complete all five rounds
- [ ] Review the final outcome and the game's story
- [ ] Start another game without any setup
- [ ] All four nations verified, automatically and in the browser
- [ ] Group (multiplayer) games still work, and all existing tests and replays still pass

My testing doesn't replace your playtest. The milestone is done when you've played it.

## 5. Development mode: groundwork only (Milestone 3)

These are notes on how the current design supports each feature. **Nothing here is built in this milestone.**

| Need | How the current design supports it |
|---|---|
| Checkpoints | Every game is a command log, and the room saves after every action. A checkpoint is "the log up to command N", plus the room's seed |
| Rewind | Replay the first N commands. Replays are exact and tested to the same fingerprint |
| Branch a timeline | Copy the log up to N into a new save and keep playing. Both games stay replayable |
| Seeds and computer decisions | Computer players are deterministic from their seed, and their commands are in the log like anyone's |
| Compare outcomes | Replay both branches and compare their scores and stories |
| Rule experiments | Rulesets are versioned. A branch could run under a new ruleset version, approved first |

**Proposed next small deliverable after acceptance:** "Rewind to the start of any round" in solo games. Because a game
is a replayable log, this needs only a menu and a "replay up to here" step. It changes no rules.

## 6. Recorded for later, not built now

- **Intelligence** (your idea): newspapers, embassies and agents in a rival's country could give better, and sometimes
  wrong, information about its stock and plans. "The game never lies about its rules; people inside the game can lie
  about the world." This needs design: what an embassy costs, what it reveals, and how reliable that is.
- Counter-offers and haggling by computer players.
- The rest of the Creative Vision Bible: currencies, technology, population, environment, World Congress, the World
  Analyst, a living world.

## 7. Questions for Manus (none blocks starting)

1. **Competitive level:** is "bids up to what it can afford, attacks when likely to win in rounds 2–4" the right
   strength? Or should there be one moderate level?
2. **Counter-offers:** are they needed for trading to feel alive in solo play, or are reasons for declines enough for
   now?
3. **Intelligence:** should it be designed before the World Analyst milestone, since both concern what a player is
   allowed to know?

## 8. Risks

- **The Figma-to-code loop takes the longest.** Mitigation: you can play from step 1 on today's board while the new one
  is designed.
- **Competitive players might be too strong or too weak.** Mitigation: it's a separate setting, its effect is measured,
  and Steady stays available.
- **Phone layout:** a board-first screen is harder on a small screen. The design covers both sizes from the start.
