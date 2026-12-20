# Playtest 2 room: self-test before the human session

December 19, 2026. Claude Code ran the room exactly as a facilitator would: `npm run room:lan -- --new`, rules v0.2, computer
players on. It played in four browser tabs: the facilitator, Continental and Meridian as two human players, and Azhar, taken
over from the computer during round 1. Iron stayed a computer player. This is a check that the room works, not a playtest:
nobody here was deciding anything for real.

## What was checked, and passed

- **Joining:** joining with the room code typed in lower case works. Both players show as online on the facilitator screen,
  and empty seats show as "computer".
- **Start:** the facilitator presses **Start the game**, and the Negotiate clock starts by itself.
- **Trade between two people:** Continental proposed 2 iron for 4 capital. Meridian saw it, refreshed its tab mid-phase (and
  kept its seat), then accepted it. Shipping was assigned automatically.
- **Ready:** the phase waited while only one of the two players was ready, and closed as soon as both were.
- **Orders screen:** Meridian ordered an attack and a merchant fleet before income was paid. The screen's prediction
  (15 capital and 1 iron after income) was right, and both orders were carried out when the phase closed.
- **Take-over:** a third person took the Azhar seat from the computer in the middle of the Orders phase. The ready count went
  from "of 2" to "of 3" at once.
- **Running out of time:** the Orders clock reached 0:00 with Continental not ready. Continental pressed
  **Close the phase**, and anything it had not saved was skipped (default orders).
- **Restarting the server:** the server was restarted mid-game with the resume command. The game, the room code and all
  three seats survived, and no player had to rejoin.
- **Harbor rights:** Continental requested Secured access at Maravia. The 3 capital showed as reserved at once.
- **Third-party carrier:**
  - Continental sold 4 grain to Azhar for 3 capital, with Meridian named as carrier for a fee of 1.
  - Azhar accepted, and Meridian pressed "Agree to carry".
  - At settlement Meridian gained 1 capital. Continental ended on 14 (15 − 1 fee + 3 − 3 harbor). Azhar paid 3 and gained
    4 grain.
- **End of the game:** all five rounds were played to the final scores and objectives.
- **Replay:** the command log was downloaded and replayed. Both runs gave the identical fingerprint to the live game
  (`76da6943…`), including across the restart.

## Problems found and fixed in this run

| Problem | What a player would have seen | Fix |
|---|---|---|
| The **Close the phase** button never appeared at 0:00 | The clock said "time up", but nobody could close the phase without the facilitator. The players' screens only refreshed when the game changed, and time running out isn't a change. | Each player's screen now checks its own clock. Verified in the browser. |
| The facilitator screen said players join at `localhost` | Players on their own phones or laptops could not reach that address. | It now shows the home Wi-Fi address (for example `http://192.168.1.141:5174`). Unusable link-local addresses are no longer printed. |
| A failed attack did not say the task group was lost | The news said only "Maravia repels Meridian Commonwealth", and Meridian's group silently disappeared. | The news now adds, for example: "Maravia: Meridian attacked (strength 1 against defence 1) and was repelled. Meridian lost task group MERIDIAN-G1." Display only: the engine's headline is unchanged, so v0.1 fingerprints are unaffected. |
| A hint suggested selling iron to the Iron Republic | "You have 3 spare iron. Iron Republic or Meridian Commonwealth may want iron." Iron mines its own. | Hints no longer name a nation as a buyer of a good it produces. Covered by a new test. |
| "Final round: builds ordered now never activate" showed on the final scores screen | A leftover warning after the game had ended | Hidden once the game is over |

## Noticed, not changed

- **The private log is terse:** for example "domestic income" with no amount. This is unchanged from v0.1.
- **A build ordered this round doesn't show until next round:** the Assets panel shows a merchant fleet ordered this round as
  0 until it activates.
- **Bot orders carry over on take-over:** when a person takes over a computer seat mid-phase, the orders the computer already
  saved stay in place unless the person changes them.
- **Broad standings still show in v0.2:** the high/middle/low standings after rounds 2 and 3 appear alongside the player's
  own exact score.

## For the facilitator on the day

- Start a new game with `npm run room:lan -- --new`. **If the server stops, restart it without `--new`**
  (`npm run room:lan`), or the game is archived and a new one starts.
- Read the join address from the facilitator screen's header, or from the terminal.
