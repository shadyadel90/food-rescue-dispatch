# Backlog

In order. Nothing here has a date or an estimate.

## Sprint 3: a reader that can be trusted

1. **Run the evals with a live model.**
   - The report says `live` and is committed next to the offline one.
   - Invented facts are 0 on the held-out cases. Fields read right reach 85%.
   - The real cost of a typical offer is written down.
2. **Make careless confirming harder.**
   - The baker types the bake hour and count again when they decide the answer.
   - Unsafe offers allowed with a dishonest reader and a careless person fall from 16 of 29. The new number is reported, whatever it is.
3. **Add 20 new held-out cases**, some written by a native Egyptian Arabic speaker who has not seen the reader.

## Sprint 4: a phone in a bakery

4. **Build and run the iPhone app.** `swift test` passes on a Mac. An offer saved with no signal is sent once when it returns. The [three things to look at first](../../ios/README.md) have been looked at on a phone.
5. **Session refresh on the server.** A stolen refresh token used twice ends the session.
6. **Finish the admin panel.** Close a branch, change a login, move open offers when someone changes branch, remove personal details.
7. **A second factor for admins.** They hold the most power and have one password.

## Before any pilot

8. **Expert review of one country's pack.** A qualified person signs it, and `status` changes only then.
9. **Test with five people**, at least one of them a baker and one using a screen reader. Findings become backlog items.
10. **Move limits and queues out of memory.** They survive a restart, with a test that restarts the process.
11. **Privacy review**, with a delete date for every kind of record.

## Not planned

Payments, a public listing of offers, food that needs chilling, and any way to skip a rule.
