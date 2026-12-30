# The plan: food from any source to any destination

Written on 27 December 2026 at commit `5420d6e`. **Nothing here is built yet unless [implementation.md](implementation.md) says so.**

The aim: a version that people can really try, on made-up data, in more than one area and country.

## The order

One small pull request for each part, with its tests, merged when every check is green. Part 5 was built before part 4, because GitHub's queue for Macs was long.

| Part | What changes | Decision |
|---|---|---|
| 1 | Many sources and destinations in one area | [ADR 0022](../adr/0022-any-source-any-destination.md) |
| 2 | People can ask to join, with a short training | [ADR 0023](../adr/0023-people-can-ask-to-join.md) |
| 3 | A second code on arrival, and the food is judged again | [ADR 0024](../adr/0024-a-code-at-both-doors.md) |
| 4 | The iPhone and Android apps catch up | None needed |
| 5 | One overview across areas and countries, and an operations page | [ADR 0025](../adr/0025-one-overview.md) |
| 6 | Contact details hidden, and a free model can be tried | [ADR 0026](../adr/0026-hide-contact-details.md) |
| 7 | A place online, and a practice area | [ADR 0027](../adr/0027-one-small-place-to-run-it.md) |
| 8 | An inbox and web push | [ADR 0028](../adr/0028-notes-wait-in-the-database.md) |

## What is the owner's

- The hosting accounts, and any key.
- Real messages to people.
- The sign-off of a food-safety expert, for the rules and the training cards.
- Real places and real people. Until then every name is invented.

Security work is tracked separately.

## The files

- [Scope](scope.md): what is in and what is out
- [Sprints](sprints.md): goal, items and "done when" of each part
- [Implementation plan](implementation-plan.md): steps, files, order, roll back
- [Implementation design](implementation-design.md): tables, commands, routes, screens
- [Implementation](implementation.md): what exists today
- [Tests](tests.md): what is covered and what each part adds
- [Handoff](handoff.md): commands, where things are, what to check
- [Gap analysis](gap-analysis.md): what was asked for against today
- [Progress](../progress.md), for the owner, in Arabic
