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

Every part is in. The last one was the iPhone half of part 4, which only GitHub's Mac can compile, so look at its run first. Read [its design](implementation-design.md#part-4). The words for the arrival are in `packages/ui/src/arrival-words.ts`. Both phones take them through `ios/words.ts`, and Android adds its own in `android/node/build.ts`.

Things that are easy to miss:
- `rule_results` is saved in a transaction of its own, so a version can be taken although the offer never reached it.
- `guard_offer` and `audit_admin` were replaced in `017`, `audit_keep` in `019`, and `guard_rule_result` in `015`. Start from the newest copy. `own_side` was replaced in `018`.
- Row security on `offers` asks who `app.user_id` is. A made-up id sees nothing, so a test needs a real row in `people`.
- What row security reads on `offers` has to stay in the index `offers_newest`, or the totals get slow.
- `overview_counts` in `020` repeats the closed states and reads `offers_newest` without opening the table. A new status needs a new copy of it, and `speed.test.ts` compares the two.
- `audit_keep` drops every field that it does not list. The newest list is in `019`.
- A new table needs the policy `not_applicant` of `018`. The test in `joining.test.ts` walks every table that the API may read, and fails without it.
- A new table that hangs on an offer needs the policy `own_offer` of `019`. For `offer_events` it holds for writing too, so a move writes its history before it hands the offer to another place.
- The owner may be held by row security ([ADR 0027](../adr/0027-one-small-place-to-run-it.md)). A function that runs as the owner, or a migration that changes rows, needs a policy `owner_*` as in `023` for each table and act. Without one it finds nothing and says nothing. Test it with `freshDb({ plain: true })`.
- A new table with row security needs `owner_reads` too, or no backup can be made. `backup.test.ts` fails without it.
- `audit_append` was replaced in `023`, and `join_areas` too.
- Whatever makes an offer due at a new time has to go through `#run` or `submit`, which tell the timer.
- `most_minutes_out` in `019` repeats the official minutes of the packs, as `clears_by_rule` in `015` does. A changed number needs a new migration.
- A client from before signs with no time and no lines. Keep accepting that until both phone apps have changed.
- Everything below the first line of `extract` in the gateway sees the hidden text only. A new reader or a new use of the message belongs below it.
- A new column with what a person wrote needs a date to be deleted, as `extractions` has since `021`.
- `leave_notes` in `022` decides who hears of a step, by the state that the offer moves to. A new state or a new kind of note needs a new copy of it, and words in `apps/web/src/inbox-words.ts`.
- A new way to write a note has to call `noted()` in `app.ts`, or its push waits for the next one. A new kind needs nothing in the worker, which takes its words from `inbox-words.ts`.
- Web push needs `FRD_PUSH_KEY` and `FRD_PUSH_CONTACT` ([.env.example](../../.env.example)). They are not in `render.yaml`, so they are typed at the host.
- A changed training card needs a new version. A waiting volunteer then passes again before approval.
- A new reason for refusing food or ending a run also goes in `Steps.kt` of the Android app and `Steps.swift` of the iPhone app, and a test compares each with the server.

## Waiting for the owner

- Accounts at Render and Neon. [The steps](../handoffs/runbook.md#put-it-online) ([ADR 0027](../adr/0027-one-small-place-to-run-it.md)).
- A key for a live reader, or a computer that can run a local one, if one is wanted. The steps are in the [runbook](../handoffs/runbook.md#use-a-real-model) ([ADR 0026](../adr/0026-hide-contact-details.md)).
- An expert for the food rules and the training cards ([ADR 0023](../adr/0023-people-can-ask-to-join.md)).
- A real place that wants to try.
- Store accounts, when the apps go to the stores.

Security work is tracked separately.
