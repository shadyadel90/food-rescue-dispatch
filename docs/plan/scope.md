# Scope

## In

- Any place that produces food is a source. A charity, a community kitchen, a public fridge or a distributor is a destination. [ADR 0022](../adr/0022-any-source-any-destination.md)
- People ask to join by themselves. Volunteers get a short training. [ADR 0023](../adr/0023-people-can-ask-to-join.md)
- Proof at both doors, and a check of the food at arrival. [ADR 0024](../adr/0024-a-code-at-both-doors.md)
- The same on the web, iPhone and Android.
- Counts across areas and countries, and an operations page for one area. [ADR 0025](../adr/0025-one-overview.md)
- A reader that never sees contact details, and a free model for a try. [ADR 0026](../adr/0026-hide-contact-details.md)
- A small place online, with a practice area for someone who comes alone. [ADR 0027](../adr/0027-one-small-place-to-run-it.md)
- An inbox, and web push where it is allowed. [ADR 0028](../adr/0028-notes-wait-in-the-database.md)

## Out

- Names or addresses of families.
- Payments, and a public list of offers.
- Email and text messages.
- Photos, live location, a thermometer reading at the door.
- A new country pack. The four that exist stay demo rules.
- Any way to skip a rule.
- App stores. They need paid accounts.

Security work is tracked separately.

## What must stay true

- Rules decide and a model only drafts. [ADR 0001](../adr/0001-rules-decide-models-draft.md)
- One workflow function, and a second lock in Postgres. [ADR 0002](../adr/0002-one-workflow-function.md), [ADR 0003](../adr/0003-second-lock-in-postgres.md)
- An area with one source and one destination works as before, and so do the phone apps of today.
- Every name, place and message is made up.
