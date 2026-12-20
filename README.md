# Age of Ambition: Meridian Strait

A deterministic, headless rules engine for the four-player, five-round **Meridian Strait** tabletop scenario.

Status: **Milestone 2** (local browser room on top of the Milestone 1 engine), plus the **v0.2 playtest ruleset**: an outside market, automatic shipping, computer players for empty seats, three player phases (Negotiate, Orders, Results), each player's own score panel and the Ready/timer rule. v0.1 is unchanged and still available. Nothing is deployed; the room runs on your own machine.

## Rules sources

| Document | Role |
|---|---|
| `docs/design/Age_of_Ambition_Meridian_Strait_Playable_Foundation_v0.1.md` | Frozen rules (authoritative) |
| `docs/design/Meridian_Strait_Implementation_Defaults_v0.1.md` | Accepted defaults D1–D9 (authoritative supplement) |
| `docs/decision-log.md` | Approved rulings B1–B15, N1–N3 and V1–V8 (v0.2), plus implementation notes |
| `docs/rules/meridian-strait-v0.2-delta.md` | Every difference between v0.1 and the v0.2 playtest ruleset |
| `docs/playtest/automated-campaigns.md` | Bot campaigns comparing v0.1 and v0.2 (dead ends, not fun) |
| `docs/implementation-plan.md` | The approved Milestone 0 plan |
| `docs/design/Age_of_Ambition_Design_Handover_v0.2.md` | Vision only; nothing is implemented from it |

Every v0.1 number lives in `src/scenario/meridian-strait.v0_1.ts`; the v0.2 differences live in `src/scenario/rulesets.ts`. `tests/engine/scenario.test.ts` pins each one to the rulebook.

## Commands

```bash
npm install
npm test                                       # all acceptance tests
npm run typecheck                              # tsc --noEmit
npm run replay -- fixtures/economic-5r.json    # replays twice, prints fingerprints, rounds and final scores
npm run replay -- fixtures/occupation-5r.json
npm run fixtures                               # regenerates fixtures/*.json from fixtures/src/*.ts
npm run play                                   # play alone against three computer players (opens http://localhost:5175)
npm run room                                   # builds the client and starts the local room on http://localhost:5174
npm run room:lan                               # same, reachable by other devices on your network
npm run room -- --new --rules 0.1              # a new room under the original v0.1 rules (default for new rooms: 0.2)
npm run room -- --new --no-bots                # v0.2 without computer players in empty seats
npm run campaigns -- --seeds 200               # bot campaigns, v0.1 against v0.2: docs/playtest/automated-campaigns.md
```

### Running a playtest

1. `npm run room:lan -- --new` (or `npm run room -- --new` on one machine). The terminal prints the **room code**, the **address players use** and the **facilitator link**. If the server stops mid-game, restart it **without** `--new` to carry on.
2. The facilitator opens the facilitator link. Each player opens `http://localhost:5174` (or the LAN address printed) in their own tab or device, enters the room code and takes a nation. Seats nobody takes are played by the computer (v0.2).
3. The facilitator presses **Start the game**. From then on each phase (Negotiate, Orders, Results) closes when every player presses **I'm ready**, or when anyone closes it after the clock reaches 0:00. Each player may add 30 seconds once per phase. The facilitator can close a phase early or pause. (In a v0.1 room the facilitator closes each of the five phases.)
4. A refresh keeps the seat. To move a seat to another tab or device, use the rejoin code shown in the seat (the facilitator can see the codes too, or free a seat).
5. The game is saved to `.room/room.json` after every action, and restarting the server resumes it. **Download command log** in the facilitator console gives a replay file: `npm run replay -- <file>` rebuilds the exact state.

Requires Node 20 or later (developed on Node 26).

## Layout

```
src/scenario/   versioned scenario configuration
src/server/     local room: seats, tokens, commands, persistence, export (room.ts), HTTP (http.ts)
src/client/     React + Vite browser client (seat view, facilitator console, board, v0.2 flow)
src/bots/       simple computer players (seat projection only) and the campaign runner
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
