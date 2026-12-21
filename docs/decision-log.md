# Meridian Strait — decision log

Every ruling that the engine relies on beyond the literal text of the frozen
Playable Foundation v0.1 (F) and the accepted Implementation Defaults v0.1 (D1–D9).
Numbers are never changed here; these entries only fix interpretation.

| Field | Meaning |
|---|---|
| Status | **Accepted**: approved by Justin (product owner). **Temporary**: accepted for the prototype only. |
| Source | Where the question came from |
| Test | The engine test that pins the ruling (the file in `tests/engine/`) |

## Approval record

- **2026-12-19:** Justin accepted Milestone 1. He ruled that I1 is permanent for this prototype and that I4's strict sequential stop stays, and he authorized Milestone 2 (the local browser room). Numbers stay frozen until a human playtest.
- **2026-12-19:** Justin approved the Milestone 0 plan (`docs/implementation-plan.md`). He adopted the accepted technical review (Implementation Defaults v0.1) and all proposed defaults B1–B15 and N1–N3, with three clarifications (recorded under B7, B8 and N2). He authorized `git init` and Milestone 1.

## Blocking rulings (change engine outcomes)

### B1: How exclusive bids rank across tiers
- **Status:** Accepted. **Source:** F§7.
- **Ruling:** Exclusive bids (preferential, minimum 3; primary, minimum 6) rank by amount only. If amounts tie, the bid locked earlier wins. The winner gets the tier it declared, so a preferential bid of 7 beats a primary bid of 6.
- **Rejected alternative:** a primary bid of 6 or more always outranks a preferential bid.
- **Test:** `harbor-rights.test.ts`

### B2: Length of a renewed term
- **Status:** Accepted. **Source:** F§7.
- **Ruling:** A renewal buys a new standard term of its tier, starting next round: 1 round for ordinary access, 2 rounds for secured, preferential and primary. Renewing the exclusive slot is an ordinary bid; the incumbent has no priority.
- **Test:** `harbor-rights.test.ts`

### B3: Buying a tier while another right is in force
- **Status:** Accepted. **Source:** F§7, "Do not buy a lower tier while a higher tier remains in force."
- **Ruling:** A higher tier may be bought over a lower one; only the highest active tier counts. A request for a lower or equal tier is rejected if the nation already has a right at that harbor that still covers next round. Renewing a right that expires this round is allowed.
- **Test:** `harbor-rights.test.ts`

### B4: What counts as "used domestically" for utilization
- **Status:** Accepted. **Source:** F§9.
- **Ruling:** For each resource and round, utilized units = min(that round's own production, domestic use + exports in settled trades + grain sold externally). Domestic use = grain eaten, factory iron and fuel, iron for construction and restoration, and fuel for military operations. Imports are not subtracted. The cap at own production is what prevents double credit.
- **Rejected alternative:** subtract imports from use.
- **Test:** `scoring.test.ts`

### B5: Eating grain
- **Status:** Accepted. **Source:** F§3.
- **Ruling:** Automatic and mandatory: each round, after trades settle, the nation eats min(2, grain on hand). Each grain eaten gives +1 capital.
- **Test:** `domestic.test.ts`

### B6: Upkeep when capital falls short
- **Status:** Accepted. **Source:** F§8.
- **Ruling:** All phase-3 income comes first (food, factories, grain sales, harbor commercial income), then costs. Payment is mandatory whenever it is affordable. If capital is short, the default order is: groups at harbors (Maravia, then Estoria), then occupation fees (Maravia, then Estoria), then home groups. Payments stop at the first item that can't be paid. A player may change this order in their domestic orders. Each unpaid group becomes inactive and goes home. An unpaid occupation makes the harbor nonfunctional that round, and the harbor reverts to neutral at resolution.
- **Test:** `upkeep.test.ts`

### B7: Group movement in resolution
- **Status:** Accepted. The reinforcement ban is **Temporary** (clarification 1).
- **Source:** F§8.
- **Ruling:** Withdrawals and departures happen before contests, and a group that leaves a harbor doesn't defend it. A group stationed at one harbor may attack the other. A nation may not send more groups to a harbor it already occupies. Groups at a harbor hold by default.
- **Clarification 1 (Justin):** The reinforcement ban is a temporary prototype limitation, not a permanent design decision.
- **Test:** `contests.test.ts`

### B8: Attack on an occupied harbor with no active defender
- **Status:** Accepted, as clarified (clarification 2). **Source:** F§8.
- **Ruling:** The attackers face the actual defence, which is 0. If an attacker captures the harbor, control passes to that attacker. If no attacker succeeds (for example, tied attackers under D4), the harbor returns to neutral. If only the occupation fee is unpaid, the occupier's paid groups still defend.
- **Clarification 2 (Justin):** "If an attacker successfully captures an undefended occupied harbor, control transfers to the attacker. If no attacker succeeds, the harbor returns to neutral status."
- **Test:** `contests.test.ts`

### B9: What "contested" means
- **Status:** Accepted. **Source:** F§8 (restoration and recovery).
- **Ruling:** A harbor is contested in a round if any attack order targets it in that round's resolution, whatever the result. When a harbor is contested, a restoration ordered that round fails without refund, and a disrupted neutral harbor doesn't recover that round.
- **Test:** `occupation.test.ts`

### B10: A scheduled right at a harbor that is still disrupted
- **Status:** Accepted. **Source:** F§7, F§8.
- **Ruling:** A scheduled right becomes active at the start of its first round only if the harbor is neutral **and** functional. Otherwise it is refunded in full and never activates.
- **Test:** `occupation.test.ts`

### B11: Occupier score and concession income in edge rounds
- **Status:** Accepted. **Source:** F§8, F§9, D5.
- **Ruling:** The occupier scores 15 (disrupted) or 20 (restored) for a round if it held the harbor at the start of the round, paid the occupation fee and at least one stationed group's upkeep, and wasn't displaced by a successful attack in that round's resolution. Withdrawing voluntarily at that resolution keeps the round's score. The capture round itself scores nothing. A concession holder keeps phase-3 commercial income even if an occupation later that round sets its harbor score to 0; nothing is reversed retroactively.
- **Test:** `scoring.test.ts`, `occupation.test.ts`

### B12: Missed submissions
- **Status:** Accepted. **Source:** F§4.4 (phase 4 only).
- **Ruling:**
  - **Phase 3:** run as many factories as inputs allow, sell no grain, use the default payment order.
  - **Phase 4:** every group holds, nothing is built.
  - **Diplomacy:** nothing.
- **Test:** `domestic.test.ts`, `orders.test.ts`

### B13: Round-5 builds and harbor requests
- **Status:** Accepted. **Source:** F§6.
- **Ruling:** Allowed and paid, with no effect and no refund. (The UI will warn.) Terms that run past round 5 are cut off at full price.
- **Test:** `assets.test.ts`

### B14: Trade structure
- **Status:** Accepted. **Source:** F§5, D1, D2.
- **Ruling:**
  - One carrier covers every physical unit in both directions; a player who wants different carriers splits the trade.
  - A third-party carrier must approve before the trade locks, and must vote for any cancellation.
  - Trades of capital only are allowed and use no capacity.
  - Proposals reserve nothing; everything is reserved atomically when the last approval arrives.
  - A carrier fee, if any, is paid by one named party to the carrier.
- **Test:** `trades.test.ts`

### B15: Withdrawing a harbor request
- **Status:** Accepted. **Source:** F§7.
- **Ruling:** A nation may withdraw or replace its own standing request before diplomacy closes. A replacement gets a new lock time, which matters for tie-breaks.
- **Test:** `harbor-rights.test.ts`

## Display and privacy rulings (needed for Milestone 2)

### N1: Broad standings at the end of rounds 2 and 3
- **Status:** Accepted.
- **Ruling:** A provisional National Power is calculated with the final formula applied to the latest completed round's values, current reserves and current groups. The top nation is labelled High and the bottom one Low; the others are Middle. Tied nations share a label. Exact scores are never shown before the final reveal.

### N2: Public and private information
- **Status:** Accepted, as clarified (clarification 3).
- **Public:** harbor control, condition, rights and expiry; group counts by location; the round digest; settled trades.
- **Private:** inventory and capital, pending proposals (only their parties see them), orders, national objectives, scores.
- **Clarification 3 (Justin):** Each player can see their own national objective throughout the campaign. Other players' objectives stay hidden until the final reveal.

### N3: National objectives
- **Status:** Accepted.
- **Ruling:** Objectives are stored and shown privately (see N2). They are evaluated for the debrief only and never scored.

## Implementation notes (Milestone 1)

These are engineering choices made while coding. None changes a number. Justin accepted I1 and I4 on 2026-12-19.

### I1: Commerce from a restored occupied harbor is credited after its fee is paid
- **Status:** Accepted as the permanent rule for this prototype (Justin, Milestone 1 review, 2026-12-19). Can affect outcomes when capital is short.
- **Source:** F§8, D5, B6.
- **Ruling (Justin):** "Income is credited only after the occupation fee is successfully paid." This keeps the cost of maintaining an occupation real, and stops a restored harbor from paying its own upkeep in the round it becomes fully functional.
- **Choice:** In phase 3, the +2 commercial capital from a restored harbor the nation occupies is credited only after that harbor's 2-capital occupation fee has been paid. The +2 therefore can't help pay its own fee. Commerce from neutral exclusive concessions is ordinary income and is credited before costs (B6).
- **Why:** D5 makes every benefit of an occupied harbor depend on paying for the occupation.
- **Alternative:** Credit it with the other income before costs.
- **Test:** `occupation.test.ts`

### I2: Which phases do their work on entry
- **Status:** Engineering only; no rule effect.
- **Choice:** BRIEFING, RESOLUTION and FINAL do their work when the phase opens, so the facilitator can reveal the results while the phase is open. DIPLOMACY, DOMESTIC and ORDERS do their work when they close. The order of rule steps is exactly as in plan §4.

### I3: Which group is lost in a contest
- **Status:** Engineering only; no rule effect.
- **Choice:** The group with the lowest id. Groups are identical in v0.1, so the choice can't change any outcome; it only keeps replays deterministic.

### I4: Shortfall payments stop at the first unpaid item
- **Status:** Accepted (Justin, Milestone 1 review, 2026-12-19). Detail of B6.
- **Choice:** Under B6, payments stop at the first item that can't be paid, even if a cheaper later item (a home group costing 1) could still be paid.
- **Ruling (Justin):** "Keep the strict sequential stop." The engine doesn't skip to a cheaper later item. A player who wants a different order can rearrange the payment list in their domestic orders; skipping automatically would hide the cost of foreign deployments.
- **Test:** `upkeep.test.ts` ("stopping at the first item it cannot pay", and "a player may reorder payments")

## Implementation notes (Milestone 2): room only, no rule effect

None of these changes a number or an engine outcome. They are recorded so you can review them.

### M1: The phase clock is display only
- **Source:** H§6 asks for a "server-managed clock with clear deadline"; D11 says the facilitator advances phases by hand and automated timers come later.
- **Choice:** The server keeps one countdown per phase, preset to the F§4 suggested times (Briefing 1 min, Diplomacy 3, Domestic 1, Orders 2, Resolution 3). The facilitator starts, stops, extends and resets it, and pausing play stops it. It never closes a phase. When it reaches 0:00 it says "time", and the facilitator closes the phase; anything not submitted then follows B12.

### M2: Pause is a room hold, not a game state
- **Choice:** While paused, the room refuses player actions (`ROOM_PAUSED`) before they reach the engine, so they are not in the game journal or the replay log. The facilitator can still close phases.

### M3: Seats, tokens and rejoin codes
- **Choice:** One secret token per seat, kept in the tab's session storage, so a refresh keeps the seat. A short rejoin code moves the seat to another tab or device, and the old tab loses control at once, so a seat never has two controllers. The facilitator can free a seat. The acting nation always comes from the token, never from the request body.

### M4: Retries are applied once
- **Choice:** Every action carries a request id. A retried request (a double click or a dropped connection) gets the first answer back and is never applied twice.

### M5: Objectives are kept out of the browser bundle
- **Choice:** The national objectives moved from the scenario config into `meridian-strait.v0_1.objectives.ts`, which only the server imports. The text is unchanged and pinned by a test. Before this, every player's downloaded JavaScript contained all four objectives, though no server response did.

### M6: Room refusals are normal answers
- **Choice:** Refusals such as not seated, paused, seat taken or wrong code return HTTP 200 with `ok:false` and the reason. Browsers log every 4xx response as a console error, and a pause or a seat move is normal play.

## Ruleset v0.2 (playtest 2), approved December 19, 2026

Source: the design side's approval of the prototype adjustments, with refinements (notes 1–8), pasted by Justin on December 19, 2026.
Full delta: [docs/rules/meridian-strait-v0.2-delta.md](rules/meridian-strait-v0.2-delta.md). v0.1 is unchanged and remains the engine default.

### V1: Outside market
- **Ruling (design side):** buy grain 2, iron 3, fuel 3 capital a unit; sell 2 grain or 3 iron or 3 fuel for 1 capital. Player trade must stay preferable.
- **Implementation choices for review:** market orders are part of the Orders phase (engine Domestic step); purchases arrive before food and factories, iron and fuel sales after factories; no volume cap. Purchase cost and sale revenue count in net operating income; market-sold units count as used production.

### V2: No new factories; existing factories can run
- **Ruling (design side):** keep asymmetric identities; existing factories must be able to operate initially; every nation needs a viable income strategy.
- **Implementation choice:** starting stock unchanged; the market makes every factory runnable in round 1. Alternative (Meridian +1 iron +1 fuel at start) offered, not built.

### V3: Automatic shipping
- **Ruling (design side):** sender's capacity first, then the receiver's; optional third-party shipping and negotiated carrier income kept.
- **Implementation choice:** assigned when the trade locks; the sender is the party shipping more goods units (tie: proposer).

### V4: Computer players
- **Ruling (design side):** simple computer players for empty seats, under identical economic, information and military rules.
- **Implementation choice:** bots read only their own seat projection and act through ordinary commands; tests check both.

### V5: Three player-facing phases
- **Ruling (design side):** Negotiate, Orders, Results, without rewriting the tested engine.
- **Implementation choice:** the room runs the engine's five phases underneath; army and build orders given in Orders are checked against post-income stock and carried out at close.

### V6: Own-nation information
- **Ruling (design side):** show players their own provisional National Power, projected income, shortages and opportunities; keep opponent restrictions.
- **Effect on v0.1 rules:** replaces N1 for the player's own score only, in v0.2 games.

### V7: Decision timer (supersedes D11 in v0.2 rooms)
- **Ruling (Justin, during the December 19 dry run; confirmed by the design side):** the clock starts by itself; one +30 seconds per player per phase; the phase closes early when all players are Ready; any player may close it after 0:00; the facilitator can override.
- **Implementation choice:** phase lengths are the F§4 suggestions summed (Negotiate 4 min, Orders 3, Results 3); acting again clears Ready.

### V8: No rebalancing yet
- **Ruling (design side):** military costs, combat, harbor values, construction costs and scoring weights stay as in v0.1.

## Playtest reliability fixes (December 20, 2026), no rule effect

From the outside review of commit 0ac714a. No number, rule or recorded game changed: both fixtures and both
simulated games replay to their recorded fingerprints.

- **R1, the clock:** unpausing restarts a clock that was running when the pause began, and a phase closed during a
  pause starts its clock on resume. Reset gives the current player phase's full length in v0.2 rooms (Negotiate 4
  minutes, not the engine's 3).
- **R2, Orders drafts:** the order screens stay open in the background when another tab is viewed, so a half-made plan
  survives. "Saved" shows only when the screen matches the last save. Ready and Close the phase offer to save unsaved
  changes first, or to go ahead without them.
- **R3, exact preview:** each preview is tied to the plan it was computed for, and a late answer for an older plan is
  dropped. Build budgets use only a preview of the plan on screen.
- **R4, income forecast:** in the Orders phase the rules engine computes it with the saved orders, or the defaults, so
  it matches the preview and the recorded income. Before trades settle the estimate includes agreed trade capital,
  shipping fees and a restored harbor's commerce after its fee.
- **R5, score wording:** the screens say which parts are averaged over rounds 4 and 5 (economy, income, harbors), which
  count the end state (savings, army), and when a harbor right bought now is active and how much of it scores.
- **R6, room guards:** Ready cannot start the game from the lobby. Queued army and build orders must name the current
  phase. Every command must name its round and phase, while a retried request still gets its first answer.
- **R7, HTTP:** a malformed address gets a 400 answer instead of stopping the server. An "unchanged" poll still carries
  the room metadata (clock, time-up, connection lights).
- **R8, session switch:** a tab that changes session (a seat tab opening the facilitator link) never shows the old
  session's view, even if a request answers late.
- **R9, small fixes:** a group sent home unpaid is listed once in the upkeep record. The end-of-game story no longer
  says "Peace held" after tied attacks. `--new` archives a save file with no `.json` extension instead of resuming it.

## Change control

New rulings are added here with a date and source before code depends on them. Changes to numbers in the rulebook need a new scenario version; the engine doesn't change them on its own.

## Single-player milestone (December 20, 2026): no rule effect

Decided by Justin on December 20, 2026. The design chat and the Manus brief "Get Justin playing" approved the milestone.

- **S1. Computer levels.**
  - **Steady** is the original policy, and its decisions are unchanged seed for seed (tested).
  - **Competitive** chooses differently among the same legal moves:
    - harbor rights only when they would cover a scored round;
    - concession bids when it can afford them;
    - its first factory before an army;
    - a second task group early;
    - fuel bought for an attack, and attacks on neutral or lightly held harbors in rounds 2–4;
    - spare grain offered to nations without farms.

  Both levels read only their own seat's view (tested).

  *Simulation only, 200 computer-only games under v0.2, all four seats at one level:*

  | Measure | Steady | Competitive |
  |---|---|---|
  | Attacks per game | 0.22 | 0.78 |
  | Harbor rights per game | 4.6 | 5.7 |
  | Games where a nation got stuck | 13 | 8 |
  | Iron win share | 37% | 28% |
  | Meridian win share | 4% | 6% |
  | Continental win share | 24% | 33% |
  | Azhar win share | 36% | 33% |

  This says nothing about whether the game is fun, or about balance with people playing. Meridian rarely wins at either
  level; that finding is noted, not acted on.
- **S2. Solo games have no clock.** You press Ready when you're done. Group games keep the approved timer rule V7.
- **S3. Prompts and hints** use only the player's own state, the public starting table and the rule numbers. Each one
  names its sources. Better information about rivals, from newspapers or embassies, is recorded as a future design
  idea and is not built.
- **Solo lifecycle.**
  - Start Solo archives the previous game, and Earlier games can reopen it.
  - Flag this moment saves one sentence locally, with the game position.
  - The solo controls exist only on the solo launcher (`npm run play`, this machine only), so a group room can't be
    reset through them.

## Rewind and branching in solo games (December 20, 2026): no rule effect

- **Rewind to the start of a round.** In a solo game the player can go back to the start of any round already reached
  (its Negotiate phase). The room keeps the command log up to the point where that round's Negotiate began and replays
  it. Computer players decide from the game's seed and what they can see, so they make the same opening offers again.
  A test checks that the state after rewinding has the same fingerprint as when the round first began.
- **Every rewind is a branch.** Before going back, the game as it stood is copied to the archive
  (`<time>-<code>-before-rewind.json`). It appears under Earlier games as "the timeline you left" and can be reopened
  and replayed like any saved game.
- **Group games cannot be rewound.** The control and the endpoint exist only in solo games.
- Unsaved orders on screen are named in the confirmation before going back.

## Ruleset v0.3: capital in hundreds and a standard carrier fee (December 20, 2026): rule change, approved

Justin approved both on December 20, 2026 ("Yes, both"). v0.1 and v0.2 are unchanged, and their fixtures and
fingerprints still pass. New solo games and new rooms use v0.3; saved games keep the ruleset they started with.

- **Capital ×100.** Every capital amount is multiplied by 100: starting capital (1,000; Meridian 1,400), build costs,
  factory output (500), food and grain sales, market prices (grain 200, iron and fuel 300, a lot sells for 100),
  harbor prices and minimum bids, commerce, upkeep, occupation and repairs. The capital-to-points rates are divided to
  match, so the same wealth scores the same points. Over 40 bot games (seeds 1–20, Steady and Competitive), the average
  score was 52.2 in v0.2 and 50.7 in v0.3; trade volume is similar.
- **Standard carrier fee, 25 a unit (provisional).** Every trade that ships goods pays at least 25 capital per unit of
  goods. Capital is not cargo. The carrier may ask more (a surcharge on top). The trade names which of the two sides
  pays. The rate comes from the map-first UI pack and can be changed.
- **Who receives it.** The fee goes to whoever carries the goods: a named carrier, or under automatic shipping the
  sender first and then the receiver, split by units (the sender takes any rounding remainder). A share the payer
  carries on its own ships stays with it: paying yourself moves nothing. No capital is created or destroyed.
- **Old saves.** Each game records its ruleset, and the engine runs every game under its own numbers, so a v0.2 game
  replays exactly as before.
- **Open:** splitting the fee between the two sides (one payer only for now), and whether bots should propose fewer
  trades they can't complete (their refused acceptances rose from 88 to about 200 in the same 40 games; those offers
  simply lapse).

## Ruleset v0.4: a split carrier fee (December 20, 2026)

**Decision (Justin, approved in chat):** add the map-first UI pack's third fee option. A trade's carrier fee can now be paid by one side (as in v0.3) or **split, half each**.

- Everything else is v0.3: capital in hundreds, a standard fee of 25 a unit of goods, the carrier may ask more.
- An odd fee: the proposer pays the extra 1.
- Each side's half is shared among the carriers by units carried. A half paid by the side that carries the goods stays with it, so nobody is paid for it.
- v0.3 games refuse a split (BAD_FEE_PAYER); v0.1–v0.3 replays and fingerprints are unchanged.
- New solo games and `scripts/room.ts` now default to v0.4. Computer players still pay the whole fee on their own offers; they accept a split from a player when the terms are worth it to them.

## Ruleset v0.5: raids at sea, escorts, public buildings (December 20, 2026)

**Decision (Justin, approved in chat):** shipments can be raided, captured or sunk, and escorted; rivals' new
buildings are public. Everything else is v0.4.

- **Lanes.** Maravia guards the western lane (Iron, Continental), Estoria the eastern (Meridian, Azhar). A trade
  between the two sides of the strait passes both.
- **Declaring a raid.** In Orders, a nation that holds a harbor by force, with at least one group staying there, names
  one target nation. The raid strikes the next round's deliveries and is announced to everyone when the round ends
  (RAID_DECLARED). No raids in the last round. A raid on a trade with the raider itself does not happen.
- **Escorts.** In Negotiate, any nation can send home groups as escorts for its goods exports that round. Fuel as for
  an attack (1 a group), burned when the ships sail. Escorts are private until a raid meets them.
- **Outcome**, per side's goods on the trade (strength 1 a group): raid stronger than the escort, the goods are
  **captured** and go to the raider; equal, they **sink**; weaker, the raid is **driven off** and the goods arrive.
  Capital is not cargo: the buyer's payment and the carrier fee are always paid.
- **Public buildings.** Every nation sees every nation's farms, mines, wells and factories, and new ones are announced.
  Task groups stay private until they act.
- **Simulation (bots only, not real play).** 80 bot games (seeds 1–20, Steady and Competitive, v0.4 against v0.5):
  Steady scores unchanged (47.7); Competitive 53.7 → 53.3, with 4 raids declared, 3 cargoes captured and 8 escort
  orders. Raids are rare among bots because few hold a harbor.
- v0.1–v0.4 replays and fingerprints are unchanged. New solo games and `scripts/room.ts` default to v0.5.
- **Open:** whether raids should cost upkeep or fuel, and whether a stronger escort should damage the raiders.

## Ruleset v0.6: an open market (December 20, 2026)

**Decision (Justin, approved in chat):** add an open market, so trading doesn't depend on guessing who has what.
Everything else is v0.5.

- **Posting.** During Negotiate, a nation posts an offer to everyone: goods for capital, or capital for goods (it must
  move goods). It must have what it gives when it posts, but nothing is held. At most 3 open offers at a time.
- **Taking.** The first nation to take an offer makes a trade with the poster, locked at once. The standard carrier fee
  (25 a unit) is split half each, as in v0.4. If either side can't pay or ship it, the take is refused and the offer
  stays open. A poster can withdraw an offer; offers nobody takes end with Negotiate.
- **Computer players** post their biggest spare good at a little under the outside price, and take an offer when it is
  clearly worth it to them.
- **Simulation (bots only, not real play).** 80 bot games (seeds 1–20, Steady and Competitive, v0.5 against v0.6):
  about 230 offers posted and 21–25 taken per 20 games; average score Steady 47.7 → 47.3, Competitive 53.3 → 56.0.
- Also, with no rule effect: the Trade window's **Who has what** board shows each nation's spare and missing goods
  each round, from public buildings.
- v0.1–v0.5 replays and fingerprints are unchanged. New solo games and `scripts/room.ts` default to v0.6.
