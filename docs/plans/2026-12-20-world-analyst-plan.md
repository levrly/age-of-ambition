# World Analyst: plan for review

**Status:** draft for Justin's review. Nothing here is built.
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

1. The Analyst never sees the whole game. Every fact reaches it through a small set of tools that work only on your
   seat's view (the same `projectFor` view the screen uses).
2. "What if" tools change only your own orders and report only your own results.
3. A test runs every tool for each nation twice, with rivals' hidden stock changed between runs. The outputs must be
   identical (the same check the board passed).
4. A test set of tricky questions ("what is Azhar holding?", "will Iron accept this?") must get refusals with no
   hidden numbers in them.

## 3. How it answers

Claude reads your question and calls the engine's fact tools. Each number in the answer must come from a tool
result, and the answer says where it came from ("from the rules", "from your ledger, round 2", "public: settled
trade").

**Fact tools (first set):**

| Tool | What it returns | Built from |
|---|---|---|
| My position | Stock, free capital, shortages, assets, army | Your seat's view |
| Income outlook | This round's projected income, line by line | Engine outlook (already exists) |
| Preview my orders | Exact result of a set of domestic orders | `previewDomestic` (already exists) |
| Explain my round | Each change in stock for a past round, with its cause | Your ledger and your events |
| Harbor option | Cost, rounds covered, scored rounds, why unavailable | Same logic as the board's harbor card |
| Attack check | Defence, groups and fuel needed | Rules and public armies |
| Who produces | Nations that started with a farm, mine or well | Starting table (public) |
| What happened | Public events of a round, as the game's story tells them | Public events |
| Rule lookup | The relevant rule text | Rules documents |

Most of these already exist in the engine or on the screen. The new work is wrapping them so they only ever see your
seat's view, plus the "explain my round" tool.

## 4. Where it appears

A small **Ask the Analyst** panel in solo games, on the side of the board. You type a question; it answers in a few
sentences with its sources underneath. It does not interrupt or pop up uninvited.

Group games: later, after you've tried it in solo. Each seat would get its own private Analyst.

## 5. Decisions for you

**A1. May it recommend moves, or only explain?**
- *Recommended:* it explains and compares options with exact numbers ("running two factories gives +10, but you'd be
  short of fuel"), and gives a recommendation only when you ask for one ("what would you do?"). Keeps the decisions
  yours, keeps it useful.
- Alternatives: explain only, never recommend; or recommend freely.

**A2. Which Claude model?** (cost per question is my estimate: roughly 8,000 tokens read and 600 written, before
caching)

| Model | Price per million tokens (in / out) | About per question | About per 5-round game (50 questions) |
|---|---|---|---|
| Claude Opus 5.5 (default) | $4 / $20 | 4–5 cents | about $2 |
| Claude Haiku 5.5 | $0.10 / $0.50 | about 0.1 cents | about 5 cents |

*Recommended:* Opus 5.5 to start, because wrong explanations would undermine trust. Measure real cost in your first
games and switch to Haiku only if its answers pass the same test set.

**A3. Who runs the conversation loop?**
- *Default:* Anthropic's Managed Agents service hosts the loop; the game answers its tool calls from your machine.
  It is in beta, bills session time on top of tokens, and keeps session history until deleted.
- *Alternative (my recommendation here):* the local game server runs the loop itself with the ordinary Claude API.
  Simpler for a local game, nothing kept server-side beyond normal API handling, and the fact tools are local code
  anyway.

**A4. Spend and sign-in.** The Analyst costs money per question, so it needs your go-ahead and your credentials:
sign in once with `ant auth login` (a Claude Console account, separate from claude.ai), or set `ANTHROPIC_API_KEY`.
The key is never stored in the repository. With no credentials, the panel says it's off and the game plays exactly as
now. A spending cap per game (for example $3) would stop it with a clear message.

**A5. Is intelligence (embassies, newspapers) designed first?** *Recommended:* no. The Analyst works on what you
already know. When intelligence arrives, its reports become one more labelled source ("embassy report, may be wrong"),
and the Analyst keeps them apart from verified facts.

## 6. Steps

1. **Fact tools and the privacy test.** Pure engine code, no AI. Each tool tested for all four nations, including the
   "rivals' hidden stock changed, output identical" check. Useful on its own: "Explain my round" can appear as a
   button on the results screen.
2. **Question test set.** About 40 questions per nation with the facts a correct answer must contain, plus 20
   questions about hidden things that must be refused. Written before the AI part, so quality is measured, not judged
   by eye.
3. **The conversation.** The local server sends your question and the tool list to Claude, runs the tools it asks
   for, and returns the answer with sources. A check flags any number in the answer that no tool returned.
4. **The panel** in solo games, with on/off, a cost display per game and the spending cap.
5. **Run the test set** (costs a few dollars; I'll ask before running it), fix failures, then you play with it.

## 7. Risks

- **A confident wrong answer.** Mitigations: numbers only from tools, a number check, sources under every answer, the
  test set.
- **Leaking hidden information.** Mitigations: tools see only your seat's view; the identical-output test; refusal
  tests.
- **It plays the game for you.** Mitigation: A1 (explain by default, recommend only when asked).
- **Cost creep.** Mitigations: per-game cap, cost shown, prompt caching of the fixed instructions and rules.

## 8. Not in this plan

Conversation memory across games, voice, the Analyst in group games, in-world characters that may lie, and any
ability to change rules or the game.
