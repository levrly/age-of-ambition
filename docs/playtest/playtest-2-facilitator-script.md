# Playtest 2: facilitator script (one page)

Meridian Strait, ruleset v0.2. About 60–75 minutes: 10 minutes of setup, 5 rounds of about 10 minutes, and a 10-minute debrief.
This is a session with people. Watch and write things down; don't coach.

## Before players arrive (10 minutes)

1. On the host Mac, in the game folder, run `npm run room:lan -- --new`.
2. Open the **facilitator link** the terminal prints. Keep that tab to yourself: it shows every seat's rejoin code.
3. Write the **room code** and the **join address** (top left of the facilitator screen, for example `http://192.168.1.141:5174`)
   where everyone can see them.
4. Make sure everyone's device is on the **same Wi-Fi** as the host.
5. Decide the seats. Put a person on **Continental Union** if you can: the automated games suggest it is the nation most
   likely to feel stuck, and a computer player would hide that. The computer plays any empty seat.
6. Have this page and a notes sheet ready (the template is below).

**If the server stops:** run `npm run room:lan` **without `--new`**. The game carries on where it was, and players keep their
seats. If a player loses their seat (a closed tab or a new device), give them the rejoin code for their nation from the Seats
panel.

## What to say at the start (2 minutes, then stop talking)

> "Each of you runs a nation for five rounds. The goal is National Power: a busy economy, harbor rights and an army you've paid
> for. **How to play** (top right) has the rules on one page. Every round has three phases: **Negotiate**, where you trade and
> bid for harbors; **Orders**, where you run your economy and give army orders; and **Results**. The clock starts by itself.
> Press **I'm ready** when you're done; the phase ends when everyone's ready. You can add 30 seconds once per phase, and
> anyone can close the phase once the clock hits zero. I'll mostly stay quiet and take notes."

Then press **Start the game**.

## During play

- **Leave it to the players.** Don't close phases, extend time or pause unless something is broken or someone has to step out.
- **Answer only how the screen works** ("where do I…?"), never what to do ("should I…?"). Write down every question you are
  asked: it is the most useful data from the session.
- **Pause** (facilitator screen) holds everything if someone has to step away.
- **Don't point things out.** If someone looks stuck for more than a minute, note it and let them stay stuck.

## What to note (tick or jot, per round)

| Round | Stuck or confused (who, which screen) | Trades between people | Used the outside market | Harbor bids | Attacks | Pace (rushed / right / dragged) |
|---|---|---|---|---|---|---|
| 1 | | | | | | |
| 2 | | | | | | |
| 3 | | | | | | |
| 4 | | | | | | |
| 5 | | | | | | |

Also note:
- **Every question a player asked**, word for word if you can.
- **Moments of energy:** laughing, arguing, bluffing, deal-making out loud.
- **Moments of boredom:** waiting on others, phones out, "what do I do now?"
- **Timer behaviour:** did anyone run out of time? Did anyone use +30s or Close the phase?

## Debrief (10 minutes, before showing the scores)

Ask each player, one at a time, and write the answers down:

1. What were you trying to do? Did it work?
2. Was there a moment you didn't know what to do? Where?
3. What was the most interesting decision you made?
4. Did trading with other people feel worth it compared with the outside market?
5. Was any phase too long or too short?
6. Would you play again? What would make it better?

Then reveal the scores and objectives (they are already on the screen). Under the scores, **How it played out** lists the
highlights (photo finish, comebacks, biggest deal, first attack), a chart of each nation's income by round, who traded with
whom, the rivalries, and every round's trades, harbor deals and fighting. Walk through it together, then ask:

7. Is this the story you remember? What's missing?
8. Who was your rival? Do you want a rematch?

## After the session

- Press **Download command log** on the facilitator screen and keep the file. Claude can replay the game exactly and compare
  it with the automated games.
- Hand the notes sheet and the log to Claude to write up for the design chat.
- Leave `.room/` alone: it holds room codes and seat tokens and never goes into git.
