# Backlog

In order. Nothing here has a date or an estimate.

## Sprint 2: a reader that can be trusted

1. **Run the evals with a live model.**
   - The report says `live` and is committed next to the offline one.
   - Invented facts are 0 on the held-out cases. Fields read right reach 85%.
   - The real cost of a typical offer is written down.
2. **Make careless confirming harder.**
   - The baker types the bake hour and count again when they decide the answer.
   - Unsafe offers allowed with a dishonest reader and a careless person fall from 16 of 29. The new number is reported, whatever it is.
3. **Add 20 new held-out cases**, some written by a native Egyptian Arabic speaker who has not seen the reader.
4. **Try the eval scoreboard fault again** against its rewritten test. The test fails when a saved report is shown as new.

## Sprint 3: a phone in a bakery

5. **Compile and run the iPhone module.** `swift test` passes on a Mac. An offer saved with no signal is sent once, not twice, when it returns.
6. **Session refresh on the server.** A stolen refresh token used twice ends the session.
7. **Run expiry on a timer.** An offer past its window expires with no one pressing anything, and never after pickup.

## Before any pilot

8. **Expert review of one country's pack.** A qualified person signs it, and `status` changes only then.
9. **Test with five people**, at least one of them a baker and one using a screen reader. Findings become backlog items.
10. **Move limits and queues out of memory.** They survive a restart, with a test that restarts the process.
11. **Privacy review**, with a delete date for every kind of record.

## Not planned

Payments, a public listing of offers, food that needs chilling, and any way to skip a rule.
