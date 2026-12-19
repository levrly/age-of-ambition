# Age of Ambition: Meridian Strait

A deterministic, headless rules engine for the four-player, five-round **Meridian Strait** tabletop scenario.

Status: **Milestone 1** (engine, tests, replay). There is no UI or server yet; those come in Milestone 2.

## Rules sources

| Document | Role |
|---|---|
| `docs/design/Age_of_Ambition_Meridian_Strait_Playable_Foundation_v0.1.md` | Frozen rules (authoritative) |
| `docs/design/Meridian_Strait_Implementation_Defaults_v0.1.md` | Accepted defaults D1–D9 (authoritative supplement) |
| `docs/decision-log.md` | Approved rulings B1–B15 and N1–N3, plus implementation notes |
| `docs/implementation-plan.md` | The approved Milestone 0 plan |
| `docs/design/Age_of_Ambition_Design_Handover_v0.2.md` | Vision only; nothing is implemented from it |

Every scenario number lives in `src/scenario/meridian-strait.v0_1.ts`, and `tests/engine/scenario.test.ts` pins each one to the rulebook.

## Commands

```bash
npm install
npm test                                       # all acceptance tests
npm run typecheck                              # tsc --noEmit
npm run replay -- fixtures/economic-5r.json    # replays twice, prints fingerprints, rounds and final scores
npm run replay -- fixtures/occupation-5r.json
npm run fixtures                               # regenerates fixtures/*.json from fixtures/src/*.ts
```

Requires Node 20 or later (developed on Node 26).

## Layout

```
src/scenario/   versioned scenario configuration
src/engine/     pure rules engine: engine.ts (createGame/apply), briefing, diplomacy, domestic, orders,
                resolution, scoring, reservations (derived commitments), invariants, replay (fingerprints)
tests/engine/   acceptance tests mapped to gates G1–G14, S1–S4 and rulings B1–B15
fixtures/       scripted five-round campaigns (src/*.ts) and their recorded command logs (*.json)
scripts/        replay and fixture-build CLIs
docs/           design sources, plan, decision log, acceptance reports
```

## Engine contract

- `createGame()` returns round 1 with the briefing already run.
- `apply(game, command)` returns `{ ok, game, events }` and never mutates its input. A rejected command leaves the state unchanged apart from a facilitator-only `COMMAND_REJECTED` journal entry.
- Invariants run after every accepted command: no negative or fractional quantities, nothing committed twice, carrier capacity never exceeded, groups stationed only at harbors their nation occupies.
- `replay(fixture)` and `stateHash(game)` give a SHA-256 fingerprint of the full final state, including the journal.
