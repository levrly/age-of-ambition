# Milestone 1 acceptance report: deterministic headless engine
**December 19, 2026 | Scenario `meridian-strait/0.1+defaults/0.1` | Local repository only (no remote, nothing deployed)**

## Result

**The engine gate passes.**
- All 14 Build Handoff gates pass, as do the supplemental engine tests S1–S4.
- Every approved ruling (B1–B15) has a focused test.
- Two scripted five-round campaigns replay to identical SHA-256 fingerprints.

No genuine rule contradiction came up during implementation. One engineering choice (I1) can affect outcomes when a nation is short of capital. It is recorded in the decision log for your review (see "Needs human review").

No UI or server has been built. The client privacy test (S5) belongs to Milestone 2, as planned.

## Commands run

| Command | Result |
|---|---|
| `npm run typecheck` | Passes (TypeScript 7.1.2, strict) |
| `npm test` | **13 files, 85 tests, all passed** (Vitest 5.1.2, about 3 s) |
| `npm run replay -- fixtures/economic-5r.json` | 104 commands (103 applied, 1 expected rejection). Deterministic: YES |
| `npm run replay -- fixtures/occupation-5r.json` | 79 commands (78 applied, 1 expected rejection). Deterministic: YES |

## Gate-by-gate

| Gate | Tests | Status |
|---|---|---|
| G1 Setup and round-1 supply G8/I6/F4 | `scenario.test.ts` (every rulebook value pinned; four nations; harbors neutral, defence 1) | ✅ |
| G2 No negative stock, no double commitment | `trades.test.ts` (same iron twice, capital locked then bid, capacity over-reserved), `invariants.test.ts` (40 seeded random campaigns, more than 500 accepted and more than 100 rejected commands, invariants checked after each) | ✅ |
| G3 Trade settlement, expiry, mutual cancellation | `trades.test.ts` (the F§5 Azhar/Iron/Meridian example exactly; barter counts both directions; the carrier has to agree to cancel; no unilateral cancel) | ✅ |
| G4 Factories, grain, surplus pairs | `domestic.test.ts` | ✅ |
| G5 Shipping capacity | `trades.test.ts`, `assets.test.ts`, `harbor-rights.test.ts` (one carrier only, merchant +2, tiers and harbors stack, reset each round) | ✅ |
| G6 Asset activation and costs | `assets.test.ts` (all six costs; activation in N+1; eligibility; round-5 builds) | ✅ |
| G7 Upkeep and fuel | `upkeep.test.ts` (home 1, abroad 2, occupation 2; unpaid groups go inactive and home; reactivation; 1 fuel per attacking group) | ✅ |
| G8 Harbor rights | `harbor-rights.test.ts` (prices, terms, minimums, the exclusive slot, ties, losers pay nothing, no stacking, commerce) | ✅ |
| G9 Contests | `contests.test.ts` (neutral tie, two-group capture, multiple attackers, D4 tie, defender losses, one order per group) | ✅ |
| G10 Occupation and restoration | `occupation.test.ts` (15 → 20 points, restoration, contested restoration, recapture, D5 unpaid occupation keeps settled trades, cancellations) | ✅ |
| G11 Scoring, including the **65.5** example | `scoring.test.ts` (65.5 exactly: 33 + 22.5 + 10; caps; floor; partial utilization; tiebreaks) | ✅ |
| G12 / S1 Worked example | `worked-example.test.ts` (real commands: **17 capital, G0/I2/F0, net +7 → 12 capital, G0/I0/F0**) | ✅ |
| G13 Finalization exactly once | `finalization.test.ts` (25 phases, then FINAL; no round 6; every later command rejected) | ✅ |
| G14 Five-round replays | `replay.test.ts` (both fixtures: identical fingerprints, golden values pinned, every phase in order, contiguous journal) | ✅ |
| S2 Timing guard | `trades.test.ts` (incoming goods can't be pledged; factory and military orders can't be submitted during DIPLOMACY) | ✅ |
| S3 Occupation refund edge | `occupation.test.ts` (renewal refunded and never activated; the interrupted term isn't refunded; commerce and trades from that round are kept; harbor score 0) | ✅ |
| S4 Invariants after every mutation | `assertInvariants` inside `apply` and in the test harness; property test | ✅ |
| S5 Client projection privacy | Milestone 2 | ⏳ deferred, as planned |

Rulings with a focused test each: B1–B15 (`harbor-rights`, `contests`, `occupation`, `upkeep`, `domestic`, `scoring`, `assets`, `trades`), N1 (`scoring.test.ts`: standings only after rounds 2 and 3, labels only), N2/N3 and clarification 3 (`finalization.test.ts`: objectives absent from public events until the final reveal), I1 (`occupation.test.ts`).

## Replay fingerprints

| Fixture | SHA-256 of the final state (including the journal) |
|---|---|
| `economic-5r` | `5eb00d02ce1ed4669df03b650193f7f70ba829f6088e6b9c3f59e10f6ce50f9d` |
| `occupation-5r` | `59e18218fb6a24c53dc1f4eedb52e9100199c48e5fbc009914f416288506102e` |

Each fixture is replayed twice per run and checked against these pinned values. The committed JSON is also checked against a fresh build from the scripts.

### Economic campaign (no war)
Final scores: **Continental 65**, Iron 64, Meridian 61, Azhar 55.
- Iron's round 1 is the worked example.
- Meridian renews its primary concession at Maravia (7) and outbids Azhar's preferential bid (5); Azhar pays nothing.
- Iron holds preferential at Estoria and Continental holds secured access there.
- There are no military operations.

### Occupation campaign
Final scores: **Continental 41**, Azhar 29, Meridian 26.5, Iron 4.
1. **Round 2:** Iron takes Maravia, which cancels Meridian's active primary concession with no refund.
2. **Round 3:** Iron scores 15 for the disrupted harbor and restores it.
3. **Round 4:** Meridian (3 groups) retakes Maravia from Iron (2 groups). Iron loses a group and scores 0 for Maravia that round under B11, even though the harbor was restored.
4. **Round 5:** Meridian keeps 15 points even though it withdraws, and Maravia reverts to neutral and disrupted. Iron's single group is repelled by neutral Estoria and lost.

These are engineering fixtures. They are not evidence of balance and don't replace human play.

## Deviations and fixes during the build

- **Order reservations:** paid orders were briefly still counted as reserved after the ORDERS phase closed. The invariant check caught this on its first run. Pending orders now reserve stock only while ORDERS is open.
- **Order invariant:** the check that every order names an existing group now applies only during ORDERS. A group lost in combat stays named in that round's executed orders.
- **Event order:** the capture event is now journaled before the rights cancellations it causes. Outcomes are unchanged; the fingerprints were re-pinned.
- **Fixture scripts:** I adjusted a few scripted commands where the engine rejected them correctly (for example, Meridian couldn't afford to arm three groups until it bartered grain for iron). No rules were changed.
- **Plan vs build:** BRIEFING and RESOLUTION run on entry, not "on close" as the plan table said (decision log I2). The rule order is unchanged.

## Human review

**2026-12-19:** Justin accepted I1 and I4 as written.

1. **I1 (could affect outcomes):** commerce from a restored occupied harbor (+2) is credited only after that harbor's occupation fee is paid, so it can't help pay the fee. Accept, or credit it with the other phase-3 income?
2. **I4:** under B6, payments stop at the first item that can't be paid, even when a cheaper home-group payment would still fit. This matches the decision log wording; confirm it's what you intend.
3. **Fixture observation, not a balance claim:** in the occupation script the two military nations finished last, and Meridian was nearly unable to pay for its attack. It's worth watching in the human playtest; nothing has been changed.

## Not in this milestone

There is no UI, server, persistence, timers or AI. The privacy projection (`projectFor`) and test S5 come with the Milestone 2 local room. Nothing has been pushed to a remote repository or deployed.
