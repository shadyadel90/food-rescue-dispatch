# Gap analysis

What was asked for on 27 December 2026 against commit `5420d6e`. Security work is tracked separately.

## The owner's questions

| Asked | Today | Part |
|---|---|---|
| Who delivers? | **Have.** A volunteer takes a free run | |
| Training for them | **Have** on the web: five cards and a quiz before the approval. Demo text, no expert has approved it. **Missing** on the phones, which point to the web | 2, 4, [ADR 0023](../adr/0023-people-can-ask-to-join.md) |
| A view of operations, and who the food reached | **Have** on the web: who has the food now, who received it today and what is late, for one area. How many people were served, where it was written | 5, [ADR 0025](../adr/0025-one-overview.md) |
| Food leaves the source safe | **Have**, by demo rules: facts, rules, two people, a check at pickup. No expert has approved them | Owner |
| Food is still safe on arrival | **Have**, by demo rules: the real time on the way is judged, and late food cannot be signed for. Nobody measures the food again. Android has the arrival code too, the iPhone app not yet | 3, 4, [ADR 0024](../adr/0024-a-code-at-both-doors.md) |
| Any place that produces food | **Have.** Seven kinds of source, as many as needed in one area | 1, [ADR 0022](../adr/0022-any-source-any-destination.md) |
| A charity, or someone who hands food to families | **Have.** Charity, community kitchen, public fridge, distributor. No name of a family is stored | 1, [ADR 0022](../adr/0022-any-source-any-destination.md) |
| The four digit code: who makes it, and where it is | **Have** at the pickup. The server makes it, the donor sees it, the database keeps a keyed hash. A second one works the same way at the destination, on the web and Android. **Missing** on the iPhone | 3, 4, [ADR 0024](../adr/0024-a-code-at-both-doors.md) |
| Joining | **Have** on the web, for volunteers, sources and destinations. An admin decides. **Missing** on the phones | 2, 4, [ADR 0023](../adr/0023-people-can-ask-to-join.md) |
| Signing in and out, on web and phones | **Have** | |
| A language model, free or not | **Partly.** The adapters, a free service and a local model can be set up without code, and contact details are hidden first. None was ever called. The offline reader works for free | 6, [ADR 0026](../adr/0026-hide-contact-details.md) |
| Somebody can really try it | **Partly.** A demo page, and the full app on one computer, with a practice area where one person finishes a run on the web. Everything to put it online is ready, and it waits for the owner's accounts | 7, [ADR 0027](../adr/0027-one-small-place-to-run-it.md) |
| More than one country | **Have** in the rules, for four countries, and as one page of counts for one organisation. Countries in separate databases are not added up | 5, [ADR 0025](../adr/0025-one-overview.md) |
| Fast queries | **Have.** [Measured](../query-speed.md) on 100,160 made-up offers. 200 made-up people at once: [measured on one computer](../load-check.md), not on the host | 7 |
| The three apps | **Have.** The iPhone app lacks the end of an unsigned run | 4 |
| People hear that it is their turn | **Partly.** An inbox on the web and Android, and web push, which is off until its key is set and was never tried with a real push service. **Missing**: the inbox on the iPhone | 8, [ADR 0028](../adr/0028-notes-wait-in-the-database.md) |

## Against the AKF components

Ids only, in our own words. The review was made from saved output of 25 December 2026, not a live run.

| Id | Asks for | Today | Part |
|---|---|---|---|
| 02 invariants 1, 2 | Rows closed unless a scope is set | Have, down to one place inside an area, also for the history, results, approvals and trail of an offer | |
| 04, TC-SEC | One way to move an offer, under a lock | Have | |
| 07 invariants 1 to 4 | A history that nobody can edit | Have | |
| 13 invariants 1 to 3 | Two people, for exact facts, under a kept version | Have, and for one exact destination | |
| 12 TC-DSP-04, 11 | Ask the next one after a "no" | Have | |
| 12 TC-DSP-09 | The carrier fits the food | Have: the real time on the way is judged on arrival | |
| 12 TC-DSP-10 | A run that stops is noticed | Have on the web and Android, missing on the iPhone | 4 |
| 05 invariants 1, 4 | Notes that are neither lost nor doubled | Have. A process that dies in the middle of sending may send one push again, and the device then shows it in place of the first | 8 |
| 16 invariants 1 to 3 | Alive, ready, a clean stop, quiet logs | Have | |
| 17 TC-DR-04, 05 | A restore that was tried | Have on made-up data: every table compared, every audit chain walked. Nobody has done it at the host, and nothing runs it by itself | 7 |
| 18 invariants 1, 3 | One gateway, with a cap on cost | Have | |
| 18 invariant 2 | Private details stay away from a model | Missing. No live model has been called | 6 |
| 21, 22 | Every screen state, right to left, offline | Have | |

## Left out on purpose

Photos, live location, decimal quantities, payments, roles that each organisation designs, several servers. They are more than a try-out needs. [Scope](scope.md)
