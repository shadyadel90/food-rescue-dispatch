# Tests

All data is made up. Commands are in the [handoff](handoff.md), and the rule by rule table is the [test plan](../test-plan.md).

## Covered today

| What | Where |
|---|---|
| Rules, foods and reviews | `packages/domain/test/rules.test.ts`, `food.test.ts` |
| States, two people, code tries, timer | `packages/domain/test/workflow.test.ts` |
| Locks, scopes, audit chain, admin | `packages/db/test/*.test.ts` |
| Many places: the order, a pick, a "no", no answer, who sees what, people served | `packages/domain/test/destinations.test.ts`, `packages/db/test/places.test.ts`, `apps/api/test/places.test.ts` |
| Joining: what an applicant cannot see, the quiz, who approves, the tries | `packages/db/test/joining.test.ts`, `apps/api/test/join.test.ts`, `packages/domain/test/training.test.ts` |
| Arrival: the minutes, late food beside bread, the second code, a stated time, a receipt for each line | `packages/domain/test/arrival.test.ts`, `packages/db/test/arrival.test.ts`, `apps/api/test/arrival.test.ts` |
| Who reads the history, results, approvals, readings and trail of an offer | `packages/db/test/arrival.test.ts` |
| The overview: who may, the sums, practice areas, days of each city, taking over an account. The page of one area: who has the food, names, what is late | `packages/db/test/overview.test.ts`, `apps/api/test/overview.test.ts` |
| Notes: who hears of each step, tried twice, a save that fails, only one's own, 30 days | `packages/db/test/notes.test.ts`, `apps/api/test/notes.test.ts` |
| Whole path, roles, broken saves, caps | `apps/api/test/api.test.ts` |
| Reader, evidence, hidden orders | `packages/ai/test/*.test.ts`, `evals/` |
| Screens, keyboard, right to left, offline | `apps/web/e2e/web.e2e.ts` |
| Phones | `ios/`, `android/`, on a simulator and an emulator in CI |

## New cases

**Part 1** ([ADR 0022](../adr/0022-any-source-any-destination.md)). All eight are built.
1. The nearest place is closed on arrival, the next does not accept milk: the third is proposed.
2. The dispatcher picks another place after an approval was possible: new version, no approval, rules run again.
3. A "no": the offer is with the dispatcher and the next place is filled in. The last "no" ends it.
4. No answer in time does the same once, also when two timers run. With one destination it waits until the window ends.
5. A person of place A cannot list, open or move an offer of place B, by the API or straight in Postgres with their scope.
6. Postgres refuses a new destination under an old version, and an approval for another place.
7. The old sample area and the phone fixtures pass unchanged.
8. "People served" takes a number and no text.

**Part 2** ([ADR 0023](../adr/0023-people-can-ask-to-join.md)). All four are built.
1. An applicant gets nothing from every other route and table.
2. No pass, no approval, in the API and in Postgres. An admin of another area cannot approve.
3. The form takes no role and no closed area. Tries together cannot pass the limit.
4. A taken login gives an answer that names nobody.

**Part 3** ([ADR 0024](../adr/0024-a-code-at-both-doors.md)). All eight are built.
1. US pack, sandwiches at 4°C: 59 minutes pass, 60 do not. The donor's 30 minutes plus 31 on the way do not. UK soup: 239 pass, 240 do not.
2. Bread and late soup together: bread is received, soup is refused, totals count the bread.
3. In time and signed three hours later: received. A stated time before the pickup or after now is refused and nothing is saved.
4. Five wrong codes lock, and a new code works. The pickup code does not open the arrival.
5. Only the destination sees the code. The volunteer never does.
6. `RECEIVED` written straight into Postgres with a late line is refused.
7. The clock change in autumn adds and loses no hour.
8. An app from before signs with no time: judged at that moment.

**Part 4.** Android is built: the steps, commands and forms in `android/core/src/test/kotlin/CoreTest.kt`, the sample in `android/node/sample.test.ts`, and both walks of `RunTest.kt` with the arrival code and the receipt, in English. Left for Android: a whole walk in Arabic, large text and a screen reader on a real phone. The iPhone app is written, and only GitHub's Mac runs these: the steps and commands in `OfferTests.swift`, the notes, an unknown role and a late time in `AppModelTests.swift`, both walks of `StillwarmUITests.swift` with the arrival code and a receipt with one piece less, in English and Arabic, and `testAuditOfTheSecondDoor` for the new pages of the destination. Left for the iPhone: a walk through practice and through an unsigned run, and a real phone.

**Part 5** ([ADR 0025](../adr/0025-one-overview.md)). All five are built.
1. Two countries add up to the sum of their areas. Practice areas are not in it.
2. No right, no row. An admin cannot give the right. Another organisation is never counted.
3. The answer has the fixed columns only.
4. An admin who sets the password of an overseer ends the right.
5. An area sees who has its food, and a person of another area, organisation or country finds nothing of it.

**Part 6** ([ADR 0026](../adr/0026-hide-contact-details.md)). All four are built, the first two in `packages/ai/test/mask.test.ts`.
1. Made-up numbers in both kinds of digits, with spaces and dashes, never reach a fake provider.
2. "12 boxes at 7:30, 4°C, use by 28/12/2026" stays as it is.
3. A reading older than 30 days is gone, and the offer still opens.
4. The evals are run again and the report is committed.

**Part 7** ([ADR 0027](../adr/0027-one-small-place-to-run-it.md)). All are built. 1 to 4 are in `apps/api/test/timer.test.ts` and `apps/api/test/practice.test.ts`, 5 in `packages/db/test/backup.test.ts` and `scripts/sealed-file.test.ts`, 6 in `apps/api/test/load.test.ts`. 1 to 5 run on a database whose owner is an ordinary login.
1. Nothing due: no query for an hour, with a made-up clock. Three overdue at the start: all moved.
2. Setting it up twice makes one organisation.
3. One person finishes a run as volunteer, as source and as destination.
4. A made-up dispatcher cannot approve what the rules hold.
   Also: a save is heard in the middle of a round, practice and real never meet, and the owner's own rights stay small.
5. A backup is restored, the chain is whole, and a changed entry or another chain is found.
   Also: every table has the rows that a superuser counts, a table that hides rows stops the backup, and a wrong key, a cut, a changed byte and another order each fail and leave no database behind.
6. The load check, with its numbers written down.

**Part 8** ([ADR 0028](../adr/0028-notes-wait-in-the-database.md)). All built.
1. Each event leaves one note for each right person, also when it is tried twice. A save that fails leaves none.
2. No note holds a code, name, food or place.
3. A push service that is down holds up nothing.
   Also: two senders never send one note twice, five tries at most and only to the device that missed it, a device that is gone is dropped, only known push services are called, and the encryption gives the published example of RFC 8291.
4. Nobody reads another person's inbox, or sees or removes their devices.
