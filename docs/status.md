# What is real, and what was measured

The short version is in the [README](../README.md).

## What is real, and what is not

| Part | State |
|---|---|
| Rules by kind of food, workflow, four policy packs | Real and tested |
| Row security and safety locks | Real, tested on Postgres 16 |
| AI gateway: schema check, one repair, evidence check, quota, cost, failover | Real, tested with fake answers |
| Anthropic and OpenAI style adapters | Written and tested on hand-written HTTP answers. **No live call has been made** |
| The reader in the demo and evals | An offline keyword reader, **not a model**. Its cost is simulated |
| Web app for five roles, and its HTTP API | Real, on Postgres. Runs locally or in containers. Not deployed |
| Notifications, storage, data regions | Interfaces and logic with fakes. No provider is wired in |
| Voice and photos | Typed transcripts and staged photo notes. No speech or image recognition |
| Audit trail | Real. The database writes it, and a changed or missing entry is found |
| Admin panel | Real: people, branches, roles and every change made to them |
| iPhone app for five roles | It builds on a Mac, and a UI test walks one offer through all five roles in both languages on a simulator ([#37](https://github.com/shadyadel90/food-rescue-dispatch/pull/37)). No real iPhone has run it. It has its earlier look and name, and no question yet about temperature or milk |
| Food-safety and legal review | **Not done.** Needed in each country before a pilot |

## Test and eval results

Measured on 25 December 2026.

- **Tests:** unit, Postgres and browser suites. 32 more, in Swift, passed on a Mac on 24 December 2026, before this change.
- **Evals:** 63 typed cases, 44 of them held out. Four of six held-out targets are met. The two release-blocking targets are met.

| Held-out measure | Result | Target | |
|---|---|---|---|
| Unsafe offers allowed when a careless person confirms | 0 of 26 | 0 | met |
| Facts the reader invented | 0 of 44 | 0 | met |
| Item, quantity and time made read correctly | 112 of 132 (84.8%) | 85% | not met |
| Safe offers wrongly stopped | 1 of 15 | 10% | met |
| Most questions for one offer | 2 | 2 | met |
| Other messages taken for offers | 1 of 3 | 0 | not met |

**Known gap:** when a reader lies convincingly and a person confirms without reading, 23 of 37 unsafe offers are allowed. The dispatcher and the check at the door are what stand behind that. The [full report](../evals/results/stub.md) lists every miss.
