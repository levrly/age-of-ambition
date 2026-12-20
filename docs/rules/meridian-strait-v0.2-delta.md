# Meridian Strait v0.2: rules delta from v0.1

Ruleset id `meridian-strait/0.2`, the playtest-2 ruleset. Approved by the design side on December 19, 2026, as refinements to the
prototype adjustments in [docs/updates/2026-12-19-update-for-design-chat.md](../updates/2026-12-19-update-for-design-chat.md).

v0.1 (`meridian-strait/0.1+defaults/0.1`) is unchanged and is still the engine default. Its fixtures, golden fingerprints and
acceptance tests still pass. A room picks its ruleset when it is created (`npm run room` now creates v0.2 rooms, and
`--rules 0.1` creates v0.1 rooms). A saved room keeps the ruleset it started with.

Everything the design side listed in note 8 is **unchanged**: military costs, combat, harbor values, construction costs and
scoring weights. Every v0.2 difference lives in `src/scenario/rulesets.ts`; every other number is shared with v0.1.

## 1. Outside market (design note 1)

| | Grain | Iron | Fuel |
|---|---:|---:|---:|
| Buy, capital per unit | 2 | 3 | 3 |
| Sell | 2 grain → 1 capital (the v0.1 grain sale) | 3 iron → 1 capital | 3 fuel → 1 capital |

- **When:** in the Orders phase (the engine's Domestic step). Purchases arrive first, so bought grain can feed people and bought iron
  and fuel can run factories in the same round. Iron and fuel sales happen after factories run, so only what is left can be sold.
- **Limits:** the market never runs out, and there is no per-round cap. A purchase must be paid from capital on hand.
- **Trade stays better:** a factory run earns 5 capital. Buying one missing input (3) still pays; buying both (6) loses 1 capital
  but earns 4 points of used infrastructure. Selling to the market returns a third of a capital per iron or fuel, so any trade
  above that beats it. In the automated campaigns, market purchases covered only 4% of the iron and fuel factories used.
- **Scoring (interpretation, please confirm):** purchase cost counts against net operating income and sales count towards it,
  as trade capital does in v0.1. Units sold to the market count as "used" production for utilized infrastructure, as exports and
  grain sales do in v0.1.

## 2. Asymmetric nations, playable start (design note 2)

- No nation gains a factory, and starting stock is unchanged. Every existing factory can run in round 1. Meridian's second
  factory needs 1 iron and 1 fuel, which it can buy on the market for 6 capital (it starts with 14) or get by trade.
- Each nation's income strategy, as the campaigns showed it:
  - **Iron Republic:** runs its own factory, sells iron, and buys fuel.
  - **Meridian Commonwealth:** imports iron and fuel and runs two factories. It is the most dependent on trade.
  - **Continental Union:** grain and iron for export. This is the weakest identity; see the report.
  - **Azhar Federation:** fuel for export, and the market as a floor price.
- **Alternative offered, not implemented:** give Meridian 1 extra iron and 1 extra fuel at the start, so it can run both
  factories in round 1 without a purchase.

## 3. Automatic shipping (design note 3)

- When a trade that moves goods names no carrier, shipping is assigned when the trade locks (at the last acceptance):
  - The **sender** carries as many units as its free capacity allows. The sender is the party shipping more goods units;
    on a tie, the proposer.
  - The **receiver** carries the rest.
- If the two parties lack enough free capacity between them, the acceptance is refused with "name a third nation as carrier".
- Naming a carrier works exactly as in v0.1: a party, or a third nation that must agree, with an optional fee. Negotiated
  carrier income is kept.

## 4. Computer players for empty seats (design note 4)

- In a v0.2 room, a seat nobody has claimed is played by the computer, unless the facilitator turns this off. A person who
  joins that seat takes it over at once.
- A computer player receives exactly the seat projection a human gets in that seat, and nothing else: no rival inventories,
  orders, objectives or scores. A test changes rivals' private state and checks that bot decisions do not change.
- Every action it takes is an ordinary command, validated by the same engine and recorded in the same replay log.
- It is deliberately simple: it buys missing factory inputs, sells spare goods, answers trades by a rough value, sometimes
  buys harbor access, builds, and sometimes attacks.

## 5. Three player-facing phases (design note 5)

| Player phase | Engine phases it covers | What players do |
|---|---|---|
| **Negotiate** | Briefing (automatic) + Diplomacy | Trade, bid for harbors |
| **Orders** | Domestic + Orders | Market, factories, grain sales, builds and army on one screen |
| **Results** | Resolution | Read the news and your National Power |

- The engine is unchanged. The room issues the engine's phase steps itself, and they are logged and replayable.
- Army and build orders are given during Orders, before income is paid. The room checks them against the stock the player
  will have after income and upkeep (computed by the engine on a copy). They are carried out in the engine's Orders step
  when the phase closes. If they can no longer be paid, the player gets a private notice, and the default (hold, build
  nothing) applies.
- The facilitator starts the game from the lobby. From then on, briefings run without a stop.

## 6. Own-nation information (design note 6)

- Each seat sees its own:
  - **Provisional National Power:** the final-scoring formula applied to the last finished round, by part.
  - **Projected income** for the round.
  - **Shortages:** inputs for its own factories, and food.
  - **Economic opportunities:** who produces what (the public starting table), market prices, and builds it can afford.
- Opponents' information stays restricted. A test changes every rival's private state and checks that this panel does not
  change.
- This replaces v0.1's N1 rule ("no exact score before the end") for the player's **own** score only. Broad standings for
  everyone are still computed as before.

## 7. Decision timer (design note 7; supersedes D11 for v0.2 rooms)

- **Clock:** starts by itself at the start of each phase. Negotiate is 4 minutes (Briefing 1 + Diplomacy 3), Orders 3
  (Domestic 1 + Orders 2) and Results 3: the F§4 suggested times, summed.
- **Ready:** a phase closes as soon as every seated player has pressed Ready. Computer players are always ready. Acting
  again after pressing Ready clears it.
- **Extra time:** each seated player may add 30 seconds once per phase.
- **0:00:** the clock never closes a phase by itself. Once it reaches 0:00, any seated player may close the phase.
- **Facilitator:** can still close any phase early, pause, or add or reset time.

## 8. Unchanged

- Military costs, combat, harbor values, construction costs and scoring weights.
- I1 (income credited only after the occupation fee is paid) and I4 (strict sequential payment stop).
- Every other v0.1 rule and default.
