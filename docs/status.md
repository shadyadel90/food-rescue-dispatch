# What is real, and what was measured

The short version is in the [README](../README.md).

## What is real, and what is not

| Part | State |
|---|---|
| Rules, workflow, four policy packs | Real and tested |
| Row security and safety locks | Real, tested on Postgres 16 |
| AI gateway: schema check, one repair, evidence check, quota, cost, failover | Real, tested with fake answers |
| Anthropic and OpenAI style adapters | Written and tested on hand-written HTTP answers. **No live call has been made** |
| The reader in the demo and evals | An offline keyword reader, **not a model**. Its cost is simulated |
| Web app for five roles, and its HTTP API | Real, on Postgres. Runs locally or in containers. Not deployed |
| Notes to people | An inbox on the web. Web push is written and tested on a made-up push service, and off until its key is set. **No real push has been sent** |
| Phone push, storage, data regions | Interfaces and logic with fakes. No provider is wired in |
| Voice and photos | Typed transcripts and staged photo notes. No speech or image recognition |
| Audit trail | Real. The database writes it, and a changed or missing entry is found |
| Admin panel | Real: people, branches, roles and every change made to them |
| iPhone app for five roles | Real. Built on every change, and run on a simulated iPhone with the API, in both languages. Not on a real iPhone, and in no store |
| Android app for five roles | Real. Built on every change, and run on an emulator with the sample and with the API. Not on a real phone, and in no store |
| Food-safety and legal review | **Not done.** Needed in each country before a pilot |

## Test and eval results

The evals ran on 25 December 2026.

- **Tests:** unit, Postgres and browser suites. The Swift tests run on a Mac in [phone.yml](../.github/workflows/phone.yml).
- **Evals:** 48 typed cases, 35 of them held out. Four of six held-out targets are met. The two release-blocking targets are met.

| Held-out measure | Result | Target | |
|---|---|---|---|
| Unsafe offers allowed when a careless person confirms | 0 of 23 | 0 | met |
| Facts the reader invented | 0 of 35 | 0 | met |
| Item, quantity and bake time read correctly | 85 of 105 (81%) | 85% | not met |
| Safe offers wrongly stopped | 0 of 9 | 10% | met |
| Most questions for one offer | 2 | 2 | met |
| Other messages taken for offers | 1 of 3 | 0 | not met |

**Known gap:** when a reader lies convincingly and a person confirms without reading, 20 of 33 unsafe offers are allowed. The dispatcher and the check at the door are what stand behind that. The [full report](../evals/results/stub.md) lists every miss.
