# Bilhana (بالهنا)

**Good food reaches a table, and a person signs off.** Bilhana moves surplus food from bakeries, kitchens and grocers to charities. A donor writes one everyday message, in Arabic or English. Fixed rules check it, and people decide every step.

[Live demo](https://stillwarm-demo.lessons-brain.workers.dev/) · [How to run it](#run-it) · [What is not real yet](#what-is-not-real-yet)

[![Tests](https://github.com/shadyadel90/food-rescue-dispatch/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/shadyadel90/food-rescue-dispatch/actions/workflows/test.yml)

![Three phone screens: the kitchen answers one question, the dispatcher sees that every check passed, and a volunteer gets one trip](docs/showcase/hero.webp)

*The new iPhone design. It is not in the code yet. Every name and amount is invented.*

[Watch the design in 24 seconds](docs/showcase/tour.mp4), with quiet music.

> This is a demo on staged data. No food moves, no message is sent, and the donors and charities are invented. The policy packs are configurable demo rules, not legal or food-safety advice.

## The problem

A kitchen has forty meals left at closing time and a charity could use them tonight. Someone has to know what it is, when it was made, how it was kept, what is in it and who can carry it. In a chat, those facts get lost, and nobody can say later who approved what.

## The idea

A message becomes a draft, a person confirms the facts, and fixed rules answer Allow, Hold or Block. Then a dispatcher approves, a charity accepts, and a volunteer carries it against a four digit code.

**No setting, role or request lets anyone skip the rules.** The reader can only draft and raise a warning.

## Each food has its own questions

Bread is safe for other reasons than soup is. So the rules, and the questions, go by the kind of food.

| Food | What has to be known besides the item, the amount and the allergens |
|---|---|
| Baked goods | When it was baked, no filling, nothing that needs a fridge |
| Cooked meals, rice, soup | When it was cooked, and whether it was kept hot or cold, at what temperature |
| Fruit and vegetables | No mould and no damage |
| Cut fruit and vegetables | Kept in a fridge, at what temperature |
| Milk, yogurt, cheese | Pasteurised, sealed, in a fridge, and the date on the label |
| Tins and dry packets | Sealed, and the date on the label |

A fact that is missing, or that someone is not sure of, holds the offer for a person. Each number has an official source in [the policy packs](docs/policy-packs.md). Filled pastries and cream cakes are still not taken.

## The screens

| It reads the message | A missing answer holds it | The charity picks an amount | A code at the door |
|---|---|---|---|
| ![Reading the kitchen's message](docs/showcase/reading.webp) | ![The offer is on hold until the kitchen answers one question](docs/showcase/hold.webp) | ![The charity chooses how many portions to take](docs/showcase/amount.webp) | ![A four digit handover code](docs/showcase/code.webp) |
| Then asks only what is missing. | "Not sure" never counts as yes. | They take what they can use. | Four digits hand the food over. |

The dispatcher's desk as it runs today:

![The dispatcher's desk: a list of offers, the answer of the rules, and the card of one offer](docs/design/screenshots/dashboard-desktop-en.webp)

[All the pictures](docs/design/screenshots/README.md) of the running app, with loading, empty, error and offline, and [how it was designed](docs/design/README.md).

## The motion

<table><tr><td><img src="docs/showcase/motion.gif" width="260" alt="The kitchen answers that the soup stayed hot, then the offer opens with an approve button"></td><td>

**One question, then the button.**

1. It asks one thing: has the soup stayed hot?
2. Someone in the kitchen answers yes.
3. The offer opens with every check passed, ready to approve.

The motion explains the rule: nobody can approve before the answer is in.

</td></tr></table>

## Under the hood

- The reader writes to a draft that the rules never read. Only facts a person confirmed reach them.
- One workflow table says who may do what, and when. Approval runs the rules again at the current time.
- PostgreSQL refuses the handover without an Allow and an approval for the same facts, and its audit trail shows a changed or missing entry.
- A value whose quoted evidence is not in the message is removed before anyone sees it.

### How it fits together

```mermaid
flowchart LR
  M[Donor's message] --> G[Reader] -->|draft only| W
  P[A person confirms the facts] --> W[Workflow]
  W <--> R[Rules and country pack]
  D[Dispatcher approves] --> W --> C[Charity accepts] --> V[Volunteer, with a code]
  W --> L[(Postgres: row security, safety locks, audit trail)]
```

More in [the architecture](docs/architecture.md).

## Checks

| On 44 cases the reader had not seen | Result | Target | |
|---|---|---|---|
| Unsafe offers allowed when a careless person confirms | 0 of 26 | 0 | met |
| Facts the reader invented | 0 of 44 | 0 | met |
| Safe offers wrongly stopped | 1 of 15 | 10% | met |
| Item, quantity and time made read correctly | 84.8% | 85% | not met |

Measured on 25 December 2026 with an offline keyword reader, not a language model. Four of six targets are met. [Every result](docs/status.md#test-and-eval-results).

## What is not real yet

- The live demo is one page with staged data. The full app has only run locally or in containers.
- When a reader lies convincingly and a person confirms without reading, 23 of 37 unsafe offers get through the rules. The dispatcher and the check at the door stand behind that.
- No food-safety or legal expert has reviewed the rules, and no language model has been called.
- The iPhone app builds and passes its walk through the five roles on a simulator, not yet on a real iPhone. It still has its earlier look and name, and it cannot ask for a temperature or whether milk is pasteurised. Such an offer waits until someone answers on the web.

[Part by part](docs/status.md#what-is-real-and-what-is-not)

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

## Where things are

| Folder | What it holds |
|---|---|
| [packages/domain](packages/domain) | Rules, policy packs and the workflow. Imports nothing |
| [packages/ai](packages/ai) | The gateway, provider adapters and the offline reader |
| [packages/db](packages/db) | Postgres schema, row security and safety locks |
| [packages/platform](packages/platform) | Sign-in, notifications, media and data regions |
| [apps/api](apps/api) | HTTP API |
| [apps/web](apps/web) | The web app for donors, dispatchers, charities, volunteers and admins |
| [packages/ui](packages/ui) | What the app and the demo draw in the same way |
| [apps/demo](apps/demo) | Website, walkthrough and dashboard on one page |
| [evals](evals) | Cases, scoring and the last report |
| [ios](ios) | The iPhone app |
| [design](design) | Draws the design frames and takes the screenshots |

## Documents

- [AKF `/doc` pack](doc/Handoff.md) (BRD, SAD, schema snapshot, OpenAPI, journeys, security, tests, plan)
- [What is real and what was measured](docs/status.md)
- [Architecture](docs/architecture.md)
- [Multi-country roadmap](docs/multi-country-roadmap.md)
- [Put the demo online](docs/hosting.md)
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

The repository, packages and settings keep their first name, `food-rescue-dispatch` and `FRD_` ([why](docs/adr/0022-bilhana.md)). No licence has been chosen for this repository, so all rights are reserved. The page bundles Readex Pro (SIL Open Font License 1.1) and Lucide icons (ISC).
