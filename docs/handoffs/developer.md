# Developer handoff

State on 23 December 2026. Start with the [README](../../README.md), then the [architecture](../architecture.md).

## First hour

1. `npm install`, then `npm run app`. Sign in as the donor in one window and the dispatcher in another, and move one offer. Then `npm run demo` and try the attacks on the Rules view.
2. Read `packages/domain/src/rules.ts` and `workflow.ts`. Everything else serves these two.
3. `npm test`. It needs the Postgres 16 server programs, and Chromium for the last part. See the README for a Mac.

## Things that look odd but are meant

- **Some commands need `seen`.** It is the version of the facts on the person's screen ([why](../adr/0020-seen-facts.md)).
- **`draftLines` and `lines` are separate.** The rules never read a draft.
- **A refused command still returns the offer.** A wrong code is counted, so the offer has changed.
- **`npm run evals` can pass the release-blocking targets.** The offline reader must not invent a fact. Held-out cases stay unused for tuning. Remaining misses are unread fields and one question taken for an offer.
- **No enums or parameter properties.** Node strips types and cannot run them.
- **A person's request is checked twice.** Once when it arrives, and again in the transaction that saves it.
- **`turn` in the web app and the iPhone app.** It goes up with each sign-in, so a late answer is dropped.
- **After changing a word,** run `npm run ios:words`. After changing what the API sends, run `npm run ios:fixtures`. A test tells you.
- **The demo bundles the real packages.** A change in `packages/domain` changes the page.

## Add a country

A country in the European Union already has a pack. It needs step 1, and steps 4 to 6 where they apply.

1. Add a profile to `COUNTRY_PROFILES` in `packages/domain/src/locale.ts`. A new data region also goes in `ResidencyRegion` and, by a new migration, in the check on `regions.residency`.
2. Write a pack in `packages/domain/src/packs`, with sources, the date you read them, and what you could not confirm. Register it in `packs/index.ts`.
3. Add the pack's words to `packages/ui/src/strings.ts`, in both languages: its name under `packs`, its open points under `open`, and any new note. **The Rules view breaks without them, and the type check does not notice.** The browser tests do.
4. If dates there are written month first, change `reconcile.ts`, which does that for the US only.
5. For eval cases, add the country to `evals/cases.ts` and `PLACE` in `evals/suite.ts`. Write at least three cases.
6. To show it in the demo, add it to `PLACES` in `apps/demo/src/engine.ts`. For the API's logins and sample data, add it to `apps/api/src/seed.ts` and `sample.ts`.
7. Have a qualified person in that country approve the pack before any real food moves.

A language other than Arabic or English is more work: the reading schema, the offline reader, `reasons.ts` and every string file know only those two.

## Add or change a rule

Write the failing test first. Change `rules.ts`, add the reason to `reasons.ts` in both languages, raise the version of every pack it touches, and update the [test plan](../test-plan.md).

## Known gaps, most important first

1. A careless person can confirm a wrong draft. See the evals.
2. No live model has been tried.
3. The iPhone app was built and tested on a simulator in #37. Its form cannot ask for a temperature or about milk yet.
4. Limits, queues and dead addresses in `packages/platform` live in memory.
5. There is no session refresh, so a person signs in again when the session ends.
6. The API does not accept a warning raised by a person.
7. An admin has one password and no second factor.
