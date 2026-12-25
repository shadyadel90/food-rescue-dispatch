# Live handoff — Stillwarm

Date: 24 December 2026.

## Where the code is

| Ref | What |
|---|---|
| `main` | `ab3f460` Merge pull request #37 |
| Open PR [#38](https://github.com/shadyadel90/food-rescue-dispatch/pull/38) | Demo preview `build` script. Branch `cursor/stillwarm-demo-preview-4f25` |
| Open PR [#39](https://github.com/shadyadel90/food-rescue-dispatch/pull/39) | Paper-and-ink UI polish. Do not mix those CSS/UI files into this work |
| This branch | `cursor/stillwarm-akf-evals-doc-b3bd` — eval abstention, `/doc` pack, multi-country roadmap |

Start: [README.md](../README.md), [docs/handoffs/developer.md](../docs/handoffs/developer.md), [docs/architecture.md](../docs/architecture.md).

## AKF `/doc` inventory

| File | Role |
|---|---|
| [BRD.md](./BRD.md) | Business requirements |
| [SAD.md](./SAD.md) | Architecture, ADR links, residency blueprint |
| [SCHEMA.sql](./SCHEMA.sql) | Read-only snapshot of migrations 001–014 |
| [API.yaml](./API.yaml) | OpenAPI 3.1 for actual `/v1` routes |
| [design_system.md](./design_system.md) | Tokens, pencil/ink, RTL `<bdi>`, PR #39 pointer |
| [user_journeys.md](./user_journeys.md) | Role journeys to API |
| [security_issues.md](./security_issues.md) | Draft vs confirmed, evals, TC-SEC |
| [test_scenarios.md](./test_scenarios.md) | TC matrix |
| [implementation_plan.md](./implementation_plan.md) | Phases |
| [Handoff.md](./Handoff.md) | This file |

Existing `docs/` files stay canonical for ADRs, handoffs, packs and country notes. `/doc` links to them.

## Eval state on this branch

Before (committed on `main`): held-out invented **5 of 35**, blocks release. Field read **80 of 105 (76%)**.

After: held-out invented **0 of 35**. Field read **85 of 105 (81%)**, still under 85%. Phantom **1 of 3**. Blocking targets met. `npm run evals` exits 0.

The reader still is not a model. Live evals have not been run.

## Isolation

PR #39 owns UI polish files listed in the implementation plan. This branch does not edit them.

## Still needs a person

- Expert pack approval in each country.
- Live model measurement.
- iPhone compile on a Mac.
- Privacy review, backups, monitoring, on-call.
- Merge or close PR #38 and PR #39.
- Germany charity notice and check owner.
- Texas official statute text and any label print.
- EU states other than the Berlin notes.

## How to verify

```sh
npm test
npm run evals
```

CI also checks the committed eval report, ignoring only the run timestamp.
