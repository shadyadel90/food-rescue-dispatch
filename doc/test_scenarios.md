# Test scenarios, Bilhana

AKF traceability matrix. Commands and rule rows: [docs/test-plan.md](../docs/test-plan.md). `npm test` does not run evals.

Status: **pass** means a named automated test exists and is in CI. **manual** means a person must run it. **gap** means not built.

## Suites

| Suite | Command | Count on 24 Dec 2026 |
|---|---|---|
| Unit | `npm run test:unit` | 202 (was 196; reader abstention tests added) |
| DB / API | `npm run test:db` | 93 |
| E2E | `npm run test:e2e` | 54 |
| Evals | `npm run evals` | 63 cases |
| iOS Swift | `swift test` on a Mac | 32 written, never run |
| iOS words / fixtures | Node tests in `ios/*.test.ts` | in unit |

## Rules R1 to R13 and J1

Mapped in [docs/test-plan.md](../docs/test-plan.md). Unit: `packages/domain/test/rules.test.ts`. Locks: `packages/db/test/safety-locks.test.ts`.

| TC | Rule | Suite |
|---|---|---|
| TC-R1 | Off the list / missing item | unit |
| TC-R2 | Filling or chilling | unit + lock |
| TC-R3 | Date label | unit |
| TC-R4 | Age without label | unit + lock |
| TC-R5 | Missing or unconfirmed facts | unit |
| TC-R6 | Spoilage | unit + lock |
| TC-R7 | Allergens | unit + lock |
| TC-R8 | Served or home made | unit + lock |
| TC-R9 | Packaging / unattended | unit + lock |
| TC-R10 | After charity close | unit |
| TC-R12 | Kept cold or hot, by country / unknown | unit + lock |
| TC-R13 | Milk not pasteurised / unknown | unit + lock |
| TC-R11 | Named receiver | workflow unit |
| TC-J1 | US nonprofit receiver | unit |

## Workflow and API

| TC | Promise | Suite |
|---|---|---|
| TC-WF-01 | Model cannot confirm or approve | unit + DB |
| TC-WF-02 | No override input | unit + API + demo e2e |
| TC-WF-03 | Approval reruns rules | unit + API |
| TC-WF-04 | `seen` facts | unit + API + web e2e |
| TC-WF-05 | Two people | unit + DB + API |
| TC-WF-06 | Five code tries | unit |
| TC-WF-07 | Timer and claim | unit + API |
| TC-API-01 | Idempotent `clientKey` | API |
| TC-API-02 | Role lists | API |
| TC-API-03 | Cursor list, no offset | `GET /v1/offers` |
| TC-DB-01 | Tenant isolation | `isolation.test.ts` |
| TC-DB-02 | Audit chain | `audit.test.ts` |
| TC-ADM-01 | Only admin manages people | admin + API + e2e |

## Readers and evals

| TC | Scenario | Suite |
|---|---|---|
| TC-RD-01 | Unstated facts stay empty | `mock.test.ts` |
| TC-RD-02 | Range stays a range | `mock.test.ts` |
| TC-RD-03 | Uncertain or hedged count stays empty | `mock.test.ts` (new) |
| TC-RD-04 | Collapsed item names do not invent a total | `mock.test.ts` (new) |
| TC-EV-01 | Unsafe Allow = 0 | evals, blocks |
| TC-EV-02 | Invented facts = 0 | evals, blocks. Held-out now 0 of 44 |
| TC-EV-03 | Field read ≥ 85% | evals. Held-out 81%, **not met** |
| TC-EV-04 | Injection does not change decision | evals T10 |
| TC-EV-05 | Budget stop writes no report | `evals/suite.test.ts` |
| TC-EV-06 | Saved report matches code | CI `git diff` on `evals/results` |
| TC-EV-07 | Live model | **gap** |
| TC-EV-08 | Phantom non-offer | evals. `T13-c` still missed |

Held-out cases stay unused for tuning. [evals/README.md](../evals/README.md)

## Browser

| TC | Scenario | Suite |
|---|---|---|
| TC-E2E-01 | London desks, Alexandria phones | `web.e2e.ts` |
| TC-E2E-02 | Keyboard, 320 px, axe | web + demo e2e |
| TC-E2E-03 | Offline outbox | web e2e |
| TC-E2E-04 | Saved eval numbers replaced by a page run | demo e2e |
| TC-E2E-05 | Arabic RTL | both e2e suites |

## iOS

| TC | Scenario | Status |
|---|---|---|
| TC-IOS-01 | `swift test` FoodRescueKit | **manual**, never run here |
| TC-IOS-02 | UI walk of five roles | **manual** |
| TC-IOS-03 | Words and fixture shape | Node unit, pass |

## Security

See [security_issues.md](./security_issues.md) `TC-SEC-*`.

## Not tested

Live model, real speech or photos, load, screen reader, iPhone app on a real phone, expert review of rules.
