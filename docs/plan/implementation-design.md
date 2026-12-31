# Implementation design

Sketches of what each part adds. The code may improve them, and then this page changes with it.

## Part 1

[ADR 0022](../adr/0022-any-source-any-destination.md). A place is a row in `parties`, with `kind` donor or receiver as today.

| Table | New columns |
|---|---|
| `parties` | `place_type`, `accepts text[]` (food kinds, empty means every kind), `opens_local`, `closed_at` |
| `people` | `place_id`, for the donor and charity roles |
| `rule_results`, `approvals` | `destination_id` |
| `served` (new, append only) | `offer_id`, `people` (0 to 10,000), `by`, `at`. The newest row counts |

**In the offer:** `receiverId` may be empty until the facts are confirmed. `declined: [{ destinationId, reason: 'no' | 'no_answer', at }]` and `answerBy`.

**Filling old data:** a donor or charity person gets the one place of that kind in their branch. If there is not exactly one, they stay without a place, see no offers, and the admin is asked to choose.

**Order of destinations:** open places of the area that are not in `declined`, accept every kind in the offer, are open at the planned arrival and are a confirmed nonprofit where the pack asks for it. Then by distance. With none left, the offer is held with `no_destination`. A dispatcher may still pick any place of the area. The rules judge that choice, and the screen says what does not fit.

**Commands**

| Command | Who | When | What it does |
|---|---|---|---|
| `setDestination { destinationId }` | Dispatcher | `ON_HOLD`, `IN_REVIEW` | New facts version, rules, no approval. Refused, with nothing changed, when the rules would block it |
| `charityRespond` with a "no" | Charity | `OFFERED` | Next destination and rules again, or `DECLINED` when none is left |
| `noAnswer` | Timer | `OFFERED`, after `answerBy` | The same as a "no". Never set when no other destination is left. If none is left by then, the offer stays with this one |

`setDestination` needs `seen`, as every judgement does ([ADR 0020](../adr/0020-seen-facts.md)). Picking a place states no fact about the food, so the same dispatcher may approve. `OFFERED` to `IN_REVIEW`, `ON_HOLD` and `BLOCKED` are already allowed moves in Postgres.

**Row security on `offers`:** one more restrictive policy. `own_place()` reads role and place of `app.user_id` from `people`. For a donor the offer's source must be that place, for a charity its destination, and the offer must be approved. For dispatchers, volunteers and admins it does not filter. Someone who is unknown, closed or without a place sees nothing. The nil id is the service itself. Source and destination become generated columns with an index.

**Locks:** `guard_offer` treats a changed `receiverId` like a changed line. The result and the approval of that version must name the same destination. Results from before the migration have none. They pass, because any later change needs a new version. Every new ALLOW has one: code that names none gets the destination that the offer has now, so the code from before still works.

**Routes:** `GET /v1/offers/:id/destinations` (dispatcher), `POST /v1/offers/:id/served` (charity), `GET, POST /v1/admin/places`, `PATCH /v1/admin/places/:id`. The branch routes stay for one source and one destination.

**Screens:** the destination and why it was proposed, "Pick another", "Said no: ...", places in the admin panel, "How many people were served?".

## Part 2

[ADR 0023](../adr/0023-people-can-ask-to-join.md).

- `people.role` gains `applicant`. `org_nodes` gains `open_to_join`.
- An applicant is refused by row security on every table but their own row, application and passes. `own_side()` gives them no offers. The API sends them to a route of their own, and refuses the rest.
- `applications`: `person_id`, `area`, `wants` (volunteer, source, destination), `place jsonb`, `state` (waiting, approved, refused), `decided_by`, `decided_at`, `reason` as a code.
- `training_passes`, append only: `person_id`, `version`, `at`.
- `apply_to_join(...)` is the only way in without a session. It writes the person and the application together, only for an open area, always as an applicant. Tries use the table of `016` under their own key.
- `decide_application(...)` checks the admin, the area and the pass, then sets the role. A new place is made by the admin's own insert in the same transaction, so the function only links a place. The pass must be of the version of the cards that counts today.
- An admin cannot go round it: no login of the API can make an applicant, or change one.
- Routes: `GET /v1/join/areas`, `POST /v1/join`, `GET /v1/me/application`, `GET, POST /v1/me/training`, `GET /v1/admin/applications`, `POST /v1/admin/applications/:id`, `POST /v1/admin/branches/:id/joining` (opens and closes a branch, and is in the trail).
- `GET /v1/admin/people` leaves applicants out, because the phones do not know the role.
- The quiz is marked on the server. A wrong answer shows its card again.
- Screens: the form, "Your application", the cards, the quiz, the admin's list.

## Part 3

[ADR 0024](../adr/0024-a-code-at-both-doors.md). No new status, so lists, totals and the phones keep working: the offer stays `PICKED_UP` between arrival and signature.

- In the offer: `arrivalCode { hash, attempts, locked }`, `arrival { at, by, how: 'code' | 'stated' | 'signed', report }`, `receipt.lines { lineId: { received, refused, reason } }`.
- `HandoverCodes` is used again with a key of its own (`arrival:<offer>`), so the two codes are independent. They are never the same four digits.
- `arrivalReport(lines, pack, { pickedUpAt, arrivedAt, timeZone })`: minutes out as the donor stated them plus the real minutes, the age of loose bread, and the printed date on the day of arrival. Closing time is left out, because somebody opened the door. It answers yes or no for each line that was picked up, never Hold.
- `arrival_results`, append only, written by `frd_rules`: `offer_id`, `arrived_at`, `picked_up_at`, `report`.

| Command | Who | What it does |
|---|---|---|
| `arrive { code }` | The volunteer of the run | Sets the arrival by the server's clock and runs the check |
| `reissueArrivalCode` | Dispatcher | A new code after a lock |
| `receive { result, lines?, arrivedAt? }` | Charity | Signs. `arrivedAt` only when no code was used. With neither, the moment of signing counts. `lines` names every line that was picked up, as `{ received, reason? }`. The server works out what was refused |

All lines refused ends as `REJECTED`, otherwise `RECEIVED`. A `receive` for a line that the check refused gets `rules_not_allow` with the lines and the reasons, and saves nothing. `handover` gets the hash of the second code from the server.

**Lock on `PICKED_UP` to `RECEIVED`:** an arrival result exists for this arrival time, the time lies between pickup and now, no line is over the count of the pickup, and only allowed lines are received. The few numbers of `015` and the use by date are checked again with the real time, when the result is stored. What was picked up and an arrival that is written down do not change.

**Row security:** the history, results, approvals, readings and trail of an offer follow the offer. Whoever cannot see the offer finds none of them. Entries of the trail that name no offer are for the people who run the area.

**Route:** `GET /v1/offers/:id/arrival-code` (charity). The export gains the arrival time and the refused counts.

## Part 4

Both apps: `declined`, `arrival` and `receipt.lines` in the models, the code for the charity, the field for the volunteer, a receipt for each line, "End the run without a signature" with its three reasons, the join form, the cards and the quiz. On both phones the last three stayed on the web, and the time of an arrival without a code is set in steps of five minutes. A role the app does not know shows one screen that points to the web. Signing and the arrival code need a signal, as the pickup does today.

## Part 5

[ADR 0025](../adr/0025-one-overview.md).

- `overseers`: `person_id`, `given_by`, `at`. Reached only through functions. `overview_org()` answers with the organisation of a person who has the right, `set_overview(who, allowed)` gives and takes it, and both changes are in the trail. No route calls `set_overview` yet.
- A password that somebody else sets ends the right, unless that somebody has it too.
- `overview_counts(from_day, to_day, late)` returns country, area, source, destination, offers, delivered, refused, people served and waiting too long. It checks the right, stays inside one organisation and leaves practice areas out. For that, `org_nodes.practice` is already there. An area is a branch, and days are the days of its city.
- Refused is `BLOCKED`, `DECLINED` and `REJECTED`. An offer that ran out or was withdrawn counts only under offers. People served is empty where nobody wrote a number.
- Routes: `GET /v1/overview?days=`, `GET /v1/operations`. `GET /v1/me` says `overview: true` to whoever has the right, and leaves the field out for everybody else.
- "Waiting too long" is what the timer calls due or overdue, not a new limit.
- Operations page: one row for each open run, with who has the food, since when, where it goes and what is late, then what was received today. It asks again as the lists do. The 200 newest open offers are shown, and a receipt is looked for among the offers of the last week. Names come through row security. Whoever may not see a person reads only "Volunteer".

## Part 6

[ADR 0026](../adr/0026-hide-contact-details.md).

- `mask(text)` runs first in the gateway, on the message and the photo notes. Marks: `[phone]`, `[email]`, `[link]`, `[number]`. Dates and times are set aside before long numbers are looked for, as `packages/platform/src/log.ts` does. A quote is compared with the hidden text, so no position has to be mapped back. The id of a photo is hidden too, because a client can write anything in it.
- `extractions.delete_after`, 30 days. `delete_old_readings()` is called at the end of the timer's round. It goes by the clock of the database, and only `frd_timer` may call it.
- The containers pass `FRD_OPENAI_COMPAT_*` and the model choice.
- `FRD_READER_TIMEOUT_SECONDS`, 20 without it. Ollama is in `compose.yml` under the profile `local-model`.
- To try it on Groq: `openai/gpt-oss-120b`, with `FRD_MAX_CALLS_PER_DAY` below 100. Check the name and the limits on the day, and use made-up data.

## Part 7

[ADR 0027](../adr/0027-one-small-place-to-run-it.md). All of it is built.

- **Timer:** `apps/api/src/timer.ts`. At start it does a full round, then sets itself for the earliest due time. Each save tells it when the offer is due, also in the middle of a round. It never sleeps for longer than six hours. `frd_timer` could already read `due_at`, so there is no new function: `nextDue` leaves out what could not be moved, until its hour is over. A save in another process is not heard, so run one.
- **First set-up:** `apps/api/src/first.ts`, called by `setup.ts`. `FRD_FIRST_ORG`, `FRD_FIRST_AREA`, `FRD_FIRST_COUNTRY`, `FRD_FIRST_ADMIN_LOGIN`, `FRD_FIRST_ADMIN_PASSWORD`, and `FRD_FIRST_TIME_ZONE` where the country has several. Used only when there is no real organisation. The admin gets the overview.
- **The owner's login** passes row security through the policies `owner_*` of `023_practice.sql`, or because it is a superuser. The app's logins must not pass it. The set-up checks both and stops with a clear message.
- **Practice:** `FRD_PRACTICE=GB` makes one practice area, in an organisation of its own. `org_nodes.practice` is set when the area is made, and a trigger refuses a change or a mix. `people.made_up` marks the partners, who can have no password. `practice.ts` finds an offer that waits for a partner and sends that person's ordinary command. The trail has `practice: true`, written by `audit_append`. The offline reader is always used there, with a day limit of its own.
- **Backups:** an encrypted dump, and a small file with the newest audit hash of each organisation. The file is a header with 32 random bytes and frames of 64 KB. Each frame has its number and a mark for the last one in its nonce, so an order that changed and a missing end are noticed. The key of a file is made from `FRD_BACKUP_KEY` and the random bytes. The first thing inside is what the restored database must have: the rows of each table, the number of locks, the audit heads, the migrations and the owner.
- **A whole copy:** `hiddenTables` asks Postgres which tables are held for this login and accepts only a policy that says `true` and none that narrows it. A backup without that is refused.
- **`restore-check`** reads the file to its end first, restores into a new database, compares and walks every chain. `--keep` leaves the database, for a real restore.
- **Load check:** 200 made-up people with open lists and 20 runs at once, against the real server on this computer. [The numbers](../load-check.md).

## Part 8

[ADR 0028](../adr/0028-notes-wait-in-the-database.md).

**Built: the inbox.**

- `022_notes.sql`. `notifications` holds a `kind`, an `offer_id` with its `event_seq` or an `application_id`, `at`, `read_at` and `delete_after`. Its old columns for free text are gone. Unique on `(offer_id, event_seq, person_id)` and on `(application_id, person_id)`.
- Two triggers write the notes, one on `offers` and one on `applications`, inside the save. The API may write none, because a person who acts cannot always see who has to hear of it.
- When an offer moves on, its earlier notes become `SUPPRESSED` and leave the inbox. The same happens when a request is decided.
- A person reads and marks only their own, and only while they can still see the offer or the request.

**Built: web push.** Off until `FRD_PUSH_KEY` and `FRD_PUSH_CONTACT` are set. Without them there is no button, no route and no call out.

- `025_web_push.sql`. `push_devices`: `person_id`, `endpoint`, the two keys of the browser, `lang`, `at`. Five for each person, and the oldest goes first. An address belongs to the last person who asked on it. Signing out, a new password and closing the account remove them. So does a 404 or 410 from the push service.
- `notifications` has `tries`, `next_try_at` and `pushed`, the devices that have the note already. So a second try goes only to the device that missed it.
- The sender, `apps/api/src/push.ts`, has a timer of its own, because the timer of the food may not wait for a push service. A save wakes it, and it sleeps when nothing is due. It counts a try before it sends, holds no connection meanwhile, and waits 1, 5, 30 and 120 minutes between its five tries.
- `packages/platform/src/push.ts`: the encryption (RFC 8291) and the signature (RFC 8292) with `node:crypto`. Only the known push services are called, over https, for five seconds at most, and no redirect is followed. The address is checked when it is saved and again when it is used.
- The message is the kind and the language, always of one length. The worker, `apps/web/src/sw.ts`, makes the words. A tap opens the inbox. It has no cache and no `fetch` handler.
- A note from before the person asked for push is not sent. Made-up partners never get one.
- The browser asks for the right only after a tap on the button below the inbox. On an iPhone the site has to be on the Home Screen first, so there is a small `app.webmanifest`.

| Event | Who hears it |
|---|---|
| Held, ready to approve, a "no" that goes on to another place, no answer, five wrong codes, receipt overdue | Dispatchers. For an approval, not those who stated the facts or settled a doubt |
| Approved, picked up | People of that destination |
| Accepted, or a run given back | Volunteers of the area |
| A volunteer took the run | People of that source |
| Somebody asks to join | Admins who can decide about that branch |
| Application decided | Nobody. The applicant signs in to see it |


Whoever did the step gets no note about it.

- Routes: `GET /v1/inbox`, `POST /v1/inbox/read`, `POST, DELETE /v1/me/push`. `GET /v1/me` has the public key as `push`, only while push is on.
- The sending may wake late, and skips what is `SUPPRESSED`.
