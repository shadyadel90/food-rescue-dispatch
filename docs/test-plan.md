# Test plan

`npm test` runs everything but the evals. GitHub Actions runs the same commands on each pull request and on `main`. It also checks that the committed eval report is what the code gives today. **A green `npm test` does not replace `npm run evals`.** The eval command is the release gate for invented facts and unsafe Allow. Other eval misses stay in the report.

| Command | What it covers | Tests |
|---|---|---|
| `npm run typecheck` | Types | |
| `npm run check:boundaries` | `packages/domain` imports nothing outside itself | |
| `npm run test:unit` | Rules, workflow, gateway, adapters, platform, demo engine | 299 |
| `npm run test:db` | Row security, safety locks and the API on a real Postgres | 153 |
| `npm run test:e2e` | The demo page, and the web app on its API and Postgres, in Chromium, on two screen sizes and in two languages | 65 |
| `npm run evals` | How well messages are read, and whether unsafe offers get through | 48 cases |

## Rule by rule

The unit tests are in [rules.test.ts](../packages/domain/test/rules.test.ts), named by rule. "Missing" means the fact is unknown, which leads to Hold.

| Rule | It stops | Unit tests | Lock in Postgres |
|---|---|---|---|
| R1 | Food off the plain dry list | `R1 item off the dry list`, `R1 item missing` | None |
| R2 | Risky fillings and chilled food | `R2 cheese filling`, `R2 needs chilling`, `R2 filling missing` | No fillings, no chilling |
| R3 | A passed or unreadable date label | `R3 printed date passed`, `R3 label present but unreadable`, `date labels: use by blocks everywhere`, `a recorded quality check settles…`, `the printed date is compared in the local day…` | None |
| R4 | Bread with no date label after 24 hours | `R4 loose item over 24 hours`, `R4 wrapped with no date over 24 hours`, `R4 bake time in the future` | A bake time exists |
| R5 | Missing facts, open warnings, facts nobody confirmed | `R5 …` (five tests), `every pack returns HOLD or BLOCK when any single safety fact is missing`, `facts no person confirmed can never be ALLOW` | Quantity above zero |
| R6 | Mould, damp and other spoilage | `R6 mould reported`, `R6 spoilage not checked` | No spoilage |
| R7 | Unknown or implausible allergens | `R7 allergens unknown`, `R7 allergens still unknown after asking`, `R7 bread said to have no gluten` | An allergen list exists |
| R8 | Food served before or made at home | `R8 already served`, `R8 home made`, `R8 serving history missing` | Both are false |
| R9 | Torn packaging, food left unattended | `R9 torn packaging`, `R9 left unattended`, `R9 unattended state missing` | Both are false |
| R10 | Arriving after the charity closes | `R10 …` (three tests) | None |
| R11 | Closing a record with no named receiver | [workflow.test.ts](../packages/domain/test/workflow.test.ts): `the record cannot close without a named receiver` | None |
| J1 | In the US pack, a receiver not known to be a nonprofit | `US pack holds until the receiver is known to be a nonprofit` | None |

"None" means Postgres does not repeat that rule. It still demands an Allow result written by the rules login for the same facts.

## Promises, and what tests them

| Promise | Test |
|---|---|
| A model cannot confirm, approve or dispatch | `workflow.test.ts`: `the model can only record an extraction or raise a warning`. `safety-locks.test.ts`: `the model role can add a reading and a cost…` |
| Nobody can skip a rule | `rules.test.ts`: `there is no override input`. `api.test.ts`: `no request can override a BLOCK or a HOLD`. In the browser: `every attempt to get past the rules is refused on screen` |
| Approval uses the rules as they stand now | `workflow.test.ts`: `approval runs the rules again`. `api.test.ts`: `an approval too late in the day is refused by the clock` |
| Damage at the door stops the pickup | `workflow.test.ts`: `damage at the door stops the pickup even when another line…`. `api.test.ts`: `damage found at the door is recorded…` |
| Food that came too late is never received, and the food beside it can be | `packages/domain/test/arrival.test.ts`: `late soup is refused…`, `the minute on the way…`. `packages/db/test/arrival.test.ts`: `a line that was refused on arrival…`, `even the rules cannot let late food in…`. `apps/api/test/arrival.test.ts`: `late soup is refused…`. `web.e2e.ts`: `late food has no box to sign for it…` |
| Only the destination reads the arrival code | `apps/api/test/arrival.test.ts`: `only the destination of the offer reads the code…`, `a place next door…` |
| The history of an offer is seen by whoever sees the offer | `packages/db/test/arrival.test.ts`: `what hangs on an offer…` |
| Calls at the same moment stay inside the daily limit | `gateway.test.ts` and `api.test.ts`: `… cannot pass the daily limit together` |
| Nobody approves or overwrites facts they have not seen | `workflow.test.ts`: `a judgement about facts that have changed since is refused`. `api.test.ts`: `nobody approves or overwrites facts…`. `web.e2e.ts`: `a dispatcher who is looking at old facts is told…` |
| An offer is never stuck after a broken save | `workflow.test.ts`: `a version that already has a stored result is never used again`. `api.test.ts`: `a save that breaks after the rule result was stored…` |
| A run that nobody signs for can end, with a reason and never as received | `workflow.test.ts`: `a run that nobody signs for…`. `safety-locks.test.ts`: `a run without a receipt ends only…`. `api.test.ts`: `when the charity never signs…` |
| Ten tries at a password, however they are sent | `api.test.ts`: `ten wrong passwords close a login…`, `tries sent at the same moment, and a restart…` |
| Five tries at the code, whoever holds the run | `workflow.test.ts`: `giving a run back buys no new tries at the code` |
| The rules run with the offer's own bakery and charity | `api.test.ts`: `someone who works above the branches…` |
| Changed facts need a new approval | `safety-locks.test.ts`: `facts changed after the approval need a new approval, at every later step` |
| A spent budget never looks like a pass | `evals/suite.test.ts`: `a run that reaches its budget stops with no report…` |
| One group never sees another's offers | `isolation.test.ts`, eleven of its 13 tests |
| The audit trail is complete, and nobody can edit it | `audit.test.ts`, all eight tests. `api.test.ts`: `the audit trail has every decision and every refused attempt…` |
| Whoever stated the facts or settled a doubt cannot approve them | `workflow.test.ts`: `whoever stated the facts…`, `whoever settled a warning…`. `safety-locks.test.ts`: `whoever stated the facts cannot sign the approval`. `api.test.ts`: `a dispatcher who stated the facts needs a colleague to approve` |
| Renaming or dropping a line hides nothing | `workflow.test.ts`: `a line that is renamed or left out…` |
| No status changes without an event | `safety-locks.test.ts`: `a status cannot change without an event…` |
| A label that is not understood is never taken as no label | `reconcile.test.ts`: `a label that was seen but not understood…` |
| Sample data shows only what could happen | `sample.test.ts` |
| Each role sees only the offers it needs | `api.test.ts`: `each role lists only what it needs…` |
| Five people can move an offer from message to receipt in the app | `web.e2e.ts`: `london, at desks…`, `alexandria, on phones…` |
| An applicant sees and does nothing, and only an admin of the area gives a role, to a volunteer after the quiz | `joining.test.ts`, all seven tests. `join.test.ts`, all eight. `web.e2e.ts`: `somebody asks to join…`, `a kitchen asks to join…` |
| Only an admin manages people and branches | `admin.test.ts`, all six tests. `api.test.ts`: `everyone who is not an admin is refused every admin request`. `web.e2e.ts`: `nobody else sees the admin pages…` |
| A closed account cannot finish a request it had begun | `api.test.ts`: `a closed account cannot finish…` |
| An admin's new password wins over a change under way | `api.test.ts`: `an admin’s new password always wins…` |
| Nothing of one person reaches the next on the same screen | `web.e2e.ts`: `a list that arrives after signing out…` |
| A closed account or a new password ends every session | `api.test.ts`: `an admin adds a person, who has to choose a password…`. `web.e2e.ts`: `an admin adds a volunteer…` |
| The overview is counts only, for one organisation, and only for an account with the right | `packages/db/test/overview.test.ts`, all eight tests. `apps/api/test/overview.test.ts`: `the overview adds up over two countries…`. `web.e2e.ts`: `the overview adds up…` |
| An area sees who has its food, and names only of people it may see | `apps/api/test/overview.test.ts`: `an area sees who has the food…`, `a name that row security hides…`. `web.e2e.ts`: `a dispatcher sees who has the food now…` |
| A note reaches whoever acts next, once, and only its own person reads it | `packages/db/test/notes.test.ts`, all five tests. `apps/api/test/notes.test.ts`, all nine tests. `web.e2e.ts`: `a dispatcher sees that it is their turn…` |
| Lists, totals and the overview read only the rows they need | `speed.test.ts`, all eight tests |
| An offer written offline is sent once, and is never lost | `web.e2e.ts`: `an offer written without a connection…`, `two signs of a returning connection…` |
| A message whose reading broke can be sent again | `api.test.ts`: `a message whose reading broke…` |
| The page works from the keyboard, at 320 pixels and with wider text | `web.e2e.ts`: `the whole approval works from the keyboard…`, `the smallest screens…` |
| A spreadsheet cannot run a cell as a formula | `csv.test.ts` |
| Offers end on time, and never after pickup | `workflow.test.ts`: `the timer waits until an offer is due`, `a run nobody picks up goes back to the list…`. `api.test.ts`: `the timer frees a run that nobody picked up…` |
| One run, one volunteer | `api.test.ts`: `two volunteers take the same run at the same moment…` |
| The log holds no message, name, phone or token | `log.test.ts`. `api.test.ts`: `each request leaves one line with its trace id…` |
| Containers start, are not root and cannot write to their disk | The `image` job in CI |
| A retry never makes a second offer | `api.test.ts`: `the same offer sent twice is one offer and one model call` |
| Every kind of food clears, waits or stops as its pack says, and no review moves a limit | `food.test.ts`. `api.test.ts`: `food that is not bread goes from a held offer…`. `safety-locks.test.ts`: `food that is not bread is stored as ALLOW only with a temperature…` |
| No reader fills in a temperature | `food.test.ts`: `a reader can say "in the fridge"…` |
| Hidden instructions change nothing | `gateway.test.ts`: `instructions inside photos and messages are flagged…`. `api.test.ts`: `text that reads like an order is shown to the dispatcher and to nobody else…`. Evals T10 |
| A stand-in is never shown as a model | `adapters.test.ts`: `environment: no key means the offline mock…`, `a live gateway does not quietly fall back to the mock` |

## Do the tests notice a fault?

Faults were put into a copy of the code on purpose. Broken database locks, times shown in UTC, a dead button and unescaped text each made a test fail. A saved eval report shown as new was missed at first. That test was rewritten, and the same fault now makes it fail.

## Not tested

- A live model call. The adapters have only seen hand-written answers.
- A real iPhone or Android phone. The iPhone app is built and walked through on a simulated iPhone for every change, in both languages, with the accessibility audit of Xcode.
- Real speech, photos, messages, storage and data regions.
- Load, and many people changing one offer at once.
- A person using a screen reader. axe finds only part of what they would.
- Whether the rules are right. That needs a food-safety expert.
