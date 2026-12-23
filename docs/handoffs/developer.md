# Developer handoff

State on 23 December 2026. Start with the [README](../../README.md), then the [architecture](../architecture.md).

## First hour

1. `npm install`, then `npm run demo`. Run the Alexandria sample from message to receipt, then try the attacks on the Rules view.
2. Read `packages/domain/src/rules.ts` and `workflow.ts`. Everything else serves these two.
3. `npm test`. It needs the Postgres 16 server programs, and Chromium for the last part.

## Things that look odd but are meant

- **`draftLines` and `lines` are separate.** The rules never read a draft.
- **A refused command still returns the offer.** A wrong code is counted, so the offer has changed.
- **`npm run evals` fails.** The offline reader invents facts in 5 of 35 held-out cases. Do not tune it on those cases.
- **No enums or parameter properties.** Node strips types and cannot run them.
- **The demo bundles the real packages.** A change in `packages/domain` changes the page.

## Add a country

1. Add a profile to `COUNTRY_PROFILES` in `packages/domain/src/locale.ts`.
2. Write a pack in `packages/domain/src/packs`, with sources, the date you read them, and what you could not confirm. Register it in `packs/index.ts`.
3. If it needs a new data region, add the region to the check on `regions.residency` in a new migration, and to `ResidencyRegion`.
4. Add tests for what differs, and at least three eval cases in the local language.
5. Have a qualified person in that country approve the pack before any real food moves.

## Add or change a rule

Write the failing test first. Change `rules.ts`, add the reason to `reasons.ts` in both languages, raise the version of every pack it touches, and update the [test plan](../test-plan.md).

## Known gaps, most important first

1. A careless person can confirm a wrong draft. See the evals.
2. No live model has been tried.
3. The iPhone module has not been compiled.
4. Limits, queues and dead addresses in `packages/platform` live in memory.
5. There is no session refresh, so a person signs in again when the session ends.
6. Expiry is a command. Nothing runs it on a timer yet.
