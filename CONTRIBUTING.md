# Contributing

## Branches

Branch from `main` and merge back with a merge commit, so each piece of work stays readable. Names: `feat/`, `fix/`, `design/`, `docs/`.

## Commits

One change each. The first line says what the change does, as an order: "Refuse a late approval". The body says why, when the reason is not plain. Never rewrite or backdate a commit that others may have.

## Pull requests

Use the [template](.github/pull_request_template.md). Before asking for review:

1. `npm test` passes.
2. A changed rule has a test that fails without it, and its row in the [test plan](docs/test-plan.md) is up to date.
3. A changed prompt, reader or schema has a fresh `npm run evals`, with the report committed. Say if a number got worse.
4. A decision that would be hard to reverse has an [ADR](docs/adr/README.md).

A pull request that touches approval, sign-in or the offline queue is reviewed before it is merged.

A merge into `main` becomes a [release](https://github.com/shadyadel90/food-rescue-dispatch/releases) once it is green.

A review is labelled as what it is. An AI review says "AI review" and never counts as a person's approval.

## Rules that do not bend

- `packages/domain` imports nothing outside itself. `npm run check:boundaries` checks it.
- No flag, role or parameter may skip a rule.
- A reader never confirms, approves or dispatches.
- Held-out eval cases are never used to tune the reader. If you look at one to fix something, move it to `dev` and write a new one.
- No keys, real people or real addresses anywhere, tests included.

## Comments

Say why, not what. If a comment repeats the code, delete it.
