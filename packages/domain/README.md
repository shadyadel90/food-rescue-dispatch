# @frd/domain

Decides whether food may move. Pure functions: no clock, no network, no database and no model. The caller passes the time in.

| File | What it does |
|---|---|
| `rules.ts` | `evaluateRules(lines, pack, context)` answers Allow, Hold or Block, with a result for every rule |
| `workflow.ts` | `applyCommand(offer, command, actor, context)`, the only way to change an offer |
| `packs/` | Rules by country, with sources and unconfirmed points |
| `reconcile.ts` | Turns a reader's draft into lines, warnings and at most two questions |
| `reasons.ts` | Every reason in Arabic and English |
| `time.ts`, `locale.ts`, `geo.ts` | Local time, country profiles, distance |

A missing fact is `null` and leads to Hold. It is never guessed. `npm run check:boundaries` fails if this package imports anything outside itself.
