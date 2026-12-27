# Sprints

One for each part, in this order. No dates and no estimates. "Done" always includes: `npm test` is green, the docs of the part are up to date, and [implementation.md](implementation.md) and [progress](../progress.md) say that it landed.

## 1. Any source, any destination ([ADR 0022](../adr/0022-any-source-any-destination.md))

**Goal:** an offer finds a destination in an area with many places.
- Places with a type, what they accept and opening hours. People belong to a place.
- A proposed destination, a way to change it, and the next one after a "no" or no answer.
- Admin screens for places. A distributor writes how many people were served.

**Done when** two sources and three destinations share an area, a "no" leads to a second approval and a delivery, nobody sees another place's offers, and the old sample area still passes its tests.

## 2. People can ask to join ([ADR 0023](../adr/0023-people-can-ask-to-join.md))

**Goal:** a stranger becomes a volunteer or a place with no admin typing them in.
- The form, the applicant's page, five cards and a quiz in both languages.
- The admin's list, with approve and refuse.

**Done when** a new person applies, passes, is approved and takes a run, and an applicant can reach nothing else.

## 3. A code at both doors ([ADR 0024](../adr/0024-a-code-at-both-doors.md))

**Goal:** late food cannot be received.
- The arrival code, the arrival check, a receipt for each line, signing alone with a stated time.

**Done when** a chilled line past its limit is refused in the code and in Postgres while the bread beside it is received.

## 4. The phones catch up

**Goal:** the iPhone and Android apps do what the web app does.
- Names of places, the arrival code, the receipt for each line, the end of an unsigned run ([ADR 0013](../adr/0013-two-people-and-a-timer.md)), the join form and the training.

**Done when** the simulated iPhone and the Android emulator walk a whole run with the new steps in both languages.

## 5. One overview ([ADR 0025](../adr/0025-one-overview.md))

**Goal:** see the whole service in counts, and one area in detail.
- The right, the function, the overview page, the operations page.

**Done when** the overview adds up over two countries, and an account without the right gets nothing.

## 6. Readers ([ADR 0026](../adr/0026-hide-contact-details.md))

**Goal:** no contact detail reaches a reader, and a free model can be tried.
- The hiding step, the 30 days, the settings in the containers, fresh evals.

**Done when** made-up numbers in Arabic and Latin digits never appear in what the adapter sends or the database keeps in a reading.

## 7. Online ([ADR 0027](../adr/0027-one-small-place-to-run-it.md))

**Goal:** anyone with the link can finish a run alone.
- The sleeping timer, first set-up from settings, the practice area, backup and restore, a load check, the hosting file.

**Done when** one person finishes a run in the practice area in a container on this machine, and a backup is restored into an empty database. Going online waits for the owner's accounts.

## 8. Notes ([ADR 0028](../adr/0028-notes-wait-in-the-database.md))

**Goal:** people learn that it is their turn.
- The queue, the inbox, web push behind keys.

**Done when** each move leaves one note for each right person, and the service works the same with no push keys.
