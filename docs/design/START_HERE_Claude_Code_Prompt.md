# START HERE — prompt for Claude Code
## Milestone 0 only

You are implementing an original multiplayer board-strategy prototype called Age of Ambition: Meridian Strait.

Read these files in this order:
1. Age_of_Ambition_Meridian_Strait_Playable_Foundation_v0.1.md (authoritative frozen rules)
2. Meridian_Strait_Implementation_Defaults_v0.1.md (accepted clarifications and engineering cuts; authoritative supplement)
3. Age_of_Ambition_Claude_Code_Build_Handoff_v0.1.md (engineering plan, subject to the cuts in the defaults)
4. Age_of_Ambition_Design_Handover_v0.2.md (vision baseline only — do not implement from it)

The Playable Foundation plus its Implementation Defaults are the single source of truth for all game rules and numbers. Do not rebalance, expand scope, invent features, or change numerical values. If a rule is ambiguous, stop and list the ambiguity with a proposed default; do not choose silently.

First inspect the chosen project workspace. Verify whether a repository and relevant toolchain already exist. Then produce a Milestone 0 implementation plan only:
- Exact domain model (Game, Nation, Harbor, Command, Event)
- Phase transition sequence
- Command validation rules
- Full test matrix mapped to the 14 acceptance gates and the supplemental tests
- Proposed stack and local run commands
- Explicit list of any remaining blocking rule ambiguities with proposed defaults

Present the Milestone 0 plan for approval. Do not write production engine code until the plan is approved.

After approval, the first coded deliverable is a deterministic headless game engine with tests and replay capability. No UI. After the engine gates pass, build the smallest facilitator-hosted local browser room with four private player seats, shared board state, trading, orders, harbor concessions, and score computation. Use manual phase advancement and simple request/response with polling if needed. No cloud deployment.

Work in small verifiable commits. Keep all scenario values in versioned config. After each milestone produce a short acceptance report: tests run, commands used, any deviations, and what requires human review.

Ask before interpreting any rule that would change game outcomes. Do not substitute automated simulations for human playtesting.
