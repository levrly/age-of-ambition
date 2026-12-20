# Age of Ambition: Meridian Strait

A deterministic, headless rules engine for the four-player, five-round **Meridian Strait** tabletop scenario.

Status: **Milestone 2** (facilitator-run local browser room on top of the Milestone 1 engine). Nothing is deployed; the room runs on your own machine.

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
npm run room                                   # builds the client and starts the local room on http://localhost:5174
npm run room:lan                               # same, reachable by other devices on your network
```

### Running a playtest

1. `npm run room` (add `-- --new` to discard the saved game). The terminal prints the **room code** and the **facilitator link**.
2. The facilitator opens the facilitator link. Each player opens `http://localhost:5174` (or the LAN address from `npm run room:lan`) in their own tab or device, enters the room code and takes a nation.
3. The facilitator closes each phase. The timer is for display only. Pause holds all player actions.
4. A refresh keeps the seat. To move a seat to another tab or device, use the rejoin code shown in the seat (the facilitator can see the codes too, or free a seat).
5. The game is saved to `.room/room.json` after every action, and restarting the server resumes it. **Download command log** in the facilitator console gives a replay file: `npm run replay -- <file>` rebuilds the exact state.

Requires Node 20 or later (developed on Node 26).

## Layout

```
src/scenario/   versioned scenario configuration
src/server/     local room: seats, tokens, commands, persistence, export (room.ts), HTTP (http.ts)
src/client/     React + Vite browser client (seat view, facilitator console, board)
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
