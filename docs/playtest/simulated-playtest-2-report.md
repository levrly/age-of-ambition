# Simulated playtest 2: report for the design chat

**Date:** December 20, 2026 · **Ruleset:** Meridian Strait v0.2 (`meridian-strait/0.2`) · **Sessions:** 2 games, 4 players each, 5 rounds

> **Read this first: this was a simulation, not a human playtest.** Justin has no group to play with yet, so eight AI players
> (Claude Sonnet) played two full games. Treat what follows as a rehearsal that finds likely problems, not as evidence of how
> people feel. Human sessions are still needed; the facilitator script is unchanged and ready.

## 1. How it was run

- **A real room, not the campaign bots.** Each game ran in an ordinary v0.2 room on this Mac. All four seats were claimed, so
  no computer players took part. Every action went through the same engine and validation as the browser, and is in the
  replayable command log.
- **The same information as a player's screen.** Each AI player controlled one nation through a text version of its seat
  screen (`scripts/sim/seat.ts`), built from the projection the browser gets. It never saw rivals' goods, orders, bids,
  objectives or scores. It was told not to open project files, and had no other access to the game.
- **The same rules page.** Each player read the in-game "How to play" page, copied as text.
- **Table talk.** Players talked through a shared chat: to everyone, or as whispers to one player.
- **Think-aloud notes.** Players left notes during play, tagged CONFUSED, BORED, FUN or WISH.
- **The facilitator's debrief.** After the game each player answered the eight questions from the facilitator script:
  questions 1–6 before the scores were revealed, 7–8 after seeing the end screen ("How it played out").
- **Player types.** Each player was given a type to play: first-timer, competitive strategist, social dealmaker or careful
  optimizer. The two games swapped the types around, so Continental (the nation the automated games flagged as most likely
  to feel stuck) had the first-timer in game A and the strategist in game B.

| Nation | Game A | Game B |
|---|---|---|
| Iron Republic | Competitive strategist | First-timer |
| Meridian Commonwealth | Social dealmaker | Careful optimizer |
| Continental Union | First-timer | Competitive strategist |
| Azhar Federation | Careful optimizer | Social dealmaker |

Full records: [game A transcript](sim/session-A-transcript.md), [game B transcript](sim/session-B-transcript.md). Each
transcript has every refused action, all table talk, every note and every debrief, round by round. The command logs
([A](sim/session-A-log.json), [B](sim/session-B-log.json)) replay to the exact final state.

## 2. Results

| Nation | Game A | Game B |
|---|---|---|
| Iron Republic | **83, 1st** (economy 43, harbors 30, army 10) | 65, 3rd (50, 10, 5) |
| Continental Union | 66, 2nd (46, 15, 5) | **80, 1st= (50, 25, 5)** |
| Azhar Federation | 63, 3rd (38, 15, 10) | **80, 1st= (50, 25, 5)** |
| Meridian Commonwealth | 28, 4th (18, 5, 5) | 34, 4th (19, 10, 5) |

| | Game A | Game B |
|---|---:|---:|
| Trades settled | 12 | 18 |
| Capital spent on the outside market (rounds 1–5) | 6, 0, 15, 12, 0 | 5, 0, 3, 6, 6 |
| Harbor concessions won (winning bid) | 4 (3, 6, 9, 8) | 4 (3, 3, 6, 7) |
| Attacks | 0 | 0 |
| Commands refused by the engine | 16 | 3 |

Every player said they would play again.

## 3. What the simulation suggests

Where a count is given, it is how many of the eight players raised the point unprompted, in notes or debrief.

### 3.1 Harbors decided both games (8 of 8 players)

- **Harbors made the difference.** In game A the winner led on harbors (30 against 15). In game B three nations reached the
  economy cap of 50, so harbors alone separated the top two from Iron.
- **Concessions were cheap and blind.**
  - In game B, round 1, Meridian took both Preferential concessions at the minimum bid of 3, unopposed. That gave it 30
    of its 62 National Power after round 2.
  - From round 3 on, players bid 6 to 9.
  - A careful optimizer said they valued harbors at zero until round 3, because the rules page gives "up to 40 points" but
    not what each tier scores.
- **Two ties, decided by an invisible rule.** Harbor bids tied twice (game A: Maravia Primary 8–8; game B: Estoria Primary
  7–7). The foundation rule decided both (the earlier locked bid wins), but no player knew the rule. Every player who lost
  a bid said it was blind; one called it "a coin flip". After the reveal, three said they had lost by only 1 or 2 and
  would have bid differently had they known.
- **Cheap access looked huge late.** Secured access (3 capital) bought in round 4 starts in round 5, so the screen shows
  10 points per harbor after round 5, but the final average of rounds 4 and 5 counts it as 5. Two players called late
  harbor buys "the best return on capital in the game" and said they found them too late.
- **A misread worth noting.** Game A's Iron player believed rivals' cheap access at Estoria had cut its own harbor points.
  The replay shows otherwise: its Maravia concession had simply expired. When rights expire was not visible enough.

### 3.2 The score was hard to read (7 of 8)

- **Every player's on-screen National Power after round 5 was higher than their final score.** The gaps:

  | Player | On screen after round 5 | Final |
  |---|---:|---:|
  | Game A, Azhar | 86 | 63 |
  | Game B, Continental and Azhar | 85 | 80 |
  | Game B, Iron | 75 | 65 |

- **The cause.** The final score averages rounds 4 and 5, while the screen applies the formula to the latest round only.
  The rules page does say "applied to the last round", but nobody connected that to the gap. All four who noticed it
  called it confusing; one called it "a bait and switch".
- **Caps nobody knew about.** Players also hit caps they hadn't been told about:
  - **Reserves:** two players held 32 and 45 capital, and reserves still scored 10.
  - **Income points:** 20 at most.
  - **Economy:** 50 at most.

  Several said they hoarded capital that earned nothing.
- **Unexplained drops.** Meridian in game B dropped from 63 to 24 in one round and could not tell why. Buying factory
  inputs lowers net income, which lowers the income points.

### 3.3 Trading with other players beat the outside market, but lost proposals and refusals hurt

- **Everyone preferred trading with other players to the outside market.** Iron and fuel changed hands at 2 to 4 capital a
  unit; the market pays 1/3. The market was mainly used to fill gaps after a deal fell through.
- **Pending proposals expired silently.** Four players lost a proposal they had made or been sent: it was still waiting
  for an answer when everyone had pressed Ready, so the Negotiate phase ended and it expired. Nothing warned them. Across
  both games the log shows 12 refusals for "trade not open" and 5 for "wrong phase": answers to proposals that had already
  gone or a phase that had already ended.
- **Accepting a deal you can't carry out.** Game A's first-timer had two acceptances refused in one round: once for
  shipping, once because the iron was already promised elsewhere. They asked for "free after promises" goods and free
  shipping to be shown next to each offer.
- **Shipping was the hidden constraint.** One 3-unit trade fills Iron's, Continental's or Azhar's whole capacity. Players
  only noticed after the trade locked.
- **Trading wasn't always profitable.** The careful optimizer in game B said that at going prices a factory run made 0 to 1
  capital, so for Meridian trading barely beat the market.

### 3.4 Meridian came last in both games

- **Meridian came last in both games (28 and 34), with two very different players.** The social dealmaker and the careful
  optimizer both described the same squeeze:
  - It needs both iron and fuel every round.
  - Sellers charged close to the market price.
  - A factory run then barely pays.
  - Its early harbor lead vanished when its concessions expired.
- **Continental, the nation expected to feel stuck, did fine.** It came 2nd with the first-timer and tied 1st with the
  strategist: a factory in round 1 or 2, then iron and grain exports.
- This reverses what the automated campaigns suggested about Continental. It is a reason to look at Meridian's start
  (see question 3 below).

### 3.5 Nobody used the army

- **No attacks in either game.** Taking a neutral harbor needs 2 groups, a group costs 5 capital and 2 iron, and both
  cost upkeep and fuel.
- **The strategist's view.** Game B's strategist said: "nobody used army or threatened anyone; the army looked pointless …
  a competitive player has no lever."
- **Army points were automatic.** The army score was mostly the 5 points for the starting group, which one first-timer
  found odd ("5 of my points just for one group??").

### 3.6 Pacing

- **Negotiate felt "about right"** to most players. Two found it long when only one or two trades were happening.
- **Orders felt quick,** thanks to the preview. Two found it a little long for the few decisions.
- **Results was waiting (5 of 8).** It felt like dead time, especially waiting on the last player to press Ready.
- **Round 5 felt flat.** Builds and new harbor rights bought then do nothing, and players only realised that late.
- **Few notes said BORED.** Only 3 of 116 notes were tagged BORED. FUN notes were mostly about deals at good prices,
  winning a concession, and the first jump in National Power.

### 3.7 Smaller points

- The rules page says people "pay 1 capital for each grain". The screen shows feeding people as +1 income. One player
  read these as contradictory.
- The secret objectives felt like flavour: they score nothing and give no progress during play. Three players completed
  theirs by round 2.
- The "you can afford to build" hint ignores that builds need the iron the factories already use.
- Wished for:
  - a score preview in Orders, including builds;
  - each score part's maximum shown in the breakdown;
  - a "cash after trades and bids" line;
  - a standing offer to everyone;
  - a fair-price hint.
- All eight said the end screen ("How it played out") matched their memory of the game "mostly". What they missed:
  - lost bids' margins and ties;
  - why their score fell when harbor rights expired;
  - the gap between the on-screen and final score;
  - the economy cap;
  - Meridian being squeezed by its suppliers' prices.

## 4. Questions for the design chat

Nothing here has been changed in the rules. These are the decisions that would change outcomes:

1. **Harbor weight.** Harbors decided both games. (Correction, December 20: an earlier version said a minimum-bid round-1 concession
   was worth about half of a leader's National Power. In fact a cheap round-1 concession (minimum bid 3) gave Meridian about half of its interim score after round 2, but those rights expired before the scored rounds 4 and 5, and Meridian finished last.) Is the harbors' weight intended, or should concession scores, minimum bids or the 40-point cap change?
2. **Bid information.** Should players see anything about bids: rivals' bids during Negotiate, the winning margin after
   Results, or the tie rule (earlier locked bid wins)? Showing the tie rule and the result after the fact changes no
   outcome. Showing bids during Negotiate would.
3. **Meridian.** It came last in both games with different players. Should it get the alternative start offered in the
   v0.2 delta: 1 extra iron and 1 extra fuel at the start, so it can run both factories in round 1 without buying?
   Or should the factory return change for everyone?
4. **Army.** No attacks in two games. Is a peaceful table fine for this scenario, or should attacking be cheaper or more
   rewarding (for example 1 group to take a neutral harbor, or a lower group cost)?
5. **Caps and the last round.** Economy (50), reserves (10) and income (20) all hit their caps, so late capital and builds
   are wasted. Should round 5 have something worth spending on?

## 5. Screen fixes built after this report (no rule changes)

Justin approved these on December 20, 2026. None changes a rule number.

1. **The exact final score.**
   - After round 5, "Your position" shows your exact final National Power: rounds 4 and 5 averaged, as the reveal
     counts it.
   - Earlier rounds are labelled "if the game were scored on round N alone", with a line explaining the averaging.
   - A test checks that the number shown equals the revealed score for every nation, in 12 bot campaigns and both
     simulated games.
2. **The rules page lists every score part's maximum** and how it is earned. It also gives the harbor tier scores
   (5/10/15/20) and the score for holding a captured harbor.
3. **Ready asks first if proposals are still open.** It says how many trades are waiting for you and how many of yours
   are waiting on others, then offers "Ready anyway" or "Keep negotiating".
4. **Every offer waiting for your answer shows what you can still spare:** free goods and free shipping. It also says
   when you don't hold enough of a good, or when that good is already promised in another trade.
5. **The tie rule is stated** on the rules page and the harbor screen, with "bids stay secret until the phase ends".
6. **Harbor notes for the last rounds.**
   - In round 4, the harbor screen says rights bought now count half.
   - In round 5, it says they score nothing.

**Correction:** some findings came partly from my text view, not the game.
- The browser already showed each score part's maximum ("Your position"), the tier scores and the tie rule (harbor tab).
  My text view for the AI players left them out, so the findings in 3.1 and 3.2 about missing tier points, caps and
  the tie rule partly reflect my setup.
- The rules page itself did lack them, and the gap between the on-screen and final score was real.
- The text view now matches the screen, including the new final-score line and Ready warning, so future simulations
  won't repeat this.

## 6. Limits of this simulation

- **AI players are not people.** They read every word, never got tired, and played politely. No one bluffed or broke a
  deal, and their arithmetic was better than most first-timers'. Real people will probably make more mistakes, and argue
  more.
- **A text screen, not the real one.** The players used a text version of the seat screen, not the browser. This can't
  test layout, phones, or whether people find buttons. It does test what information is there and how clear it is.
- **No real time pressure.** The AI players took about 25 minutes a game. Their thinking time doesn't match a person's,
  so the clock rarely mattered.
- **Two problems were mine, not the game's.** I fixed both after the run:
  - The text copy of the rules had one garbled table row: Meridian's starting line.
  - The seat tool quietly dropped the second item when a player wrote a two-item offer with a space instead of a comma.
    This affected one Meridian offer in game A.
- **Two games is a small sample.** Patterns that show up in both games (harbor dominance, Meridian last, no attacks,
  confusing score) are the ones worth acting on.

**How to repeat it:** `npx tsx scripts/sim/host.ts --session C --port 5192` opens a room. Seat four AI players with the brief
in `scripts/sim/README.md`. Then run `npx tsx scripts/sim/report.ts C` to produce the transcript.
