# Implementation plan — Stillwarm

Phased path from demo packs to a verified multi-region rollout. No calendar estimates. Nothing here is deployed.

## Execution protocol

1. Read [Handoff.md](./Handoff.md), [SAD.md](./SAD.md), [security_issues.md](./security_issues.md), [test_scenarios.md](./test_scenarios.md), and the ADR named by the change.
2. Pre-flight: tables, routes, screens, guardrails, TC ids.
3. Done means the named tests pass and evals are re-run if the reader, prompt or schema changed.
4. Do not edit files owned by open UI PR #39 unless that PR has landed: `packages/ui/src/styles.css`, `packages/ui/src/docket.ts`, `packages/ui/src/facts.ts`, `apps/demo/index.html`, `apps/demo/src/{desk,home,pages,trace,workspace}.ts`, `apps/web/src/web.css`.

## Phase 0 — Demo that tells the truth (current)

Already built: rules, four demo packs, RLS, WORM audit, web app, demo page, evals.

This branch:

- Offline reader abstains instead of inventing a quantity.
- Canonical `/doc` pack.
- [docs/multi-country-roadmap.md](../docs/multi-country-roadmap.md).

Exit: `npm test` green. `npm run evals` meets blocking targets. Remaining eval misses reported honestly.

## Phase 1 — Reader a person can trust

From [docs/sprints/backlog.md](../docs/sprints/backlog.md):

- Run evals with a live model. Commit a `live-` report.
- Held-out field read still needs 85%. A keyword reader may not get there.
- Make careless confirming harder.
- Add 20 new held-out cases, including native Egyptian Arabic.

Do not tune on held-out cases. If a hold-out miss is used to change the reader, move that case to `dev` and write a replacement. [CONTRIBUTING.md](../CONTRIBUTING.md)

## Phase 2 — Phone and account hardening

- Compile and run the iPhone app on a Mac.
- Session refresh.
- Finish admin: close branch, change login, move offers, remove personal details.
- Admin second factor.
- Move in-memory limits and queues to durable storage.

## Phase 3 — One country pilot

- Expert signs one pack. Status leaves `CONFIGURABLE_DEMO_POLICY` only then.
- Test with five people, including a baker and a screen-reader user.
- Privacy review and delete dates.
- Named on-call. Backups and monitoring.
- Germany notice and check owner, if the pilot is Berlin.
- Texas label print only after official statute check.

## Phase 4 — Multi-region

- Deploy one API + Postgres per residency label (`me-central`, `eu-central`, `us-east`).
- Wire notification and media providers inside the same label.
- Add a country only with profile, pack, strings, evals, and local sign-off.
- GCC, APAC, LatAm and Sub-Saharan Africa packs stay drafts until then. [docs/multi-country-roadmap.md](../docs/multi-country-roadmap.md)

## Out of plan

Payments, public offer listing, chilled food, any rule override.
