# Sprint 1: one offer from message to receipt

**23 December 2026, one day.** Built by Claude, an AI agent, to the owner's brief. No other person has worked on or reviewed it.

**Goal:** a stranger can open the demo, move an offer from a baker's message to a charity's receipt in three countries, and fail to get past the rules.

**Goal met**, with the gaps below.

## Done

| Item | Shown by |
|---|---|
| Rules, four country packs and one workflow | Unit tests |
| Row security and safety locks | Tests on Postgres 16 |
| AI gateway with two adapters and an offline reader | Unit tests, no live call |
| Evals, 13 kick-off scripts and 35 held-out cases | [Report](../../evals/results/stub.md) |
| HTTP API | Tests in three countries |
| Website, walkthrough and dashboard, Arabic and English | 28 browser tests |
| 37 design frames | [Design](../design/README.md) |
| These documents | |

## Not done

| Item | Why |
|---|---|
| Three of six eval targets | The offline reader is a keyword reader. Moved to the backlog |
| iPhone module compiled and run | No Swift tools where it was written |
| A live model call | No key, and it costs money |
| Review by a food-safety expert | Needs a person in each country |

## Looking back

**Worked:** the rules came first with their tests, so the page had nothing to invent. Separate AI reviews found 12 faults in the website branch, three of them serious. Checking the documents against the code then found five more in the code: ignored daily limits, a cache and breaker that never worked in the API, an approval the database checked only once, an eval run that looked better when its budget ran out, and a test database left behind on Ctrl+C. All are fixed.

**Did not:** the first commits went straight to `main`. Branches began with the website. Some tests passed with the thing they name broken, and only deliberate faults showed it.

**Change next time:** a branch from the first commit, and a deliberate fault for each new safety test.
