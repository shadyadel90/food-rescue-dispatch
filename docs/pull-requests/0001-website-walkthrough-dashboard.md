# PR 1: Website, walkthrough and dispatcher dashboard

- **Branch:** `feat/website-walkthrough-dashboard` into `main`
- **Opened and merged:** 23 December 2026
- **Kept as a file because** the repository had no host yet.

## What

One HTML page with five views: the website, an eight step walkthrough, the dispatcher's dashboard, the rule packs side by side, and the test results. Arabic (right to left) and English, phone and desktop, light and dark.

## Why

The rules, workflow and gateway could only be seen through tests. A person needs to watch an offer move, see what the reader wrote, and try to break the rules.

## How

- `apps/demo/src/engine.ts` runs the same `@frd/domain` and `@frd/ai` packages as the API, with memory in place of Postgres. It holds no rule of its own.
- The walkthrough and the dashboard share the same run objects, so an approval in one shows in the other.
- `apps/demo/build.ts` puts code, styles, icons and fonts into one file. The page makes no network request.
- The offline reader took "bagels" for bags. Found while walking the Austin sample, fixed with a test. No eval metric moved.

## How it was tested

- 160 unit tests, 30 of them for the demo engine.
- 28 browser tests on the built page: three cities on two screen sizes with a wrong code on the way, block, hold, late approval, five wrong codes, damage found at the door, escaping, time zones, focus, restore after an update, and axe on every view and five of the steps in both languages. (Corrected later the same day: this said every step. The rest were added in the design branch.)
- Four deliberate faults put into a copy (all times in UTC, a saved report shown as new, a dead row click, unescaped flagged text). The first version of the scoreboard test missed one of them and was rewritten.

## Review

**AI review.** A separate Claude agent read the diff and drove the page. No person has reviewed this branch.

| # | Severity | Finding | Settled by |
|---|---|---|---|
| 1 | High | A wrong code put the volunteer's damage answers and count back to the safe values, so torn food could pass | Door answers are kept with the run, none is preselected, both are required |
| 2 | High | The volunteer's route named the city's first bakery, not the offer's own | The route reads the run's own bakery |
| 3 | High | The docket and dashboard showed the offered count after a smaller count was carried, and two views gave different arrival times | Both show the latest count a person gave. One `arrival` value feeds every view. A day is added when it is not today |
| 4 | Medium | "Fill in the answers" changed answers a person had already given | It fills blanks only |
| 5 | Medium | Restored state reached the page unescaped, and a bad snapshot left it blank | Values are escaped, and an unreadable snapshot starts the page afresh |
| 6 | Medium | The dashboard said nothing was needed when a code was locked, and lost an unsent message | Locked codes move to "Needs a person" with the action. The walkthrough keeps its own run |
| 7 | Medium | The step rail was wrong for offers that ended early | It stops at the step where the run stopped |
| 8 | Medium | The website's example was a live offer with a fixed Allow stamp | It is its own run, and the stamp comes from its report |
| 9 | Medium | Two sentences claimed more than the code does | Reworded in both languages |
| 10 | Medium | An unreadable label could never be settled | A person can read the date from the packaging |
| 11 | Medium | Keyboard focus was lost after a change of view | Focus goes to the new heading, and errors go to one lasting live region |
| 12 | Medium | Five tests passed with the thing they name broken | Rewritten, and checked against deliberate faults |

## Risks left

- The page keeps state in memory. A reload without the host's restore starts again.
- axe finds only part of what a person using a screen reader would find. No one has done that check.
