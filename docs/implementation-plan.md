# Meridian Strait — Milestone 0 implementation plan
**Approved by Justin on December 19, 2026. The rulings are recorded in `docs/decision-log.md`.**

Sources, in authority order (copied verbatim into `docs/design/`):
1. `Age_of_Ambition_Meridian_Strait_Playable_Foundation_v0.1.md`: the frozen rules (cited below as **F§n**)
2. `Meridian_Strait_Implementation_Defaults_v0.1.md`: the accepted defaults (cited as **D1–D9**)
3. `Age_of_Ambition_Claude_Code_Build_Handoff_v0.1.md`: the engineering plan (cited as **H**, gates **G1–G14**)
4. `Age_of_Ambition_Design_Handover_v0.2.md`: vision only. Nothing in this plan is implemented from it.

This plan adds no mechanics and changes no numbers. Every place where I had to choose an interpretation that can change an outcome is listed in §7 for approval.

---

## 1. Workspace inspection

| Item | Finding |
|---|---|
| Project folder | `/Users/justinberry/Age of Ambition Game`: empty apart from `.claude/` and the extracted `docs/design/` |
| Git | **Not a repository.** I'm asking approval to run `git init` here (H§1 requires your approval). |
| Node / npm | Node v26.14.0, npm 11.21.3 available |
| TypeScript | Not installed globally. It will be a project devDependency. |
| pnpm / yarn / bun | Not installed; not needed |

## 2. Proposed stack and run commands

- **Language:** TypeScript (strict), one npm package. A monorepo can come later if Milestone 2 needs it.
- **Engine:** pure TypeScript with **zero runtime dependencies**. It doesn't read the clock, use randomness or do I/O. No rule in F or D calls for randomness: every tie is settled by a fixed rule or by lock order.
- **Tests:** Vitest. **Scripts:** `tsx`. DevDependencies only: `typescript`, `vitest`, `tsx`, `@types/node`.
- **Scenario config:** `src/scenario/meridian-strait.v0_1.ts` holds a frozen, typed object with `version: "meridian-strait/0.1+defaults/0.1"`. A test checks every value against the rulebook tables. The engine reads numbers only from this object.
- **Milestone 2 (not now):** a local Node `http` server holds the room state; the client is Vite + React; clients poll for updates. Nothing in Milestone 1 depends on these choices.

```
npm install
npm test                      # all engine tests
npm run typecheck             # tsc --noEmit
npm run replay -- fixtures/economic-5r.json      # prints the event digest, final scores and state hash
npm run replay -- fixtures/occupation-5r.json
```

Layout (follows H§3):
```
docs/            design/ (verbatim sources), implementation-plan.md, decision-log.md, acceptance/
src/scenario/    meridian-strait.v0_1.ts
src/engine/      types.ts, commands.ts, validate.ts, phases/{briefing,diplomacy,domestic,orders,resolution}.ts,
                 scoring.ts, invariants.ts, journal.ts, replay.ts, hash.ts
tests/engine/    one file per gate group + fixtures/
fixtures/        scripted command logs (JSON) for the replays
scripts/         replay.ts
```

## 3. Domain model

All quantities are integers. State only changes inside `apply()`, which works on a structured clone and returns a new `Game`; it never mutates its input. The engine never stores "reserved" totals. It derives them every time from the open trades, the standing harbor requests and the pending orders, so a stored counter can never drift out of step.

```ts
type NationId = 'IRON' | 'MERIDIAN' | 'CONTINENTAL' | 'AZHAR';
type HarborId = 'MARAVIA' | 'ESTORIA';
type Phase = 'BRIEFING' | 'DIPLOMACY' | 'DOMESTIC' | 'ORDERS' | 'RESOLUTION' | 'FINAL';
type Stock = { capital: number; grain: number; iron: number; fuel: number };
type AssetKind = 'farm' | 'mine' | 'well' | 'factory' | 'merchant' | 'group';
type Tier = 'ORDINARY' | 'SECURED' | 'PREFERENTIAL' | 'PRIMARY';

interface Game {
  scenarioVersion: string;
  round: 1 | 2 | 3 | 4 | 5;
  phase: Phase;
  nextSeq: number;                          // monotonic; sets lock order and event order
  seenCommandIds: string[];                 // repeated command ids are rejected
  nations: Record<NationId, Nation>;
  harbors: Record<HarborId, Harbor>;
  trades: Trade[];                          // current diplomacy phase only (D9)
  harborRequests: HarborRequest[];          // current round only
  domesticOrders: Partial<Record<NationId, DomesticOrders>>;
  militaryOrders: Partial<Record<NationId, MilitaryOrders>>;
  investmentOrders: Partial<Record<NationId, InvestmentOrders>>;
  rounds: RoundRecord[];                    // per-round ledger and score inputs for each nation
  events: GameEvent[];                      // the journal
  result?: FinalResult;                     // set exactly once, after round 5
}

interface Nation {
  id: NationId;
  inventory: Stock;                         // never negative (checked after every mutation)
  assets: { farm: number; mine: number; well: number; factory: number; merchant: number }; // active only
  pendingAssets: { kind: AssetKind; orderedRound: number; activatesRound: number }[];
  groups: TaskGroup[];
  shipping: { capacity: number; used: number };   // recalculated each briefing (D9)
  canBuild: { mine: boolean; well: boolean };     // F§2 eligibility
  objective: string;                              // private, unscored
  ledger: RoundLedger;                            // accumulators for the current round
}

interface TaskGroup {
  id: string;
  location: 'HOME' | HarborId;
  status: 'ACTIVE' | 'INACTIVE';            // ACTIVE = upkeep paid this round
  upkeepPaidRound?: number;
}

interface Harbor {
  id: HarborId;
  control: { kind: 'NEUTRAL' } | { kind: 'OCCUPIED'; by: NationId; capturedRound: number };
  condition: 'FUNCTIONAL' | 'DISRUPTED';
  neutralDefense: 1;                          // applies whenever the harbor is neutral (F§8)
  occupationPaidRound?: number;               // occupation upkeep paid this round
  restoration?: { orderedRound: number };     // 2 capital + 1 iron already paid
  rights: HarborRight[];
}

interface HarborRight {
  id: string; holder: NationId; tier: Tier;
  startRound: number; endRound: number;      // inclusive; may run past round 5 and is then cut off
  pricePaid: number;
  status: 'SCHEDULED' | 'ACTIVE' | 'EXPIRED' | 'CANCELED_BY_OCCUPATION' | 'REFUNDED';
}

interface Trade {
  id: string; round: number; proposer: NationId;
  parties: [NationId, NationId];
  outbound: Record<NationId, Stock>;          // what each party sends (capital and/or goods)
  carrier: NationId;                          // one capacity provider for every unit (§7 B14)
  fee: number; feePayer?: NationId;           // carrier fee, paid by one of the two parties
  approvals: NationId[];                      // both parties, plus the carrier if it's a third party
  cancelVotes: NationId[];
  status: 'PROPOSED' | 'LOCKED' | 'SETTLED' | 'CANCELED' | 'WITHDRAWN' | 'DECLINED' | 'EXPIRED';
  lockedSeq?: number;
}

interface HarborRequest {
  id: string; nation: NationId; harbor: HarborId; tier: Tier;
  amount: number;                             // fixed price for access tiers; the bid for exclusive tiers
  lockedSeq: number;
  outcome?: 'WON' | 'GRANTED' | 'LOST' | 'REJECTED';
}

interface DomesticOrders { factoriesToRun: number; grainPairsToSell: number }
interface MilitaryOrders { assignments: Record<string /*groupId*/, 'HOLD' | 'WITHDRAW' | { attack: HarborId }> }
interface InvestmentOrders {
  builds: { kind: AssetKind; count: number }[];
  restorations: HarborId[];
}

interface RoundLedger {                       // what the score sheet in F§10 records
  start: Stock; production: { grain: number; iron: number; fuel: number };
  tradeNetCapital: number;                    // signed: receipts minus payments, fees included
  exports: { grain: number; iron: number; fuel: number };
  imports: { grain: number; iron: number; fuel: number };
  domesticUse: { grain: number; iron: number; fuel: number };
  grainConsumed: number; foodRevenue: number; factoriesRun: number; factoryRevenue: number;
  grainSoldPairs: number; grainSaleRevenue: number; harborCommercialIncome: number;
  upkeepPaid: number; occupationPaid: number;
  excluded: { investments: number; concessionPayments: number; restoration: number; refunds: number };
}
```

**Command envelope**
```ts
interface Command {
  id: string;                                // unique; a repeated id is rejected
  actor: NationId | 'FACILITATOR';
  expectedRound: number; expectedPhase: Phase;
  type: CommandType; payload: unknown;
}
```
Types: `PROPOSE_TRADE`, `ACCEPT_TRADE`, `DECLINE_TRADE`, `WITHDRAW_TRADE_PROPOSAL`, `VOTE_CANCEL_TRADE`, `SUBMIT_HARBOR_REQUEST`, `WITHDRAW_HARBOR_REQUEST`, `SUBMIT_DOMESTIC_ORDERS`, `SUBMIT_MILITARY_ORDERS`, `SUBMIT_INVESTMENT_ORDERS`, `ADVANCE_PHASE` (facilitator only).

**Event**
```ts
interface GameEvent {
  seq: number; round: number; phase: Phase;
  type: string;                               // e.g. TRADE_LOCKED, TRADE_SETTLED, BID_WON, UPKEEP_UNPAID, HARBOR_CAPTURED
  visibility: { scope: 'PUBLIC' } | { scope: 'PRIVATE'; to: NationId[] } | { scope: 'FACILITATOR' };
  deltas: { nation: NationId; stock: Partial<Stock> }[];   // exact changes to inventory
  data: Record<string, unknown>;
  headline?: string;                          // feeds the 3–4 headline round digest
}
```

**Engine API:** `createGame(scenario)`, `apply(game, cmd) → { ok: true, game, events } | { ok: false, code, message }`, `replay(scenario, cmds) → { game, stateHash }`, `finalScores(game)`. `projectFor(game, viewer)` comes in Milestone 2.

## 4. Phase transition sequence

The facilitator moves the game on with `ADVANCE_PHASE`. Each advance runs one close step all at once, writes its events, and then the invariant check runs.

| # | Phase opens → closes | What happens when the phase closes (or opens) |
|---|---|---|
| 1 | **BRIEFING** (runs on entry; nothing to submit) | (a) Pending assets and groups ordered in round N−1 become active. (b) Harbor rights: SCHEDULED rights whose start round is now become ACTIVE if the harbor is neutral and functional; otherwise they're refunded (D3, §7 B10). Rights past their end round become EXPIRED. (c) Capacity = base + 2×merchant + the nation's best tier at each functional harbor + its occupation bonus; used capacity is reset to 0 (D9). (d) Raw output: farms 2G, mines 2I, wells 2F. Production is recorded in the ledger. |
| 2 | **DIPLOMACY** → close | 1) Every LOCKED trade settles at once: goods, capital and fee are transferred and the carrier's capacity is consumed. 2) Unlocked proposals expire. 3) Harbor requests are decided: access requests are granted as SCHEDULED; each exclusive slot goes to the highest bid (§7 B1), the winner's capital is deducted and the losing reservations are released. The rule is "trade delivery precedes concession payments" (F§4.2). |
| 3 | **DOMESTIC** → close | Grain is eaten automatically: min(2, grain), +1 capital each (§7 B5). Factories run as ordered (1I+1F → 5 capital each). Ordered whole pairs of grain are sold (2G → 1 capital). Commercial income is paid for active, functional exclusive rights and restored occupations. **Then** costs, in this order: group upkeep at home 1, abroad 2 (D8); occupation upkeep 2 per harbor (§7 B6). Unpaid groups become INACTIVE and go home. An unpaid occupation makes the harbor nonfunctional this round, and it is marked to revert to neutral at resolution (D5). |
| 4 | **ORDERS** → close | Military orders are checked first (fuel: 1 per attacking group), then investment orders (capital and iron) against what is left after that (F§4.4). Costs are deducted at close (F§6: costs are paid when the order is placed; until close they are only reserved). A missing submission uses the default in §7 B12. |
| 5 | **RESOLUTION** → close | 1) Withdrawals and departures: groups ordered home or out of a harbor leave it (§7 B7). 2) For each harbor, Maravia then Estoria (each group has one target, so the order can't change the outcome): pick the main challenger (D4), then resolve the contest against the current defender (§7 B8). 3) On a capture: every right at that harbor is canceled with no refund; SCHEDULED rights there are refunded; any restoration is canceled; the harbor becomes DISRUPTED. 4) Restoration succeeds if uncontested and fully maintained (§7 B9). 5) Reversions: harbors with no active occupying group, or with occupation unpaid, return to neutral. 6) A disrupted neutral harbor that had a whole uncontested round recovers. 7) Pending builds are queued to activate next round. 8) The round record is written: utilization, net income and harbor points (§5). 9) The digest is written. Then go to the next round's BRIEFING, or to **FINAL** after round 5. |
| — | **FINAL** | `finalScores` runs exactly once. Every command is rejected after this (G13). |

## 5. Scoring

These are pure functions over the round records. Exact rational values are kept; the display rounds to one decimal (D6).

- **Utilization (per round, max 20):** 4 × factories run + Σ over resources of 2 × min(production of that resource, domestic use + exports + grain sold externally) (§7 B4); capped at 20.
- **Net operating income (per round):** food revenue + factory revenue + harbor commercial income + net trade capital (fees included) + grain sale revenue − upkeep paid − occupation paid. **Excluded:** investments, concession payments, restoration, refunds. Points = min(20, max(0, 2 × average of rounds 4 and 5)).
- **Reserves:** min(10, floor(capital at end of game ÷ 2)).
- **Harbor (each harbor, max 20):** average over rounds 4 and 5 of the nation's highest functional active tier score (5/10/15/20), or of its occupation score (15 disrupted and maintained, 20 restored). The score is 0 for a round in which an occupation suspended the right, or in which the occupation was unpaid (§7 B11).
- **Military:** 5 × groups that paid upkeep in round 5 and survived resolution; capped at 10.
- **Ranking:** total, then economic, then strategic, then shared win.

Worked check, F§9: utilization 14 + income 6 → 12 + reserves 14 → 7, giving economic 33; Maravia (15+20)/2 = 17.5 and Estoria 5, giving strategic 22.5; military 10. **Total 65.5.** ✔
Worked check, F§11: 10 + 3 − 1 − 1 = 11 capital, G2/I3/F1; +2 food, +5 factory, −1 upkeep = **17, G0/I2/F0**; net operating income +7 (2 + 5 + 1 − 1); factory order −5 capital, −2 iron = **12, G0/I0/F0**. ✔ Fixture: Meridian buys 2 iron for 3 capital and carries it; Continental sells 1 grain for 1 capital; Meridian carries the grain for a fee of 1 paid by Iron. Meridian uses 3 capacity in total.

## 6. Command validation rules

**Every command:** the command id hasn't been used before; the game isn't FINAL; `expectedRound` and `expectedPhase` match the current state; a nation can act only for itself and `FACILITATOR` can only advance phases; every quantity is a non-negative integer; harbor and nation ids exist. A rejected command changes nothing. It is logged as a facilitator-only rejection event (for H§7's "rejected actions and why").

*available(n)* = inventory − outbound and fees of n's LOCKED trades − n's standing harbor-request amounts − n's pending order costs. Incoming goods are **never** included (D2).

| Command | Rules |
|---|---|
| `PROPOSE_TRADE` | DIPLOMACY only. The two parties are different nations. At least one side sends something. The carrier is a party or a third nation. Fee ≥ 0, and the payer is one of the parties if fee > 0. Nothing is reserved yet. |
| `ACCEPT_TRADE` | The actor is a party, or the third-party carrier, who hasn't approved yet and the trade is still PROPOSED. **When the last approval arrives:** it is checked atomically that each party's available stock covers its outbound plus any fee it pays, and that the carrier's capacity − used − reserved ≥ the physical units in both directions (F§5). If that passes, the trade becomes LOCKED with a `lockedSeq`. If it fails, the command is rejected and the trade stays PROPOSED. |
| `DECLINE_TRADE` / `WITHDRAW_TRADE_PROPOSAL` | Only while PROPOSED. Withdrawing is only for the proposer. |
| `VOTE_CANCEL_TRADE` | Only while LOCKED. The trade is canceled and reservations released when **every** approver (parties, plus a third-party carrier) has voted. There is no unilateral cancellation (D1). |
| `SUBMIT_HARBOR_REQUEST` | DIPLOMACY only; the harbor is neutral. One standing request per nation per harbor (F§7). Access tiers: amount = 1 (ordinary) or 3 (secured). Exclusive tiers: amount ≥ 3 (preferential) or ≥ 6 (primary), and the slot is empty or expiring this round. No lower or equal tier while a right that still covers next round is in force (§7 B3). Amount ≤ available capital. |
| `WITHDRAW_HARBOR_REQUEST` | Own request, before close (§7 B15). |
| `SUBMIT_DOMESTIC_ORDERS` | DOMESTIC only. factoriesToRun ≤ active factories, iron and fuel. grainPairsToSell ≤ floor((grain − amount eaten) ÷ 2). Can be replaced before close. |
| `SUBMIT_MILITARY_ORDERS` | ORDERS only. Each assigned group is the actor's and ACTIVE; one assignment per group (G9). An attack targets a neutral harbor or one occupied by a rival (not the actor's own harbor). Fuel needed = number of attacking groups ≤ available fuel. Withdrawing costs no fuel. |
| `SUBMIT_INVESTMENT_ORDERS` | ORDERS only. Mines only for nations that can build them; wells only for Azhar. Restoration only at a harbor the actor occupies, in a round after the capture round, and only if it isn't functional or already restored. Σ capital and Σ iron ≤ what is available after the fuel reserved for military orders. |
| `ADVANCE_PHASE` | Facilitator only. Runs the close step in §4. |

**After every applied command or close step:** `assertInvariants`. All inventories ≥ 0. For every nation, the reserved amount ≤ inventory. Capacity used + reserved ≤ capacity. No group appears in two assignments. At most one exclusive right is ACTIVE per harbor per round. The round is ≤ 5. In a test build, a broken invariant throws an error.

## 7. Rule ambiguities: proposed defaults for approval

**Blocking: these change engine outcomes.** Each will get its own test and a decision-log entry once you approve it.

| # | Ambiguity | Proposed default | Alternative |
|---|---|---|---|
| B1 | How exclusive bids rank across tiers (F§7) | Bids rank by amount only, with ties going to the earlier lock; the winner gets the tier it declared (a preferential bid of 7 beats a primary bid of 6). | A primary bid of 6 or more always outranks a preferential bid |
| B2 | Length of a renewed term (F§7) | A renewal buys a new standard term of its tier (1 round ordinary, 2 rounds otherwise), starting next round. Renewing the exclusive slot is an ordinary bid, with no priority for the incumbent. | A renewal adds only one round |
| B3 | "Do not buy a lower tier while a higher tier remains in force" | A **higher** tier may be bought over a lower one (only the highest counts). A request for a lower or **equal** tier is rejected if an existing right of that nation at that harbor still covers next round. Renewing a right that expires this round is allowed. | Reject any purchase that overlaps an existing right |
| B4 | Which uses count as "used domestically" for utilization (F§9) | Grain eaten, factory iron and fuel, construction and restoration iron, and fuel for military operations all count, plus exports in settled trades and external grain sales. Imports are **not** subtracted. Credit is capped by that round's own production of the resource, which is what prevents double credit. | Subtract imports from use |
| B5 | Is eating grain optional? | Automatic and mandatory: min(2, grain on hand) after trades settle. | The player chooses how much to eat (0–2) |
| B6 | Upkeep when capital falls short (F§8 says "cannot be paid") | All phase-3 income comes first, then costs. Payment is mandatory whenever it's affordable; there is no voluntary non-payment. If capital is short, costs are paid in this order: groups at harbors (Maravia, then Estoria), then occupation fees (Maravia, then Estoria), then home groups, until the money runs out. A player may change this priority in their domestic orders. | A fixed order with no player override |
| B7 | Group movement in resolution | Withdrawals and departures happen **before** contests; a group that leaves a harbor doesn't defend it. A group stationed at one harbor may attack the other. A nation can't reinforce a harbor it occupies: F§8 allows operations only against neutral or rival-held harbors, so holding is the default. | Allow reinforcement; or groups that leave still defend |
| B8 | Attack on a harbor whose occupier has no active group (after unpaid upkeep or a withdrawal) | The attackers face the actual defence: **0**. Reverting to neutral (which would bring back a defence of 1) only happens if no attack succeeds. If only the occupation fee is unpaid, the paid groups still defend. | Revert first, so the attackers face neutral defence 1 |
| B9 | What "contested" means for restoration and recovery (F§8) | Any attack order against that harbor in that resolution, **whatever the result**. | Only an attack that succeeds |
| B10 | A right whose start round finds the harbor neutral but still disrupted (recovery failed) | Refunded in full and never activated, like a deal canceled before it takes effect (F§7). | It activates but gives zero benefit |
| B11 | Occupier score and income in edge rounds | The occupier scores 15 or 20 for a round if it paid the occupation fee and at least one stationed group's upkeep, and wasn't displaced in that round's resolution; a voluntary withdrawal at that resolution keeps the round's score. A concession holder keeps phase-3 commercial income even if an occupation that round sets its score to 0 (no retroactive reversal, D5). | Withdrawing gives 0 for that round; income is clawed back |
| B12 | Missed submission defaults (F§4.4 covers phase 4 only) | Phase 3: run as many factories as inputs allow, sell no grain. Phase 4: every group holds, nothing is built. Diplomacy: nothing. | Phase 3: run no factories |
| B13 | Round-5 builds and round-5 harbor requests | Allowed, paid, no effect and no refund (F§6 says a last-round build has no usable effect). The UI will warn. Terms ordered in round 4 are cut off after round 5 at full price. | Reject them in round 5 |
| B14 | Trade structure | One carrier covers every unit in both directions of a trade (a player who wants different carriers splits the trade). A third-party carrier must approve before the trade locks, and must vote for any cancellation. Trades of capital only are allowed and use no capacity. Proposals reserve nothing; the reservation happens when the last approval arrives. | One carrier per direction; reservation when proposed |
| B15 | Withdrawing a harbor request | A nation may withdraw or replace its own standing request before the phase closes. A replacement gets a new lock time, which matters for tie-breaks. | A request is final once submitted |

**Not blocking: these are only needed for Milestone 2.**
- N1 *Broad standings at the end of rounds 2 and 3:* the provisional score uses the same formula on the latest round's values, current reserves and current groups. Top = High, bottom = Low, the rest = Middle, and tied nations share a label.
- N2 *Public vs private:* public = harbor control, condition, rights and expiry, group counts by location, the digest, settled trades. Private = inventory, capital, pending proposals (visible only to their parties), orders, objectives, scores. I'll confirm this before the projection test.
- N3 *Objectives:* stored and shown privately. Evaluated for the debrief only, never scored.

## 8. Test matrix

| Gate | Tests (tests/engine/…) |
|---|---|
| **G1** Setup | All four nations' capital, assets, capacity and starting G1/I1/F1; one group at home each; mine/well eligibility; both harbors neutral, functional, defence 1, no rights; round-1 raw output totals exactly G8/I6/F4; config values equal the rulebook tables. |
| **G2** Nonnegativity / no double commitment | Locking a second trade that needs the same iron is rejected; a bid that needs capital already locked in a trade is rejected; military fuel plus construction can't exceed fuel and iron; carrier capacity can't be over-reserved; one group can't have two assignments; a property test runs random valid and invalid command streams and runs `assertInvariants` after each. |
| **G3** Trade lifecycle | Settlement moves goods, capital and fee exactly once (the F§5 Azhar/Iron/Meridian example: Azhar +4, Meridian +1, Iron −5 and +2 fuel, Meridian −2 capacity); unlocked proposals expire; mutual cancellation releases everything; a unilateral cancel vote changes nothing; there is no interdiction command; incoming goods can't be pledged in the same phase (D2). |
| **G4** Domestic ops | A factory can't run without both inputs, and its inputs are deducted once; grain eaten = min(2, grain); selling grain needs whole pairs after eating; an odd grain is left over. |
| **G5** Shipping | Capacity comes only from the named carrier; merchant expansion +2 on activation; harbor tiers raise capacity (best tier per harbor; harbors stack); occupation bonuses; reset each round; reservations are dropped after the phase. |
| **G6** Assets | Bought in round N, active in N+1; no output or score in N; exact costs for all six kinds; eligibility; round-5 builds are paid and have no effect. |
| **G7** Upkeep | Home 1, foreign 2; 1 fuel per attacking group; an unpaid group is INACTIVE, goes home, can't attack or hold, and is reactivated by paying next round; shortfall order (B6). |
| **G8** Harbor rights | Prices, terms, tier minimums; the exclusive slot only when empty or expiring; ties go to the earlier lock; losers pay nothing; one request per harbor; lower tiers don't stack (B3); expiry; commercial income only from active functional exclusive rights; ranking (B1); renewal (B2). |
| **G9** Contests | One attacker vs neutral (tie → defender holds, attacker loses a group); two attack groups beat neutral; multiple attackers (highest total, then the D4 tie rule: defender holds, no losses, fuel spent); groups not chosen as challenger return without losses; the loser loses exactly one group; one group can't attack both harbors. |
| **G10** Occupation / restoration | Capture cancels rights without refund and refunds scheduled rights; the harbor is disrupted, gives 15 and +2 capacity from next round if maintained; restoration to 20, +4, +2 capital; a contested restoration fails without refund (B9); unpaid occupation is nonfunctional and reverts (D5); trades already settled are kept; disrupted-neutral recovery (B10). |
| **G11** Scoring | 50/40/10 caps; partial utilization credit; no credit for imports; new assets and groups excluded; the **65.5** fixture as a pure scoring call. |
| **G12** Worked example | Iron Republic: 17 capital G0/I2/F0, net income +7, then 12 capital G0/I0/F0 after the factory order. Run through real commands, not arithmetic only. |
| **G13** Finalization | Scoring after round 5 happens once; `ADVANCE_PHASE` from FINAL is rejected; there is no round 6; ties go economic → strategic → shared. |
| **G14** Replays | `economic-5r.json` (no war) and `occupation-5r.json` (capture → restoration → recapture or reversion) run start to finish twice with the same final state hash and scores; every phase of every round appears in the journal in order. |
| **S1** (D, worked example) | The G12 fixture reconciles with no unexplained differences. |
| **S2** Timing guard | Factory inputs and military fuel can't use goods from trades that are still only locked (submitting in DOMESTIC/ORDERS only sees settled inventory; a direct check that the D2 derived-available value excludes incoming goods). |
| **S3** Occupation refund edge | The primary holder's renewal is scheduled for next round, and a rival captures in that resolution. The renewal is refunded and never activates; the current interrupted term isn't refunded; settled trades are kept; the holder's harbor score is 0 for that round. |
| **S4** Invariants | `assertInvariants` runs after every mutation in every test, through a test-harness wrapper. |
| **S5** Client projection | Deferred to Milestone 2: the payload-level privacy test. |
| **A-B1…B15** | One focused test for each approved default in §7. |

## 9. Commit sequence (Milestone 1, after approval)

1. `chore: scaffold` (package.json, tsconfig, vitest, README, docs, decision log with your §7 rulings)
2. `scenario: v0.1 config + G1 tests`
3. `engine: types, command envelope, journal, invariants, state hash`
4. `engine: briefing (activation, capacity, production)`: G5 part, G6 part
5. `engine: diplomacy trades + reservations`: G2, G3, S2
6. `engine: harbor requests + adjudication`: G8
7. `engine: domestic ops + upkeep`: G4, G7, G12/S1
8. `engine: military + investment orders`: G6, G7
9. `engine: resolution (contests, occupation, restoration, refunds)`: G9, G10, S3
10. `engine: scoring + finalization`: G11, G13
11. `replay CLI + two five-round fixtures`: G14
12. `docs: Milestone 1 acceptance report` (tests run, commands, deviations, items for human review)

The UI doesn't start until all of this passes (D, engineering cuts).

## 10. What I need from you

1. Approval to `git init` in `/Users/justinberry/Age of Ambition Game`.
2. Rulings on B1–B15: accept the proposed default or choose the alternative.
3. Approval of the stack (TypeScript, Vitest, tsx; zero-dependency engine).
