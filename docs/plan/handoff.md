# Handoff

## Commands

```sh
npm install
npm run typecheck && npm run test:unit   # quick
npm test                                 # everything, needs the Postgres 16 programs
npm run app                              # the web app with sample data, prints the logins
npm run evals                            # after any change to a reader
npm run query:speed                      # after any change to a list or total
npm run ios:fixtures                     # after any change to an offer
npm run android:assets
```

## Where things are

| Looking for | Place |
|---|---|
| Path of an offer | `packages/domain/src/workflow.ts` |
| Limits for each country | `packages/domain/src/packs/` |
| Locks and row security | `packages/db/migrations/`, listed in [its README](../../packages/db/README.md) |
| Saving a move | `#run` in `apps/api/src/service.ts` |
| Routes | `apps/api/src/app.ts`, listed in [its README](../../apps/api/README.md) |
| Screens | `apps/web/src/`, `packages/ui/src/` |
| Running and mending it | [runbook](../handoffs/runbook.md) |

## Before you merge a part

- Every check is green, also `phone.yml` and `android.yml` when an offer's shape changed.
- An area with one source and one destination still works ([ADR 0022](../adr/0022-any-source-any-destination.md)).
- A new move is in the workflow, in Postgres and in the history.
- New words exist in both languages.
- No real name, address, number or key is in the change.
- [implementation.md](implementation.md) and [progress](../progress.md) say what landed.

## Where to start

Part 3. Read ADR 0024, then [its design](implementation-design.md#part-3).

Things that are easy to miss:
- `rule_results` is saved in a transaction of its own, so a version can be taken although the offer never reached it.
- `guard_offer`, `audit_keep` and `audit_admin` were replaced in `017`, and `guard_rule_result` in `015`. Start from the newest copy. `own_side` was replaced in `018`.
- Row security on `offers` asks who `app.user_id` is. A made-up id sees nothing, so a test needs a real row in `people`.
- What row security reads on `offers` has to stay in the index `offers_newest`, or the totals get slow.
- `audit_keep` drops every field that it does not list. The newest list is in `017`.
- A new table needs the policy `not_applicant` of `018`. The test in `joining.test.ts` walks every table that the API may read, and fails without it.
- A changed training card needs a new version. A waiting volunteer then passes again before approval.
- A new role, status or field reaches the phones only with part 4.

## Waiting for the owner

- Accounts at Render and Neon ([ADR 0027](../adr/0027-one-small-place-to-run-it.md)).
- A key for a live reader, if one is wanted ([ADR 0026](../adr/0026-hide-contact-details.md)).
- An expert for the food rules and the training cards ([ADR 0023](../adr/0023-people-can-ask-to-join.md)).
- A real place that wants to try.
- Store accounts, when the apps go to the stores.

Security work is tracked separately.
