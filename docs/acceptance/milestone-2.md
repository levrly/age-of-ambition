# Milestone 2 acceptance report: the facilitator-run local room
**December 19, 2026 | Scenario `meridian-strait/0.1+defaults/0.1` | Local repository only (nothing pushed, nothing deployed)**

## Result

**The room gate passes on one machine.**
- Four independent browser tabs plus a facilitator tab played a full five-round campaign.
- The campaign ran without console errors from the current page loads, negative inventories, crossed private data, duplicate commands or bad phase transitions.
- The room's exported command log replays through the engine to the exact fingerprint the live room reported.

No game mechanics were added, and the frozen numbers and engine rules are unchanged. Both Milestone 1 fixture fingerprints are identical to before.

Two things this report does **not** cover:
- Separate physical devices on a local network (covered afterwards by the LAN dry run below).
- A human playtest.

## How to run it

```bash
npm run room
```

The terminal prints the room code and the facilitator link. Players open `http://localhost:5174`, enter the room code and pick a nation. The README has the full playtest steps.

## Commands run

| Command | Result |
|---|---|
| `npm run typecheck` | Passes (engine/server config and the separate browser config) |
| `npm test` | **16 files, 108 tests, all passed** |
| `npm run build:client` | Builds; the bundle contains no objective text (checked by a test) |
| `npm run replay -- docs/acceptance/m2-browser-campaign.json` | 60 commands (54 applied, 6 expected rejections). Fingerprint `f9e8516ee21c18d19729863b4ef6cb93521a606661b7b731ad150bbfde0d2e1d` on both runs, identical to the live room's |

## Gate

| Requirement (H§6) | Evidence | Status |
|---|---|---|
| Four independent tabs complete a full campaign | Browser run (below), plus `tests/server/http.test.ts`, which plays both scripted campaigns over real HTTP with four seat tokens | ✅ |
| No console errors | Every tab was checked after the run. The browser logged errors only for room refusals (pause, displaced seat), which now return normal answers (M6). After the fix, pause and seat move were re-run: no new errors | ✅ |
| No negative inventories | The engine checks invariants after every command; the HTTP test also checks every seat payload after every command | ✅ |
| No crossed private data | S5: every seat payload checked after every command of both campaigns, in the engine and over HTTP. In the browser, Continental couldn't see the Iron–Meridian proposal. The objectives leak in the bundle was found and closed (M5) | ✅ |
| No duplicate commands | Request ids are applied once (M4); buttons are disabled while an action is pending; the engine rejects repeated command ids | ✅ |
| No bad phase transitions | 25 phases then FINAL; a sixth advance is refused (`GAME_OVER`); an action sent for a closed phase is refused (`STALE_COMMAND`, tested in the browser) | ✅ |
| Conflicting actions | Iron offered iron already committed to Meridian; Azhar's accept was refused (`INSUFFICIENT_AVAILABLE`). Withdraw vs accept races in `room.test.ts` | ✅ |
| Disconnect and rejoin | Refresh kept the seat. The rejoin code moved Continental, then Iron, to a new tab; the old tab lost control at once and explained why | ✅ |
| UI matches the engine and replay logs | The live fingerprint equals the replay of the export. Iron's round-1 Domestic preview in the UI showed the worked example exactly (11 capital G2/I3/F1 → 17 capital G0/I2/F0) | ✅ |
| Server restart | The room saves after every action and rebuilds by replaying its log (`room.test.ts`) | ✅ |

### The browser campaign
1. **Round 1:** the worked-example trades. Meridian wins the primary concession at Maravia. Iron ends on 12 capital with net income +7, as in F§11.
2. **Round 2:** Iron's two-group attack is refused for lack of fuel, because its default domestic orders ran the factory. Estoria repels Azhar.
3. **Round 3:** Iron takes Maravia, and Meridian's active primary concession is cancelled without refund.
4. **Round 4:** Iron pays for the occupation and restores the harbor.
5. **Round 5:** a group withdraws, then the final reveal.

Iron won. This is a test script, not a balance result.

### Played through the interface vs through each tab
These were clicked in the UI: joining every seat, the Iron–Meridian trade (propose, then accept in the other tab), closing Diplomacy with the facilitator's confirmation, Iron's domestic preview and submit, the harbor request refused while paused, pause and resume, opening Diplomacy, and both rejoins.

The rest of the 60 commands were sent from inside each seat's own tab, through the same `/api/command` call the buttons use, with that tab's own token. Clicking all of them would have taken several hundred steps. Each tab's rendered UI was checked at each stage (trade lists, board, standings, capture, final screen).

## Bugs found during browser verification, all fixed

1. **Objectives in the browser bundle.** Every seat's JavaScript contained all four objectives, though no server response did. They now live in a server-only module (M5), and a test scans the built bundle.
2. **Console errors on normal play.** A pause or a seat move made the browser log 4xx errors. Refusals are now normal answers (M6).
3. **Facilitator link ignored in an open tab.** Pasting the facilitator link into a tab already on the room page changed only the URL fragment, so the page kept the old key. The app now reacts to fragment changes.
4. **Layout and wording.** The strait label overlapped the harbor names; the score table overflowed on narrow screens; "factorys"; groups labelled "unpaid" before upkeep was due.

## Screenshots

`docs/acceptance/m2-screens/`:
- `02-iron-trade-form.jpg`: the trade form with capacity use and free amounts
- `03-iron-domestic-worked-example.jpg`: the exact Domestic preview (17 capital, G0/I2/F0)
- `04-meridian-after-capture.jpg`: Meridian's seat after Iron took Maravia, with broad standings
- `05-iron-final-reveal.jpg`: the final scores and revealed objectives
- `06-facilitator-desktop.jpg`: the facilitator console

Screenshots 02–05 are at phone width (about 490 px); 06 is at desktop width. Screenshots 01–05 come from the first browser run, before the layout fixes, so 02–04 still show the overlapping strait label and 05 shows the score table cut off at the right edge. Only 06 shows the fixed layout. 01 shows the join screen.

## Decisions to review

These are room-only choices, recorded as M1–M6 in the decision log; none changes a rule. The one most worth a look:

- **M1, the phase clock.** H§6 asks for a server clock with a deadline, while D11 says the facilitator advances phases by hand. The clock counts down from the F§4 suggested times and can be paused or extended, but it never closes a phase. Missing orders at close follow B12.

## Limitations

- **LAN mode is trust-based.** `npm run room:lan` uses plain HTTP and trusts the local network. Tried on two Macs; not yet on phones or tablets.
- **The facilitator link is a password.** Anyone with it controls the game. It's printed in the terminal, and the app clears it from the address bar.
- **Closing a tab forgets its seat.** Reopening needs the rejoin code, or the facilitator can free the seat.
- **Not audited:** accessibility, and layouts other than about 490 px and 1440 px wide.
- **Still not built:** automated timers, AI players and remote hosting, all out of scope.

## LAN dry run (December 19, 2026)

Justin (Azhar, plus facilitator, on this Mac) and a second player (Meridian, on a separate MacBook on the home network) played a full five-round game through `npm run room:lan`. Iron and Continental had no player. Meridian won.

**The room held up.** 72 commands; the exported log replays to the live fingerprint `671b943114eb9c77dc9a26142b12f777aa00f83acf4ff3f5edb5527034445148` (saved as `docs/acceptance/m2-lan-dry-run-campaign.json` and pinned by a test). The server was restarted once mid-game to load a fix, and the game, seats and room code survived it.

**Bugs the four-tab test could not catch, all fixed:**
1. **No action worked from another device.** The client made request ids with `crypto.randomUUID`, which browsers only provide on https or localhost pages. Every button on the LAN address failed. Now built from `crypto.getRandomValues`.
2. **Trades sent to nations nobody plays.** The trade form defaulted to Iron Republic as the partner, and a carrier could be a nation with no player, so trades waited forever. The form now starts blank and marks "(no player)" nations, and refuses them.
3. **Rejoin failed with a code from the wrong seat.** Rejoin now needs only the code; the facilitator's seats table explains how to hand one out.

**The biggest finding: players did not understand how to play.** The screens assumed the rulebook. Added, with no rule change:
- a "What to do now" card for each phase, worded for the player's own situation, and a "Your job now" list for the facilitator;
- a one-page, printable How to play guide, with every number taken from the scenario config;
- clearer wording: "Agreed: delivered when Diplomacy closes", "Ask to cancel", "timer off"; the payment order moved under "Advanced"; no missing-order warnings for empty seats.

A two-seat practice round played entirely through the screens after these fixes showed no errors.

**Playtest signal only (no change proposed):** with Iron and Continental unplayed, almost no iron reached the two players, so building nearly stopped. Final totals were low (Meridian 31, Azhar 19). Azhar ended with 16 unused fuel. A real playtest needs all four seats filled.

**Agreed for next:** Justin approved a timer rule (clock starts by itself; one +30 seconds per player per phase; close early when every player is Ready; any player may close the phase after 0:00; the facilitator can always override). Not built yet; it will be recorded in the decision log as a change to D11.

## Next step

The handoff's next step is a human playtest: four players plus a facilitator, 45–60 minutes, with a paper backup. Fill all four seats: with two empty, the iron supply dries up.
