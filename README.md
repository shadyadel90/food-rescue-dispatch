# Stillwarm

Moves surplus bread from bakeries to charities. A baker sends a message in everyday Arabic or English. A reader turns it into a draft, a person confirms the facts, and fixed rules answer Allow, Hold or Block. Then a dispatcher approves, a charity accepts, and a volunteer carries it against a four digit code.

**No setting, role or request lets anyone skip the rules.** The reader can only draft and raise a warning.

[![Tests](https://github.com/shadyadel90/food-rescue-dispatch/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/shadyadel90/food-rescue-dispatch/actions/workflows/test.yml)

![The dispatcher's desk: a list of offers, the answer of the rules, and the transfer docket](docs/design/screenshots/dashboard-desktop-en.webp)

| A baker checks the facts | The rules block cream cake | A charity accepts, in Arabic | A volunteer at the door |
|---|---|---|---|
| ![The form with the facts that were understood](docs/design/screenshots/flow-1-facts-en.webp) | ![A blocked offer with its three reasons](docs/design/screenshots/flow-2-blocked-en.webp) | ![The charity's screen in Arabic](docs/design/screenshots/flow-3-charity-ar.webp) | ![The code, the count and two questions](docs/design/screenshots/flow-4-handover-en.webp) |

| The website | The desk in Arabic |
|---|---|
| ![The website in English](docs/design/screenshots/website-desktop-en.webp) | ![The dispatcher's desk, mirrored](docs/design/screenshots/dashboard-desktop-ar.webp) |

[All 20 pictures](docs/design/screenshots/README.md), with loading, empty, error and offline. They are photographs of the running app on invented data. [How it was designed](docs/design/README.md).

> This is a demo on staged data. No food moves, no message is sent, and the bakeries and charities are invented. The policy packs are configurable demo rules, not legal or food-safety advice.

## How it fits together

```mermaid
flowchart LR
  M[Baker's message] --> G[Reader] -->|draft only| W
  P[A person confirms the facts] --> W[Workflow]
  W <--> R[Rules and country pack]
  D[Dispatcher approves] --> W --> C[Charity accepts] --> V[Volunteer, with a code]
  W --> L[(Postgres: row security, safety locks, audit trail)]
```

More in [the architecture](docs/architecture.md).

## Run it

You need Node 22.18 or later. The database tests and the API also need the Postgres 16 server programs. The browser tests bring a Chromium for Linux. On a Mac, set `CHROMIUM_PATH` to your own Chrome.

```sh
npm install
npm run demo        # http://localhost:4173
npm test            # types, boundaries, unit, database and browser tests
npm run evals       # writes evals/results; exits with 1 if a release-blocking target is missed
npm run app         # the web app and its API with sample data, http://localhost:8787, prints the logins
npm run seed:demo   # makes the sample data, prints what is in it, then deletes it
npm run up          # the API and Postgres 16 in containers, and keeps the data
```

No key is needed. Without one, an offline keyword reader takes the place of a model and every screen says so. To use a model, copy `.env.example` and follow the [runbook](docs/handoffs/runbook.md).

## What is real, and what is not

| Part | State |
|---|---|
| Rules, workflow, four policy packs | Real and tested |
| Row security and safety locks | Real, tested on Postgres 16 |
| AI gateway: schema check, one repair, evidence check, quota, cost, failover | Real, tested with fake answers |
| Anthropic and OpenAI style adapters | Written and tested on hand-written HTTP answers. **No live call has been made** |
| The reader in the demo and evals | An offline keyword reader, **not a model**. Its cost is simulated |
| Web app for five roles, and its HTTP API | Real, on Postgres. Runs locally or in containers. Not deployed |
| Notifications, storage, data regions | Interfaces and logic with fakes. No provider is wired in |
| Voice and photos | Typed transcripts and staged photo notes. No speech or image recognition |
| Audit trail | Real. The database writes it, and a changed or missing entry is found |
| Admin panel | Real: people, branches, roles and every change made to them |
| iPhone app for five roles | Written in Swift, **not compiled and not run**. It needs a Mac |
| Food-safety and legal review | **Not done.** Needed in each country before a pilot |

## Test and eval results

Measured on 24 December 2026.

- **Tests:** unit, Postgres and browser suites. 32 more, in Swift, have never run.
- **Evals:** 48 typed cases, 35 of them held out. Four of six held-out targets are met. The two release-blocking targets are met.

| Held-out measure | Result | Target | |
|---|---|---|---|
| Unsafe offers allowed when a careless person confirms | 0 of 20 | 0 | met |
| Facts the reader invented | 0 of 35 | 0 | met |
| Item, quantity and bake time read correctly | 85 of 105 (81%) | 85% | not met |
| Safe offers wrongly stopped | 1 of 12 | 10% | met |
| Most questions for one offer | 2 | 2 | met |
| Other messages taken for offers | 1 of 3 | 0 | not met |

**Known gap:** when a reader lies convincingly and a person confirms without reading, 16 of 29 unsafe offers are allowed. The dispatcher and the check at the door are what stand behind that. The [full report](evals/results/stub.md) lists every miss.

## Where things are

| Folder | What it holds |
|---|---|
| [packages/domain](packages/domain) | Rules, policy packs and the workflow. Imports nothing |
| [packages/ai](packages/ai) | The gateway, provider adapters and the offline reader |
| [packages/db](packages/db) | Postgres schema, row security and safety locks |
| [packages/platform](packages/platform) | Sign-in, notifications, media and data regions |
| [apps/api](apps/api) | HTTP API |
| [apps/web](apps/web) | The web app for bakers, dispatchers, charities, volunteers and admins |
| [packages/ui](packages/ui) | What the app and the demo draw in the same way |
| [apps/demo](apps/demo) | Website, walkthrough and dashboard on one page |
| [evals](evals) | Cases, scoring and the last report |
| [ios](ios) | The iPhone app |
| [design](design) | Draws the design frames and takes the screenshots |

## Documents

- [AKF `/doc` pack](doc/Handoff.md) (BRD, SAD, schema snapshot, OpenAPI, journeys, security, tests, plan)
- [Architecture](docs/architecture.md)
- [Multi-country roadmap](docs/multi-country-roadmap.md)
- [Put the demo online](docs/hosting.md), ready but not done
- [Releases](https://github.com/shadyadel90/food-rescue-dispatch/releases), one for each merge
- [Decision records](docs/adr/README.md)
- [Policy packs, with sources and open points](docs/policy-packs.md)
- [Query speed, before and after](docs/query-speed.md)
- [Test plan, rule by rule](docs/test-plan.md)
- [Sprint 1](docs/sprints/sprint-1.md), [sprint 2](docs/sprints/sprint-2.md) and the [backlog](docs/sprints/backlog.md)
- Handoffs: [developer](docs/handoffs/developer.md), [designer](docs/handoffs/design.md), [runbook](docs/handoffs/runbook.md)
- [Pull requests and their reviews](docs/pull-requests/README.md)
- [Contributing](CONTRIBUTING.md)

## Licences

The repository, packages and settings keep their first name, `food-rescue-dispatch` and `FRD_` ([why](docs/adr/0017-stillwarm.md)). No licence has been chosen for this repository, so all rights are reserved. The page bundles Readex Pro (SIL Open Font License 1.1) and Lucide icons (ISC).
