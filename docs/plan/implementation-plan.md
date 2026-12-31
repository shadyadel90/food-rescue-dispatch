# Implementation plan

Each part is a branch from `main` and one pull request. Inside a part: failing tests, the domain, the migration, the API, the web screens, the docs. Migration numbers are the next free ones today and may shift.

**Roll back, for every part:** revert the merge. Migrations only go forward, so each one keeps the old code working: new columns are empty or have a default, and no column is dropped. A wrong migration is mended by a new one. Shapes and names are in the [design](implementation-design.md).

## Part 1. Places ([ADR 0022](../adr/0022-any-source-any-destination.md))

1. `packages/domain/src`: `destinations.ts` (rank the places), then `workflow.ts` (`setDestination`, a "no" that goes on, `noAnswer`).
2. `packages/db/migrations/017_places.sql`: columns, filling them for today's people, row security, the locks.
3. `apps/api/src`: `service.ts` (the source from the person, candidates), `admin.ts`, `validate.ts`, `app.ts`, `seed.ts`, `sample.ts`.
4. `packages/ui/src`, `apps/web/src`: the destination on the docket, a picker, places in the admin panel, "people served".
5. Fixtures for the phones: `npm run ios:fixtures`, `npm run android:assets`. The apps of today must still read them.

**To undo:** areas with one destination go on as before. In an area with several, the old code takes the first one, so end the open offers there before a revert.

## Part 2. Joining ([ADR 0023](../adr/0023-people-can-ask-to-join.md))

1. `018_joining.sql`: the applicant role, applications, passes, the functions.
2. `packages/domain/src/training.ts`: cards, questions and version, in both languages.
3. `apps/api/src/join.ts` and routes. `apps/web/src/join.ts`, and the admin's list.

**To undo:** close the form by setting no area open to join. Before a revert of the code, decide the requests that wait: the old code knows no applicant. Row security still shows them nothing.

## Part 3. Arrival ([ADR 0024](../adr/0024-a-code-at-both-doors.md))

1. `rules.ts`: `arrivalReport`. `workflow.ts`: `arrive`, a fuller `receive`, `reissueArrivalCode`.
2. `019_arrival.sql`: arrival results and the lock on the receipt.
3. `service.ts`, `app.ts`, `export.ts`, totals. Web: the code for the destination, the field for the volunteer, the receipt.

**To undo:** end open runs first, and add a migration that drops the trigger `guard_arrival`, because the old code writes no arrival result. Receipts with lines stay readable.

## Part 4. Phones

1. Words and fixtures from the server first, so that both apps read one source.
2. iPhone: `Models`, `Commands`, `Steps`, then `OfferView`. Android: the core module, then `OfferScreens`.
3. One pull request for each app. No server change.

**To undo:** each app alone. The server still accepts the old way of signing.

## Part 5. Overview ([ADR 0025](../adr/0025-one-overview.md))

1. `020_overview.sql`: the right and the function. Measure it with `npm run query:speed`.
2. Routes, the overview page and the operations page.

**To undo:** take the right away.

## Part 6. Readers ([ADR 0026](../adr/0026-hide-contact-details.md))

1. `packages/ai/src/mask.ts`, called once in `gateway.ts` before everything else.
2. `021_reading_dates.sql`, and the delete in the timer's round.
3. `compose.yml` and `.env.example`. `npm run evals`, with the report committed whatever it says.

**To undo:** take the key away, and the offline reader is back. Never undo the hiding while a key is set.

## Part 7. Online ([ADR 0027](../adr/0027-one-small-place-to-run-it.md))

1. **Built.** The timer moves to `apps/api/src/timer.ts` and sleeps until the next due time.
2. **Built.** `first.ts`: first organisation, area and admin. `023_practice.sql` and `practice.ts`.
3. **Built.** `scripts/backup.ts`, `scripts/restore-check.ts`, `scripts/load.ts`, and `024_backup.sql`. `render.yaml`, with no secret in it.
4. **Built.** [The runbook](../handoffs/runbook.md#put-it-online). Next, the owner makes the accounts.

**To undo:** stop the service. The database stays.

## Part 8. Notes ([ADR 0028](../adr/0028-notes-wait-in-the-database.md))

1. Built: `022_notes.sql` on the table that exists. Triggers write the rows, inside the save.
2. Built: the inbox routes and the web page.
3. Built: `025_web_push.sql`, the sender and the service worker, behind keys. Next, the owner makes a key when the service is online.

**To undo:** remove the push keys, and only the inbox is left.
