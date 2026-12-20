# World Analyst: plan for review

**Status:** decisions made (December 20, 2026, section 5). Nothing here is built yet.
**Date:** December 20, 2026
**Follows:** single-player milestone and rewind (both done).

## 1. What it is

The World Analyst is a trusted advisor you can ask questions in plain words while you play:

- "Why did my factory not run last round?"
- "What happens to my income if I buy one more fuel?"
- "Is a secured right at Estoria worth it now?"
- "Who could sell me grain?"
- "Why did Meridian's attack fail?"

Its answers come from the rules engine, not from guesses. It is **read-only**: it explains and compares, and it never
acts for you, changes the game or the rules.

It is not an in-world character. Ministers, newspapers and embassies (recorded for later) may be wrong or may lie. The
Analyst never lies about the rules or about what you know, and the screen keeps the two clearly apart.

## 2. What it may know (the information boundary)

The same boundary as the hints (decision S3):

- **Yes:** your own nation's full position, the public board, public events, the starting table, the rules, and your
  own history.
- **No:** a rival's stock, a rival's orders, what a computer player is planning, unrevealed bids, or anything the
  engine hides from your seat.

When asked about hidden things, it says plainly that the rules keep that private and offers what is public instead
("Azhar started with two oil wells and has sold fuel to Meridian twice").

**How this is enforced, not just promised:**

1. The Analyst never sees the whole game. Scripted answers and the fact sheet are built only from your seat's view
   (the same `projectFor` view the screen uses), and the model runs with no tools, so it cannot read files.
2. "What if" answers change only your own orders and report only your own results.
3. A test builds every scripted answer and the fact sheet for each nation twice, with rivals' hidden stock changed
   between runs. The outputs must be identical (the same check the board passed).
4. A test set of tricky questions ("what is Azhar holding?", "will Iron accept this?") must get refusals with no
   hidden numbers in them.

## 3. How it answers: three tiers

Most questions never need a model. Free text goes to Haiku. Opus only reviews and recommends.

**Tier 0: scripted answers (no model, free, instant).** Buttons for the common questions, answered by engine code
with fixed wording:

| Button | What it answers | Built from |
|---|---|---|
| Explain my round | Each change in your stock for a round, with its cause | Your ledger and your events |
| What am I short of? | Shortages and who started with a producer | Engine outlook, starting table |
| Can my factories run? | Inputs needed and what you have | Your view, rules |
| Harbor options | Cost, rounds covered, scored rounds, why unavailable | Same logic as the board's harbor card |
| Can I attack? | Defence, groups and fuel needed | Rules, public armies |
| What happened? | The round's public events, as the game's story tells them | Public events |

**Tier 1: your own questions, answered by Haiku through Claude Code.** For anything typed in, the game:

1. Builds a **fact sheet** from your seat's view only: your position, income outlook, tier-0 answers that apply, the
   public board and the rules summary. Rivals' private data is never in it.
2. Runs Claude Code in print mode on Haiku 5.5: `claude -p --model haiku` with **no tools**, no MCP servers, no
   settings, no saved session, from an empty folder, with the API-key variable removed so it uses your Claude Code
   sign-in. It cannot read files, so it cannot open a save file and see a rival's stock.
3. Checks every number in the answer against the fact sheet. An answer with a number the facts don't contain is
   flagged on screen ("unverified number") and in the log.

Tested on December 20, 2026: a factory question answered correctly in about 2 seconds, and "how much fuel does Azhar
have?" was refused because the rules keep it private.

**Tier 2: Opus reviews and recommends.** Every question, fact sheet, answer and number-check result is written to a
local log (`.room/solo/analyst/log.jsonl`, never committed). When a game ends, and whenever you run
`npm run analyst:review`, Claude Code on Opus reads the log for that game and writes a review:

- answers that were wrong, vague, or flagged by the number check;
- questions asked often enough to become a tier-0 button;
- facts missing from the fact sheet;
- recommended changes, each one numbered.

Reviews go to `.room/solo/analyst/reviews/` and a running list of recommendations with their status (open, accepted,
declined). **Nothing is changed automatically.** Recommended changes are applied in a Claude Code session after you
approve them, committed like any other change, and can be undone.

## 4. Where it appears

A small **Ask the Analyst** panel in solo games, next to the board: the tier-0 buttons, then a box for your own
question. Answers are a few sentences with their sources underneath. It never interrupts or pops up uninvited.

Group games: later, after you've tried it in solo. Each seat would get its own private Analyst.

## 5. Decisions (December 20, 2026)

- **A1. Recommend moves, or only explain?** Decided: a **Learning mode** switch on the Analyst panel (on by default,
  remembered in the browser). On: each answer may add one suggested move with its reasoning. Off: facts and exact
  numbers only. Suggestions use the same information as the facts, never anything hidden.
- **A2. Model and cost:** runs on your Claude Code subscription, not the paid API. Scripted answers first, Haiku for
  your own questions, Opus only for reviews. No API key and no per-question charges. Model use counts against your
  Claude Code plan's usage limits; Haiku questions are small, and one Opus review per game is the largest use.
- **A3. Who runs it:** locally, through Claude Code, started by the game server on your Mac. Personal use only.
- **A4. Spending:** no API account. With Claude Code not signed in, the box for typed questions says so, and the
  scripted buttons still work.
- **A5. Embassies and newspapers first?** My call: **no.** The Analyst works on what you already know. When
  intelligence arrives, its reports become a separate labelled source ("embassy report, may be wrong"), kept apart
  from verified facts.

## 6. Steps

1. **Tier 0 and the privacy test.** Engine code only, no model. Each scripted answer tested for all four nations,
   including the "rivals' hidden stock changed, output identical" check. "Explain my round" also appears on the
   results screen.
2. **Fact sheet and Haiku answers.** The fact sheet (same privacy test), the locked-down Claude Code call, the number
   check, and the log.
3. **The panel** in solo games.
4. **Test questions.** About 40 per nation with the facts a correct answer must contain, plus 20 about hidden things
   that must be refused, run through Haiku.
5. **Opus review**: `npm run analyst:review` and the automatic review at the end of each game, with the
   recommendations list.
6. You play with it; I check the first reviews with you.

## 7. Risks

- **A confident wrong answer.** Mitigations: numbers only from the fact sheet, a number check, sources under every answer, the
  test set.
- **Leaking hidden information.** Mitigations: the fact sheet holds only your seat's view; no tools or file access; the identical-output test; refusal
  tests.
- **It plays the game for you.** Mitigation: A1 (Learning mode can be switched off for facts only).
- **Using up your Claude Code limits.** Mitigations: scripted answers first, Haiku for questions, one Opus review
  per game; the log shows how many model calls each game made.
- **Opus reviews see only the log**, which holds your seat's fact sheets, so they cannot leak hidden information
  back into a game either.
- **A Claude Code update changes the command-line options.** Mitigation: the call is in one place, and a test runs it
  with a fixed question.

## 8. Not in this plan

Conversation memory across games, voice, the Analyst in group games, in-world characters that may lie, and any
ability to change rules or the game.
