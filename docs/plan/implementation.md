# Implementation: what exists today

27 December 2026. Each part updates this page when it lands. [What was measured](../status.md).

| Area | Today | Decision |
|---|---|---|
| Path of an offer | One function with 15 states. A person confirms, rules answer, a second person approves, a charity accepts, a volunteer carries | [0002](../adr/0002-one-workflow-function.md), [0013](../adr/0013-two-people-and-a-timer.md) |
| Rules | 27 kinds of food, four demo packs: Egypt, EU, UK, US | [0005](../adr/0005-policy-packs.md), [0021](../adr/0021-every-kind-of-food.md) |
| Second lock | Postgres refuses a move without a result and an approval for the same facts | [0003](../adr/0003-second-lock-in-postgres.md) |
| Who sees what | Organisation, region and country, then the branch, then the place of a donor or charity person | [0004](../adr/0004-row-security-by-scope.md) |
| Places | Many sources and destinations for each branch. The nearest that fits is proposed, a dispatcher decides, a "no" goes to the next | [0022](../adr/0022-any-source-any-destination.md) |
| Joining | An admin adds each person | Part 2, [0023](../adr/0023-people-can-ask-to-join.md) |
| Code | Four digits at the pickup, made by the server, shown to the donor | Part 3, [0024](../adr/0024-a-code-at-both-doors.md) |
| Clients | Web, iPhone and Android, in English and Arabic | [0015](../adr/0015-the-web-app.md), [0018](../adr/0018-one-iphone-app.md) |
| Totals | One area, 14 days, with a CSV | Part 5, [0025](../adr/0025-one-overview.md) |
| Reader | Offline keywords. Two live adapters that were never called | Part 6, [0026](../adr/0026-hide-contact-details.md) |
| Running it | On one computer or in containers | Part 7, [0027](../adr/0027-one-small-place-to-run-it.md) |
| Notes to people | An interface and an unused table | Part 8, [0028](../adr/0028-notes-wait-in-the-database.md) |

## Parts that landed

**Part 1, places** ([ADR 0022](../adr/0022-any-source-any-destination.md)), 27 December 2026.

- `packages/domain/src/destinations.ts` ranks the places. `workflow.ts` has `setDestination`, `noAnswer` and a "no" that goes on.
- `017_places.sql`: types, foods, hours, the place of a person, row security by place, the destination in results and approvals, people served.
- Routes for the choices, people served and the places of an admin. Web screens for all three, in both languages.
- Made-up data: Alexandria has four sources and four destinations. The other areas have one of each, and work as before.
- No phone code changed. Their words file has the new texts.
