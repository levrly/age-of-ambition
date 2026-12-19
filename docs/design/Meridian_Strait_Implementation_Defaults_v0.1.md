# Meridian Strait — Accepted implementation defaults v0.1
December 19, 2026

This appendix supplements the frozen Playable Foundation v0.1. It resolves implementation ambiguity, not gameplay balancing. Where a broad statement in the foundation is unclear, these precise defaults control. All other rules and numeric values remain frozen. The engineering cuts below take precedence over earlier aspirational build instructions.

## Nine deterministic defaults

1. **Trade reservations:** At lock, reserve exact outbound goods, capital (including agreed carrier fees), and named carrier capacity. They cannot be used elsewhere until settlement or mutual cancellation. Settle atomically at phase close; no interdiction or unilateral cancellation.
2. **No same-phase chaining:** Incoming goods or cash are unavailable for new trades until settlement completes.
3. **Concessions:** Reserve and settle payments at diplomacy close, before domestic operations. New rights take effect at the start of the next round only if the harbor is still neutral. If a successful occupation occurs in that resolution, refund the newly paid right; it never activates. Existing interrupted rights are not refunded.
4. **Multiple attackers:** Highest total commitment selects the main challenger; equal totals compare highest single contribution. With identical individual groups and no coalitions, equal totals remain tied: defender holds; tied attackers return, fuel spent, no losses. A unique challenger must beat defender strength; ties against a defender go to defender, per foundation.
5. **Unpaid occupation:** The harbor becomes nonfunctional that round (zero benefit/score) and returns to neutrality at resolution. Do not reverse any trades already settled using capacity available at opening. No future benefits. No negative capital.
6. **Scoring:** Average rounds 4 and 5 where specified; retain precision, display one decimal when needed. Exact National Power ties use economic, then strategic, then shared win.
7. **Domestic expansion:** No additional deposit restrictions beyond specified nation eligibility for mines and wells. Do not invent caps.
8. **Foreign deployment:** Any group at a neutral or occupied harbor at round start pays +1 capital over the home upkeep of 1 (total 2). Home territory is the player's own starting nation.
9. **Shipping reset:** Recalculate capacity every round from base, completed expansions and active functional harbor rights. Reset used capacity to zero. Track reservations for the current diplomacy phase only.

## Engineering acceptance requirements

Maintain all 14 tests from the Build Handoff. Add or make explicit:

- Worked example fixture: Iron Republic reaches 17 capital, G0/I2/F0 before investment and 12 capital, G0/I0/F0 after ordering the factory. No unexplained discrepancies.
- Timing guard: factory inputs and military fuel may not be allocated using resources merely reserved for incoming trades; settlement must occur first.
- Occupation refund edge: an active primary concession holder has a valid renewal scheduled for next round; rival successfully occupies in the same resolution. Refund renewal, never activate that right, preserve previously settled trades. Do not refund the existing interrupted term.
- Assert inventory nonnegativity after every mutation; prevent double-committed resources, funds, force groups and carrier capacity.
- Client projection test (before multiplayer UI acceptance): each client sees only its own private objective and orders; other players' unrevealed orders and objectives must not be serialized. Exact current scores do not appear before final reveal; interim disclosures are broad standings only. Host sees facilitator-authorized information. Test payloads, not just hidden UI.

## Accepted engineering cuts

- Server-authoritative local Node server and four browser clients. Keep transport simple: request/response + polling is sufficient. Do not build a sophisticated realtime transport.
- No autonomous human-seat AI, persistence beyond in-memory room/seat recovery, animation, shared realtime editing of offers, or production deployment.
- Facilitator manually advances phases during the first build. Automated timers are later, after the engine is proven. Human playtests may use an external timer.
- No UI until headless engine gate passes: all 14 original tests plus the applicable additional engine tests; two repeatable scripted five-round runs (pure economic and occupation/restoration), identical outcomes, no negative quantities or double promises, exact worked arithmetic. Client privacy test follows at the local-room milestone.
- Before production engine implementation, Claude Code must present Milestone 0 plan and any remaining outcome-changing ambiguities for approval.

These defaults implement the accepted Grok technical review. They do not certify balance or indicate that code or human playtesting has already happened.
