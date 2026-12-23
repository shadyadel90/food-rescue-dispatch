# Developer handoff

State on 23 December 2026. Start with the [README](../../README.md), then the [architecture](../architecture.md).

## First hour

1. `npm install`, then `npm run demo`. Run the Alexandria sample from message to receipt, then try the attacks on the Rules view.
2. Read `packages/domain/src/rules.ts` and `workflow.ts`. Everything else serves these two.
3. `npm test`. It needs the Postgres 16 server programs, and Chromium for the last part. See the README for a Mac.

## Things that look odd but are meant

- **`draftLines` and `lines` are separate.** The rules never read a draft.
- **A refused command still returns the offer.** A wrong code is counted, so the offer has changed.
- **`npm run evals` fails.** The offline reader invents facts in 5 of 35 held-out cases. Do not tune it on those cases.
- **No enums or parameter properties.** Node strips types and cannot run them.
- **The demo bundles the real packages.** A change in `packages/domain` changes the page.

## Add a country

A country in the European Union already has a pack. It needs step 1, and steps 4 to 6 where they apply.

1. Add a profile to `COUNTRY_PROFILES` in `packages/domain/src/locale.ts`. A new data region also goes in `ResidencyRegion` and, by a new migration, in the check on `regions.residency`.
2. Write a pack in `packages/domain/src/packs`, with sources, the date you read them, and what you could not confirm. Register it in `packs/index.ts`.
3. Add the pack's words to `apps/demo/src/strings.ts`, in both languages: its name under `packs`, its open points under `open`, and any new note. **The Rules view breaks without them, and the type check does not notice.** The browser tests do.
4. If dates there are written month first, change `reconcile.ts`, which does that for the US only.
5. For eval cases, add the country to `evals/cases.ts` and `PLACE` in `evals/suite.ts`. Write at least three cases.
6. To show it in the demo and the API's demo logins, add it to `PLACES` in `apps/demo/src/engine.ts` and to `apps/api/src/seed.ts`.
7. Have a qualified person in that country approve the pack before any real food moves.

A language other than Arabic or English is more work: the reading schema, the offline reader, `reasons.ts` and every string file know only those two.

## Add or change a rule

Write the failing test first. Change `rules.ts`, add the reason to `reasons.ts` in both languages, raise the version of every pack it touches, and update the [test plan](../test-plan.md).

## Known gaps, most important first

1. A careless person can confirm a wrong draft. See the evals.
2. No live model has been tried.
3. The iPhone module has not been compiled.
4. Limits, queues and dead addresses in `packages/platform` live in memory.
5. There is no session refresh, so a person signs in again when the session ends.
6. Expiry is a command in the workflow. Nothing runs it on a timer, and the API does not accept it, or a warning raised by a person.
