# 0013. Two people for each offer, and a timer that sees only dates

**Accepted, 23 December 2026**

## Why a decision was needed

A dispatcher may state the facts when the reader fails, or record a quality check. If the same person then approves, one tired person is the whole safety step. And offers were only as old as the last person who looked at them: nothing ended them, and a volunteer who gave up kept the run.

## Decision

Whoever stated the facts, or settled a warning about them, cannot approve them. The workflow refuses it and so does a trigger in Postgres.

The API moves what is due at its minute, and sleeps in between since 29 December 2026 ([ADR 0027](0027-one-small-place-to-run-it.md)). An offer expires when its pickup window ends, or after a day if it has none. A run goes back to the list after 90 minutes. The timer has its own login, which sees where an offer is and when it is due, and nothing else about it.

**Added 25 December 2026.** After a pickup the charity has 120 minutes to sign. Then the timer marks the offer once, and it waits for the dispatcher too. The charity can still sign. A dispatcher can end it with one of three reasons: no answer, not delivered, other. It ends as cancelled with an empty receipt, never as received. The 120 minutes are about paperwork and say nothing about how long food stays safe.

## Rejected

- **Let one person do both, and only note it.** A note is read after the food has left.
- **A job queue.** It is one more service to run, for one query every half minute.
- **Work out what is due when someone opens the list.** An offer that nobody opens would never end.

## What it costs

A branch with one dispatcher cannot release bread after its best before date, or after a doubt about mould. It needs a colleague. The 90 and the 120 minutes are demo choices, and nobody has tested them with volunteers.
