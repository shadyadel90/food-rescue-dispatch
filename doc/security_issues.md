# Security issues and guardrails — Stillwarm

This is the AKF security view. It maps real controls and real gaps. It is not a penetration-test report.

Demo data only. No real baker, charity or volunteer PII belongs in this repository.

## AI draft versus confirmed facts

| Boundary | Where |
|---|---|
| Reader writes `draftLines` only | `packages/domain/src/workflow.ts` |
| Rules read `lines` after a person confirms | `packages/domain/src/rules.ts` |
| Model actor cannot confirm, approve or dispatch | workflow permit table |
| Postgres refuses dispatch without Allow and approval for the same facts | `packages/db/migrations/003_safety_locks.sql` |
| Evidence not in the message is dropped | `packages/ai/src/evidence.ts` |
| Hidden instructions are flagged, not followed | `packages/ai/src/injection.ts`, eval T10 |

A careless person can still confirm a wrong draft. That is a known gap. Dispatcher review and the door check sit behind it.

## Offline eval findings (24 December 2026)

Reader: offline keyword stub, not a model.

| Measure | Before | After conservative abstention |
|---|---|---|
| Held-out invented facts | 5 of 35, blocked release | 0 of 35 |
| Held-out field read | 80 of 105 (76%) | 85 of 105 (81%), still under 85% |
| Phantom offers | 1 of 3 | 1 of 3 (`T13-c`) |
| Unsafe Allow, careless confirmer | 0 of 20 | 0 of 20 |
| Dishonest reader + careless person | 16 of 29 Allow | unchanged known gap |

The reader used to quote a real number that was not a definite count (range, hedge, or two names collapsed to one item). The fix is general abstention: leave quantity `null` unless one definite count is stated. Held-out messages were not copied into the reader. New unit tests use different wording.

A live model has never been called.

## Demo-policy caveats

All packs are `CONFIGURABLE_DEMO_POLICY`. [docs/policy-packs.md](../docs/policy-packs.md). Country notes changed no rule. [docs/country-notes.md](../docs/country-notes.md). Roadmap packs must stay labelled the same way. [docs/multi-country-roadmap.md](../docs/multi-country-roadmap.md).

## Auth and session

- Password hash with the platform hasher. Sign-in failures do not reveal whether the branch or login was wrong.
- Ten misses, then 15 minutes. Counter is in memory per process.
- Bearer token, 8 hours, no refresh. Role and branch re-read on every request.
- Closed account or new password ends sessions (`session_no`).
- First login can force a password change.
- Admin has one password and no second factor.

Tokens are not stored by the API in `localStorage`. The web app keeps UI state; session handling is in `apps/web`.

## Database

- `ENABLE` + `FORCE ROW LEVEL SECURITY` on tenant tables. [SCHEMA.sql](./SCHEMA.sql), migration 004.
- WORM triggers on rule results, approvals, offer events, audit log.
- Hash-chained `audit_log` / `audit_heads`. `audit_keep` allow-lists delta keys.
- App login cannot insert rule results.
- Two-person approval. [ADR 0013](../docs/adr/0013-two-people-and-a-timer.md)

## API hygiene

- JSON body cap 100_000 bytes.
- Unknown command fields refused. No override.
- `seen` required for judgements.
- CSV export is formula-safe.
- Logs: trace id, route pattern, no message, name, phone or token. `packages/platform` log tests.
- CSP on the web app and demo headers.

## OWASP-style TC-SEC map

| ID | Topic | Status |
|---|---|---|
| TC-SEC-AUTH-01 | Sign-in does not leak which field failed | Tested in API tests |
| TC-SEC-AUTH-02 | Closed account cannot finish a request | `api.test.ts` |
| TC-SEC-AUTH-03 | Admin second factor | **Open** |
| TC-SEC-IAM-01 | Row security isolates tenants | `isolation.test.ts` |
| TC-SEC-IAM-02 | Role cannot call another role's route | `api.test.ts` |
| TC-SEC-AUD-01 | Audit UPDATE/DELETE blocked | `audit.test.ts` |
| TC-SEC-AUD-02 | Broken chain detected | `audit-check` |
| TC-SEC-AUD-03 | Cursor pagination on offer lists | `GET /v1/offers?before=` |
| TC-SEC-AUD-04 | Tenant-wide audit search with cursor | **Not built.** Offer audit is per offer |
| TC-SEC-AI-01 | Prompt injection in message or photo note | gateway + eval T10 |
| TC-SEC-AI-02 | Invented evidence dropped | `dropUnsupported` |
| TC-SEC-AI-03 | Invented facts on held-out evals | 0 of 35 after abstention |
| TC-SEC-AI-04 | Live model ZDR / PII tokenization | **No live call** |
| TC-SEC-AI-05 | Daily quota race | gateway and API tests |
| TC-SEC-SOD-01 | No self-approval | workflow, locks, API |
| TC-SEC-SOD-02 | `seen` facts version | ADR 0020 |
| TC-SEC-INJ-01 | XSS: escaped UI text | browser tests |
| TC-SEC-CSV-01 | Spreadsheet formula | `csv.test.ts` |

## Other open items

- Limits and queues in `packages/platform` live in memory.
- No deployment, backups, or monitoring.
- The iPhone app has run on a simulated iPhone only.
- Privacy review not done.
- Admin log is `LIMIT 50`, newest first, not a full cursor API.

## Human sign-off still required

Food-safety expert per pack. Live model eval. Privacy review. Pilot on-call. Texas statute from an official source before any label print. Germany check-owner and charity notice.
