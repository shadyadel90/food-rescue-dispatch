# Business requirements — Stillwarm

Stillwarm moves surplus food from a bakery, shop or kitchen to a charity. A baker writes in everyday Arabic or English. A reader drafts facts. A person confirms them. Fixed rules answer Allow, Hold or Block. A dispatcher approves, a charity accepts, and a volunteer carries the food against a four-digit code.

This file is the AKF business view. The running product notes stay in [README.md](../README.md) and [docs/architecture.md](../docs/architecture.md). **This is a demo on invented data. No food moves. Packs are not legal or food-safety advice.**

## Problem

Bakeries close with unsold bread. Charities need food that is still safe to hand on. Phone chains lose the facts that matter: what it is, how many, when it was baked, whether it was wrapped, and who received it.

## Who it is for

| Role | Need |
|---|---|
| Donor (baker) | Send one message, check the draft, confirm facts |
| Dispatcher | See Hold and Block reasons, approve only what the rules allow |
| Charity | Accept or refuse, knowing age and allergens |
| Volunteer | Take one run, prove handover with a code |
| Admin | Add people and branches inside one area |

## Outcomes

1. No setting, role or request skips a rule.
2. A model or the offline reader may only draft and raise a warning.
3. Unsafe offers do not reach Allow when a truthful person corrects the draft.
4. Every tenant row is scoped by tenant, region and country.
5. Decisions stay in an append-only audit chain.

## In scope today

- Four demo packs: Egypt, European Union, United Kingdom, United States. See [docs/policy-packs.md](../docs/policy-packs.md).
- Web app and HTTP API on Postgres, local or containers. Nothing is deployed.
- One-page public demo. The iPhone and Android apps are built in CI and run on a simulator and an emulator, not on a real phone.
- Arabic and English. Offline keyword reader when no model key is set.

## Out of scope

Payments, a public listing of offers, a second temperature reading at the pickup, and any override of a rule. Live speech, live photos, live message providers, and a live model run.

## Regulatory stance

Every pack is marked `CONFIGURABLE_DEMO_POLICY`. A qualified person in each country must approve a pack before real food moves. Open jurisdiction notes: [docs/country-notes.md](../docs/country-notes.md). Planned packs: [docs/multi-country-roadmap.md](../docs/multi-country-roadmap.md).

Egypt has no confirmed donated-bakery time limit; 24 hours is a demo assumption. A reported food-waste bill is not in force.

## Success measures

Release-blocking evals: zero unsafe Allow with a careless confirmer, and zero invented safety facts. See [evals/results/stub.md](../evals/results/stub.md). A live model has not been measured.

## Related

- Journeys: [user_journeys.md](./user_journeys.md)
- Architecture: [SAD.md](./SAD.md)
- Plan: [implementation_plan.md](./implementation_plan.md)
