# Implementation: what exists today

28 December 2026. Each part updates this page when it lands. [What was measured](../status.md).

| Area | Today | Decision |
|---|---|---|
| Path of an offer | One function with 15 states. A person confirms, rules answer, a second person approves, a charity accepts, a volunteer carries | [0002](../adr/0002-one-workflow-function.md), [0013](../adr/0013-two-people-and-a-timer.md) |
| Rules | 27 kinds of food, four demo packs: Egypt, EU, UK, US | [0005](../adr/0005-policy-packs.md), [0021](../adr/0021-every-kind-of-food.md) |
| Second lock | Postgres refuses a move without a result and an approval for the same facts | [0003](../adr/0003-second-lock-in-postgres.md) |
| Who sees what | Organisation, region and country, then the branch, then the place of a donor or charity person | [0004](../adr/0004-row-security-by-scope.md) |
| Places | Many sources and destinations for each branch. The nearest that fits is proposed, a dispatcher decides, a "no" goes to the next | [0022](../adr/0022-any-source-any-destination.md) |
| Joining | People ask on the web, volunteers pass a short quiz, and an admin of the area decides. An admin can still add a person | [0023](../adr/0023-people-can-ask-to-join.md) |
| Codes | Four digits at the pickup, shown to the donor, and four others on arrival, shown to the destination. The server makes both | [0024](../adr/0024-a-code-at-both-doors.md) |
| Arrival | The rules run again with the real time on the way. Late lines are refused, the others are received | [0024](../adr/0024-a-code-at-both-doors.md) |
| Clients | Web, iPhone and Android, in English and Arabic. Both phones have the second door, the notes and practice. Joining, the cards and the quiz are on the web | [0015](../adr/0015-the-web-app.md), [0018](../adr/0018-one-iphone-app.md) |
| Totals | One area, 14 days, with a CSV. One page says who has the food now. Whoever has the right sees counts over all areas and countries of the organisation | [0025](../adr/0025-one-overview.md) |
| Reader | Offline keywords. Two live adapters that were never called. Contact details are hidden before any of them, and readings are deleted after 30 days | [0026](../adr/0026-hide-contact-details.md) |
| Running it | On one computer or in containers | Part 7, [0027](../adr/0027-one-small-place-to-run-it.md) |
| Notes to people | An inbox on the web and in both phone apps, written in the same save as the move. Web push on top, off until its key is set | Part 8, [0028](../adr/0028-notes-wait-in-the-database.md) |

## Parts that landed

**Part 1, places** ([ADR 0022](../adr/0022-any-source-any-destination.md)), 27 December 2026.

- `packages/domain/src/destinations.ts` ranks the places. `workflow.ts` has `setDestination`, `noAnswer` and a "no" that goes on.
- `017_places.sql`: types, foods, hours, the place of a person, row security by place, the destination in results and approvals, people served.
- Routes for the choices, people served and the places of an admin. Web screens for all three, in both languages.
- Made-up data: Alexandria has four sources and four destinations. The other areas have one of each, and work as before.
- No phone code changed. Their words file has the new texts.

**Part 2, joining** ([ADR 0023](../adr/0023-people-can-ask-to-join.md)), 27 December 2026.

- `018_joining.sql`: the applicant role, which sees nothing of an area, requests, training passes, and the two functions that are the only way in and the only way up.
- `packages/domain/src/training.ts`: five cards and five questions in both languages. Demo training, not approved by any expert. The cards name no limit.
- `apps/api/src/join.ts` and its routes. The quiz is marked on the server.
- Web: the form, also at `/#join`, the page of the applicant, the cards and the quiz, and **Joining** for admins, where a branch is opened or closed.
- Volunteers from before see a reminder above their runs, and nothing is held up.
- Every demo area is open to join. A real area stays closed until its admin opens it.
- No phone code changed. An applicant who signs in on a phone cannot get further, and needs the web. The words file has the new admin texts.

**Part 3, arrival** ([ADR 0024](../adr/0024-a-code-at-both-doors.md)), 28 December 2026.

- `packages/domain/src/rules.ts` has `arrivalReport`, and `workflow.ts` has `arrive`, `reissueArrivalCode` and a `receive` with a count and a reason for each line.
- `019_arrival.sql`: arrival results, the lock on a receipt, and row security that lets the history, results, approvals, readings and trail follow the offer.
- The route for the second code, and the arrival and the refused counts in the spreadsheet and the trail.
- Web: the code for the destination, the box for the volunteer, a receipt for each line, and signing alone with a stated time. Late food is shown with its reason and has no box.
- The one-page demo has the second door too, with a button that makes the drive four hours longer.
- No phone code changed. A phone signs for everything or refuses everything, and is judged at the moment of signing. The answers that the Swift tests read and the words file were written again.

**Part 5, overview** ([ADR 0025](../adr/0025-one-overview.md)), 28 December 2026, before part 4.

- `020_overview.sql`: the right, the one function that counts, and the end of the right when somebody else sets the password.
- `apps/api/src/overview.ts` and its two routes. The counts hold no id and no person.
- Web: **Right now** for dispatchers and admins, and **Overview** for whoever has the right, in both languages.
- Made-up data: the organisation of Alexandria also has a branch in Leeds, and `admin-eg` has the overview.
- [Measured](../query-speed.md): 4.4 ms for 14 days and 15.8 ms for 90 days.
- The right is given with one line in the database. There is no form for it.
- No phone code changed. The words file has the two new entries of the admin trail.

**Part 6, readers** ([ADR 0026](../adr/0026-hide-contact-details.md)), 28 December 2026, before part 4.

- `packages/ai/src/mask.ts`, called once at the top of the gateway.
- `021_reading_dates.sql`: 30 days, and the one function that deletes. The timer calls it.
- The containers pass every reader setting, and Ollama waits under a profile. The [runbook](../handoffs/runbook.md#use-a-real-model) says how to try a free or a local model.
- The web form asks people to leave out names and phone numbers.
- The evals ran again with the same numbers as before. No case has a contact detail in it, so that is tested apart.
- No live or local model was called. No phone code changed.

**Part 8, first half: the inbox** ([ADR 0028](../adr/0028-notes-wait-in-the-database.md)), 28 December 2026, before parts 4 and 7.

- `022_notes.sql`: what a note may hold, who reads it, the two triggers that write it, and the function that deletes it after 30 days. The timer calls it.
- `apps/api/src/inbox.ts` and its two routes.
- Web: **Your turn** at the top of every page with the number of new notes, and one list. A tap opens the offer, or the request to join.
- A note goes away when the offer moves on. An admin hears of a request to join, which part 2 had left open.
- No phone code changed, and the phones do not show the inbox yet.

**Part 7, first half** ([ADR 0027](../adr/0027-one-small-place-to-run-it.md)), 29 December 2026, before part 4.

- `023_practice.sql`: the marks on a practice area and its people, and what an owner that is no superuser may do.
- `apps/api/src/timer.ts`: it asks the database nothing while nothing is due.
- `apps/api/src/first.ts`: the first organisation with its admin, and the practice area. Each is made once.
- `apps/api/src/practice.ts`: the partners.
- Web: a line above every page of practice, what a partner says at the door, and a button that gives or takes the overview.
- Tried with the two real programs on a database whose owner is an ordinary login. Nothing was put online.
- No phone code changed. A phone shows practice only by the names of its places, and does not show what a partner says at the door, so a volunteer on a phone cannot finish a practice run.

**Part 7, second half**, 29 December 2026. Nothing was put online.

- `scripts/backup.ts` and `scripts/sealed-file.ts`: `pg_dump` and the row counts of the same moment, sealed with AES-256-GCM in pieces. It stops when row security hides rows from its login.
- `024_backup.sql`: the owner may read `llm_costs` and `media_objects`. No migration was planned. The check above showed that they were hidden.
- `scripts/restore-check.ts`: into a new database, under an owner of the same name, because the policies of `023` name it.
- `scripts/load.ts`: the real server, made-up people. [The numbers](../load-check.md).
- `render.yaml`: the free plan, `/healthz`, and no deploy by itself. The host must not ask `/readyz`, or the database never sleeps.
- Tried from a set-up to a backup, a check on another Postgres and a set-up on the restored copy, on this computer. Not tried at Neon or Render.

**Part 8, second half: web push** ([ADR 0028](../adr/0028-notes-wait-in-the-database.md)), 29 December 2026. Off until its key is set, and no real push was ever sent.

- `025_web_push.sql`, `packages/platform/src/push.ts` and `apps/api/src/push.ts`. No new package.
- The two routes of a device, and the public key in `GET /v1/me`.
- Web: a button below **Your turn**, the worker, and a manifest for the Home Screen of an iPhone.
- Tried against a made-up push service on this computer. Not tried with a real browser's push service or on a real phone.
- No phone code changed.

**Part 4, Android** ([ADR 0024](../adr/0024-a-code-at-both-doors.md), [ADR 0028](../adr/0028-notes-wait-in-the-database.md)), 29 December 2026.

- The second door: the code for the destination, the box for the volunteer, a count and a reason for each item, and signing alone with a stated time. The time is set in steps of five minutes between the pickup and now, and starts empty.
- What came too late is listed with its rule and has no count. The full sentence with the minutes is on the web only, because the server sends it for the first check and not for this one.
- A dispatcher can send a new arrival code, and can end a run that nobody signed for, with a reason.
- The names of the source and the destination in the lists and in what an offer waits for. "Not chosen yet" where there is no destination. The names of the states still say "the charity".
- The practice line above every page, and what a made-up partner says at the door.
- **Your turn** with the number of new notes. A tap opens the offer and reads the note. A request to join points to the web.
- A role that the app does not know, such as an applicant, is signed out with a line that points to the web.
- **On the web only:** asking to join, the five cards, the quiz, picking another destination and the number of people served.
- The words come from the web app. Those for the arrival moved to `packages/ui/src/arrival-words.ts`, which has no drawing in it. No server change.

**Part 4, iPhone** (the same decisions), 30 December 2026.

- The same as on Android: the second door, signing alone, the end of an unsigned run, a new arrival code, the names of the places, the practice line, **Your turn**, and the line for a role that the app does not know.
- `Offer.signature` in `Steps.swift` makes the command or says what is missing, so `swift test` covers it without a screen.
- The words that both phones share moved from `android/node/build.ts` to `ios/words.ts`. No server change.
- The Swift was written without a compiler at hand. Only GitHub's Mac builds and tests it.
- **On the web only:** the same things as for Android.
