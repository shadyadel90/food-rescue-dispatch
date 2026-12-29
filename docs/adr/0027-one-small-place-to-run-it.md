# 0027. One small free place to run it, and a practice area

**Built, 29 December 2026.** Nothing is online: the accounts are the owner's to make.

## Why a decision was needed

The full app has only run on one computer, so two people on two phones cannot share a run. Someone who comes alone has nobody to answer them.

## Decision

**Render's free web service and Neon's free Postgres, both in Frankfurt**, on made-up data. One container and one database, as in [ADR 0014](0014-running-it.md). The accounts are the owner's to make.

**The timer sleeps when nothing is due.** It sets itself for the earliest due time, is set again after each change, and works through everything overdue when the service wakes. A query each half minute would keep the database awake and use up its free hours before the month is over.

**The first organisation, area and admin come from settings**, once and only on an empty database. The admin must change the password at the first sign-in.

**A practice area, clearly labelled on every screen.** Whoever joins is approved at once. Made-up partners answer after a short while, so one person can finish a run. They are ordinary accounts marked as made-up. They use the same commands, rules and database checks as everybody, and the history marks their steps as automatic. An area is made as practice or real and can never change. A practice account has no way into a real area except a new application.

**Added 29 December 2026, when it was built:**

- The practice area has an organisation of its own. Everything in the app is separated by organisation already, so its food, people and logins cannot meet real ones, and the overview of a real organisation cannot see it. Postgres refuses to mix the two.
- A partner takes its step after 20 to 60 seconds. Where a visitor has that part and was there in the last five minutes, the partner leaves it to them for five minutes.
- A partner never states the facts of a visitor's food, never settles a doubt and never does a review. What the rules hold stays held.
- At a door, the page writes what the made-up donor or charity says. The code is still typed and still checked.
- The practice charity shuts at 23:59, so for some minutes before midnight the rules let nothing start.
- The owner of a hosted database may be an ordinary login that row security holds too. Then the locks that run as the owner would find nothing. `023_practice.sql` lets the owner, and no login of the services, do what those locks do. Of the food it may only read.

- A backup is refused when row security hides one row from the login that makes it. Postgres would leave the rows out and say nothing. That check found two tables that `023` had missed, and `024_backup.sql` lets the owner read them.
- The restore check makes a new database, compares the rows of every table and the number of locks, walks every audit chain and deletes only the database that it made.
- The hashes of the trail lie beside the backup in a small open file. It has ids and hashes and nothing else. A copy kept somewhere else shows a chain that somebody rebuilt.
- The key of the backup exists in one place, the owner's. Without it no backup can be read, by anybody.
- The set-up runs on the owner's computer, so the login that owns the database never goes to the host.
- No backup runs by itself. A scheduled one would need the owner's login and the key at GitHub.

**Before real users:** encrypted backups with a restore that was tried, the newest audit hash kept beside them, and a load check with many people at once.

## Rejected

- **Railway or Fly.** A timer uses up the free credit, or a card is needed.
- **A server of our own at Oracle.** Free and always on, and somebody has to patch it.
- **Keep the service awake with pings.** It uses the same hours that sleeping saves.
- **A setting that skips the approval for a try.** It would break the one rule of this project. The made-up dispatcher approves like a person does.

## What it costs

The first visitor after a quiet quarter of an hour waits about a minute. While the service sleeps, due offers wait until somebody opens it. The database checks still hold.

An open page asks every ten seconds and keeps both awake, so a hidden tab must stop asking. If Neon's hours run out, the service stops until the next month.

This is a place to try, not to run a pilot. The numbers are from 27 December 2026 and must be read again before the accounts are made. [ADR 0019](0019-a-release-for-each-merge.md) still holds: a merge makes a release, and putting it online is a step of its own.

## AKF reference

16 invariants 1 and 3 (alive and ready, and a clean stop). 17 TC-DR-04 and 05 (a restore that was tried). 07 TC-AUD-06 (the hash kept elsewhere).
