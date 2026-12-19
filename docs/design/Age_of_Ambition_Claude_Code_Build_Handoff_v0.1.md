# AGE OF AMBITION — Meridian Strait
## Build handoff for design reviewer and Claude Code
**December 19, 2026 | Draft implementation plan for review**

### 1. Our division of work

- Justin is product owner and playtest decision-maker.
- The external design collaborator (other chat) should review the proposed implementation, identify rule ambiguities that block engineering, and suggest concrete changes with acceptance criteria. Do not re-open frozen design or add features.
- This chat maintains the creative vision and rules baseline, evaluates feedback and builds the next milestone brief.
- Claude Code is the implementation partner in Justin's local development environment. It should create the repository and working code, tests and UI; it should not become a competing source of game rules.
- Humans decide balance after playtesting; Claude Code may propose fixes, but must not silently alter numerical values.

**Inputs:** 
1. Age_of_Ambition_Design_Handover_v0.2.md — vision baseline only.
2. Age_of_Ambition_Meridian_Strait_Playable_Foundation_v0.1.md — authoritative frozen test rules.
3. This document — proposed technical plan, pending reviewer agreement.

No code repository exists or has been verified in this conversation. Do not assume a repo name or overwrite an existing project. Start by checking the chosen workspace, then creating/initializing an original standalone project with Justin's approval if needed.

### 2. What we are actually building

A modest browser-based digital version of the existing four-player, five-round tabletop scenario, not the entire Age of Ambition game. It should feel like a shared playable board rather than a generic admin spreadsheet, but elaborate 3D graphics, tactical battles, long campaigns, hosted production, payments, accounts, AI-controlled full nations and political simulation are out of scope.

First test: four human players; each has a private view on their own device connected to a local host; neutral harbor states use deterministic rule-driven behavior. One facilitator controls phase transitions and sees enough detail to resolve test issues. An AI player can be considered after validating human play, not before.

**Suggested minimal technical choice (not locked):** TypeScript for a shared domain model and deterministic rules engine; a simple browser UI (e.g., React); a local Node server as authoritative game state, with a lightweight real-time transport or polling. Use ordinary well-supported tooling; no cloud service or production authentication is necessary for a first local test. If Claude Code recommends a materially simpler architecture, explain the tradeoff first. Do not copy any proprietary game's visual design or assets.

### 3. Proposed repository structure

```
age-of-ambition/
  docs/
    creative-vision-v0.2.md
    meridian-strait-rules-v0.1.md
    implementation-plan.md
    decision-log.md
  src/
    engine/          # Pure game rules, independent of UI/network
    server/          # Authoritative room state, validation, phase control
    client/          # Shared board + private player views
    scenario/        # Nation starts, costs, scoring, harbor tiers
  tests/
    engine/
    integration/
  README.md
```

This is a suggested layout, not a requirement to use a particular framework or package version. Claude should inspect its actual environment and write install/run commands using tools that exist. Keep scenario values in a versioned config; tests should verify those exact values against the rulebook.

### 4. Milestone 0 — rule ingestion and engineer review (first Claude Code session)

1. Read the frozen rules in full. Copy them into docs without altering their wording, alongside the vision document.
2. Produce a compact implementation matrix mapping every rule to:
   - data fields,
   - phase/action,
   - validation,
   - state transitions,
   - an acceptance test.
3. Identify ambiguities only when they materially change game outcomes; explicitly list any provisional defaults that are not in the rulebook.
4. Propose technical stack, local run method, project layout, and sequence of small commits.
5. Stop for approval on unresolved rule interpretation or large architecture choices. No UI or feature expansion yet.

Specific reviewer decisions needed before engine implementation:
- Do trade reservations include all outbound goods/capital plus shipping fees, and do they prevent their reuse before close? Proposed yes, with mutual cancellation only.
- Can a player count an incoming shipment toward another outgoing trade in the same diplomacy phase? Frozen draft says no.
- Are neutral concession payments reserved and settled at phase close before operations, with new rights effective next round if not interrupted? Frozen draft says yes.
- Multiple attackers use highest total, then highest single contribution, defender holds on remaining tie. With identical units and no coalitions, equal totals necessarily tie on contribution; defender holds. Check that precedence is coded explicitly.
- How is occupation upkeep eligibility reconciled with shipping bonuses granted at round opening but paid after trade? Recommend reserve expected costs, and if unpaid, preserve already-settled shipments, withdraw the right's future benefit and score zero for that harbor; don't retroactively undo a completed trade. This edge case requires a clear written test.
- Scoring uses only final two rounds for utilization, net income and harbor rights, with final reserves/readiness. Confirm how fractional averaging and half-point ties display.
- Do we need a special restriction on direct domestic asset expansion per resource deposit beyond eligibility? Frozen draft no. Do not add one until playtesting demonstrates a problem.

### 5. Milestone 1 — deterministic engine and headless replay

Write tests before or alongside engine features. Use integer quantities for resources/capital, immutable or clearly controlled state mutations and a deterministic event journal. Random tie rules, if applicable, take a seed or an injected random source. Replaying the same valid command sequence must produce the same state and scores.

Minimal domain objects:
- Game: scenario version, round 1–5, phase, players, harbors, current reservations, pending investments/orders, event log, results.
- Nation: unique ID, inventory (grain/iron/fuel/capital), assets, shipping used/available, task groups and locations/readiness, active/pending rights, round accounting and private national objective.
- Harbor: controller, neutral or occupied, condition (functional/disrupted), garrison, occupation payment, active rights, exclusive concession, expiry and pending rights.
- Command: actor, action, target, quantities, expected phase and ID; validate authority and reservations before mutation.
- Event: descriptive record with public facts, private information where appropriate, and exact changes; use event records for the brief digest and debug replay.

Core phase transitions: raw production → diplomacy/reservation → settlement & concession bids/payments → domestic operation/upkeep → military fuel & investment reservations → resolution → round score inputs → next round or final score.

**Acceptance gates (minimum tests):**
1. Setup exactly matches the four nation tables and neutral strength 1; first-round raw supply of grain 8, iron 6, fuel 4.
2. Inventory/capital never become negative and the same outbound resource/capital/capacity cannot be double committed.
3. Completed trade transfers goods, cash and carrier fee once; expired or jointly canceled reservations release all quantities; no unilateral cancellation or interdiction.
4. Factory only operates after acquiring required iron/fuel; inputs are deducted once; surplus grain conversion is only for full pairs after feeding population.
5. Shipping capacity is deducted from exactly one carrier per shipment, increases with upgrades and active concession tiers, and resets each round.
6. Assets bought in round N activate in N+1, cannot produce or score before activation, and pay the stated costs.
7. Home groups cost 1; foreign stationed groups cost 2; active groups spend 1 fuel per operation; unpaid groups cannot attack or control a harbor.
8. Harbor bids, renewals, exclusive slot, payments, refunds, expiry and active effects all match the rulebook. Lowest tier does not stack with a higher right at the same harbor.
9. Multiple attackers follow the exact tie rule; losing side loses one group, others follow the specified outcome; prevent one group attacking two harbors.
10. Occupation, restoration, interrupted contracts, and recurring costs alter only the correct future/current benefits; no retroactive cancellation of completed trade.
11. Scoring computes 50/40/10 exactly, caps appropriately, handles partial utilization without double counting, excludes new nonoperational assets/units, and matches the rulebook worked example (65.5 points).
12. First-round worked example yields 17 capital, G0/I2/F0 before investment, then 12 capital with the pending factory. If the fixture cannot pass, reconcile arithmetic against the rules before altering values.
13. End-of-round 5 finalizes exactly once, no sixth round, tie-breaking consistent.
14. Replay a scripted five-round non-war fixture and an occupation fixture from start to finish; assert stable outcomes and no missing phase transitions.

**Gate:** no multiplayer UI until these tests pass and a synthetic five-round engine run succeeds. A synthetic run is an engineering test, not evidence of gameplay balance.

### 6. Milestone 2 — facilitator-first playable room

Implement the simplest browser prototype with a server-authoritative room. Host creates room; four players join by code or selected seat, receive private state; server validates all actions. For first local play, a facilitator can advance phase, pause timer, and inspect ledger. Use server-managed clock with clear deadline and fallback. Data exposed to clients must not include private orders, score or national objectives of other players before reveal.

Essential screens:
- Join / nation selection.
- Shared schematic board (four nations, two harbors, ownership/access/condition and a simple shipment visualization).
- Private nation panel (inventory, capacities, assets, expected income, upkeep, available actions and next-round consequences).
- Trade offer / accept / mutual cancellation interface; third-party carrier agreement.
- Harbor access/bid screen with exact prices / terms / expected benefits.
- Private domestic, investment and military orders with live cost/availability checks and projected occupation costs.
- Round digest and event log. Brief national news only.
- Endgame score breakdown; no exact opponent score during play, only scheduled broad standing signals.
- Facilitator controls plus state-save/replay export for debugging.

Use restrained retro-modern colors, tactile nation pieces, readable harbor icons and strong typography in first pass. No elaborate 3D world yet; this UI is a test instrument, not final AAA art direction.

Connection handling: a refresh should reattach to the same seat and recover state (local session token is sufficient for this test); prevent duplicate seat control. No production cloud setup. No fully autonomous replacement players; the facilitator can pause for disconnects or apply defined timeout defaults. Keep original rules preserved.

**Gate:** four independent browser tabs/devices can complete a full local campaign without console errors, negative inventories, crossed private data, duplicate commands or bad phase transitions. Test conflicting actions and disconnect/rejoin. Verify the UI against engine/replay logs.

### 7. Milestone 3 — real human playtest

Run 4 humans, ideally Justin and 3 friends, plus facilitator; 45–60 minute target, five rounds. If the first engineering build has unavoidable manual steps, the facilitator can help as long as mechanics remain unchanged. Keep a manual/tabletop backup so the actual social play is not blocked by technical problems.

Capture:
- Round times, trade proposals/acceptances, cargo fees, resource prices, goods shortages, operating income, idle factories, military groups/operations, harbor bids and concessions, final scores.
- Which actions were rejected and why; how many host interventions or unclear instructions occurred.
- Trailing player actions and engagement, qualitative rematch intent and stories people remember.

Record the game version and any rulings. No balancing changes mid-match. Analyze first; then revise one or a few meaningful parameters at a time. Avoid quietly changing the test into a different game.

### 8. What not to build yet

Do not add the full 1900–1970 tech tree, procedural world, general/minister character system, complex diplomacy AI, tactical vehicle combat, full country invasion, economics beyond the four resources, deep/shallow water simulation, civilian political model, full propaganda subsystem, matchmaking, hosted backend, payments, or art production pipeline.

Those are in the Creative Vision Bible and have not been abandoned. They earn inclusion after the foundation proves fun.

### 9. Suggested initial prompt for Claude Code (after reviewer sign-off)

> You are implementing an original multiplayer board-strategy prototype called Age of Ambition: Meridian Strait. Read the attached creative-vision v0.2, frozen Playable Foundation v0.1, and this build handoff. The rules document is the authoritative scenario; do not rebalance, expand scope, invent features or change rules silently.
>
> First inspect the chosen project workspace, verify whether a repo and relevant toolchain exist, and produce a milestone 0 implementation plan. Define the exact domain model, phase transitions, command validation, test matrix, proposed stack, local development commands, and any blocking rule ambiguities. Present this for approval before implementing.
>
> The first coded deliverable is a deterministic headless game engine with tests and replay, not the user interface. After approval and passing the engine gates, build the smallest facilitator-hosted local browser room with four private player seats, shared board, trading, orders, harbor concessions, and score computation. Use only the scenario's four resources and two neutral harbors, and stop before adding any new game mechanic or production deployment.
>
> Work in small verifiable milestones. Keep rules/config versioned and produce a concise acceptance report after each milestone including tests run, commands, screenshots when UI exists, limitations, and what Justin needs to review. Ask before interpreting ambiguous rules that change outcomes. Do not substitute automated simulations for human playtesting.

### 10. Response requested from the other design chat

Return an implementation review, not another conceptual redesign:
1. Accept or challenge the milestone order and local-hosted architecture.
2. Identify the smallest remaining rule ambiguities that prevent deterministic implementation and propose precise defaults.
3. Check the engine test matrix against the frozen rules. Find accounting errors, timing conflicts or hidden information leaks.
4. Name any overengineering, propose cuts and establish one measurable first-build acceptance gate.
5. Return the agreed Claude Code initial prompt, with necessary corrections only.

Do not reopen 50/40/10 scoring or hypothetical balancing until the group has played. Keep the vision document intact and version any actual rules correction.
