# Update for the design chat: simulated playtest 2, screen fixes, and five questions

December 20, 2026. Written by Claude Code for the design chat. Repository: https://github.com/levrly/age-of-ambition

This note is meant to be pasted whole. It stands on its own; the links are there if you want the detail.

## What happened, and why it is a simulation

Justin has no group for playtest 2 yet, so he asked for a simulated one. **This is not a human playtest, and it does not
replace one.** It is a rehearsal that looks for rule and screen problems before people sit down.

- **Players.** Eight AI players (Claude Sonnet) played two full five-round v0.2 games, one AI player per nation.
- **Same server and rules as a person.** Each game ran in an ordinary v0.2 room, with the same engine, validation and
  replayable command log as a human game. Each player saw only its own seat's information, as text, and read the in-game
  How to play page.
- **Table talk.** Players negotiated at a shared table: out loud to everyone, or in whispers to one player.
- **Notes and debrief.** Players left think-aloud notes during play, then answered the facilitator script's eight debrief
  questions: 1–6 before the scores were revealed, 7–8 after.
- **Player types.** Each player was told to play like a first-timer, a competitive strategist, a social dealmaker or a
  careful optimizer. The two games swapped the types around, so Continental had the first-timer in one game and the
  strategist in the other.

## Results

| Nation | Game A | Game B |
|---|---|---|
| Iron Republic | 83, 1st | 65, 3rd |
| Continental Union | 66, 2nd | 80, tied 1st |
| Azhar Federation | 63, 3rd | 80, tied 1st |
| Meridian Commonwealth | 28, 4th | 34, 4th |

- **Trades settled:** 12 in game A, 18 in game B.
- **Attacks:** none in either game.
- **Outside market:** used mainly to fill gaps after a deal with another player fell through.
- **Would play again:** all eight players said yes.

## What it suggests (each point checked against the replay)

1. **Harbors decided both games.**
   - In game A the winner led on harbors (30 against 15).
   - In game B three nations reached the economy cap of 50, so harbors alone separated the top two.
   - In game B Meridian took both Preferential concessions in round 1 at the minimum bid of 3, with no one bidding
     against it. That was about half of its National Power after round 2.
   - Later concessions went for 6 to 9.
   - Bids are blind. Two tied (8–8 and 7–7), and no player knew the tie rule. It is the foundation rule: the earlier
     locked bid wins.
2. **The on-screen score didn't match the final score.**
   - Players saw their National Power for the latest round (for example 85 or 86) and then a lower final score
     (80 or 63).
   - The reason: the final averages rounds 4 and 5, and a harbor right that only starts in round 5 counts half.
3. **Meridian came last in both games,** with two very different players. Both described the same squeeze:
   - It needs iron and fuel every round.
   - Sellers charged close to the market price of 3.
   - A factory run then barely paid.
   - Its round-1 concessions expired, and it lost the rebids.

   Continental, the nation the automated games flagged as most likely to feel stuck, came 2nd and tied 1st.
4. **Nobody used the army.** A strategist said a competitive player "has no lever".
5. **Pending trade offers expired without warning** when everyone pressed Ready. One player had an acceptance refused
   (shipping, or goods already promised) with no warning beforehand.
6. **Pacing.** Most players found Negotiate about right. Results felt like waiting, and round 5 felt flat, because builds
   and new harbor rights bought then do nothing.

## Built since, with no rule changes (Justin approved)

1. After round 5, "Your position" shows your exact final score. A test checks that it equals the reveal. Earlier rounds
   are labelled "if scored on this round alone", with the averaging explained.
2. The rules page lists every score part's maximum, the harbor tier scores (5/10/15/20), the tie rule, that bids are
   secret, and that rights bought in round 5 score nothing.
3. Ready asks first while trade offers are still open.
4. Each offer shows what you can still spare (goods and shipping), and says if you lack a good or have already promised
   it.
5. The harbor screen notes that round-4 rights count half and round-5 rights score nothing.

**One correction.** The browser already showed the score-part maximums, the tier scores and the tie rule. The AI players'
text view left them out, so those complaints partly came from the test setup. The gap between the on-screen and final
score was real.

## Questions for you (each would change outcomes, so nothing has been changed)

1. **Harbor weight.** Harbors decided both games. (Correction: an earlier version said a minimum-bid round-1 concession was worth
   about half of a leader's score. In fact a cheap round-1 concession (minimum bid 3) gave Meridian about half of its interim score after round 2, but those rights expired before the scored rounds 4 and 5, and Meridian finished last.) Is the harbors' weight intended? If not, which lever should change: concession scores, minimum bids or the 40-point cap?
2. **Bid information.** Should players learn anything about rivals' bids: the winning margin after Results, or bids during
   Negotiate? Margins after the fact change little. Live bids would change play.
3. **Meridian.** It came last twice. Should it get the alternative start already offered in the v0.2 delta (1 extra iron
   and 1 extra fuel), or should the factory return change for everyone?
4. **Army.** No attacks in two games. Is a peaceful table fine for this scenario? Or should attacking be cheaper or more
   rewarding, for example 1 group to take a neutral harbor, or a cheaper task group?
5. **Late game.** The economy (50), savings (10) and income (20) caps were all reached, so capital and builds late in the
   game are wasted. Should round 5 have something worth spending on?

## Limits to keep in mind

- AI players are careful, polite and good at arithmetic. No one bluffed or broke a deal.
- They used a text view, not the real screen, and had no real time pressure.
- Two games is a small sample. Only patterns that appear in both games (harbor dominance, Meridian last, no attacks,
  confusing score) are worth acting on.
- Human sessions are still needed. The facilitator script is unchanged.

## Detail, if you want it

- Full report: [docs/playtest/simulated-playtest-2-report.md](https://github.com/levrly/age-of-ambition/blob/main/docs/playtest/simulated-playtest-2-report.md)
- Game transcripts (all table talk, notes, refused actions and debriefs, round by round):
  [game A](https://github.com/levrly/age-of-ambition/blob/main/docs/playtest/sim/session-A-transcript.md),
  [game B](https://github.com/levrly/age-of-ambition/blob/main/docs/playtest/sim/session-B-transcript.md)
- Replayable command logs: `docs/playtest/sim/session-A-log.json` and `session-B-log.json`
- How the simulation runs: [scripts/sim/README.md](https://github.com/levrly/age-of-ambition/blob/main/scripts/sim/README.md)
