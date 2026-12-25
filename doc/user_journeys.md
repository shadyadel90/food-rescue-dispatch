# User journeys — Stillwarm

Screen-to-API map for the signed-in web app and the same commands on iPhone. Demo walkthrough uses the same domain packages in memory.

API contract: [API.yaml](./API.yaml). Words: `apps/web/src/words.ts`, `packages/ui/src/strings.ts`.

Every signed-in call sends `Authorization: Bearer`. Lists show loading, empty, error and offline.

## Sign in

1. Person opens the app, chooses language.
2. `POST /v1/sessions` with branch, login, password.
3. `GET /v1/me`. If `mustChange`, only password change is allowed: `POST /v1/me/password`.

## Donor: message to confirmed facts

1. Donor writes a message, optional staged photos. Offline, the message waits in the outbox. [ADR 0011](../docs/adr/0011-offline-outbox.md)
2. `POST /v1/offers` with `clientKey`. Reader drafts. Status `READ_BACK` or `NEEDS_INFO`.
3. Donor checks pencil draft, fills missing facts, confirms. `POST /v1/offers/{id}/commands` `{ type: confirmFacts, lines, seen }`.
4. Rules run. Allow → `IN_REVIEW`. Hold → `ON_HOLD`. Block → `BLOCKED`.

## Dispatcher: approve

1. `GET /v1/offers` open list, cursor `before`.
2. Read reasons. Optional quality check on Hold.
3. `approve` with `seen`. Same person who stated facts cannot approve. [ADR 0013](../docs/adr/0013-two-people-and-a-timer.md)
4. Status `OFFERED`.

## Charity

1. Sees approved offers only.
2. `charityRespond` accept all, accept part, or decline.

## Volunteer

1. `claim` an accepted run.
2. Donor reads `GET /v1/offers/{id}/handover-code`.
3. Volunteer `handover` with code, counts, spoilage, packaging.
4. Five wrong codes lock the handover.

## Charity receive

`receive` with received or rejected. Record cannot close without a named receiver. If nobody signs within 120 minutes, the dispatcher sees it and can send `closeUnconfirmed` with a reason.

## Admin

Surface: people and branches.

| Screen | API |
|---|---|
| People list | `GET /v1/admin/people` |
| Add person | `POST /v1/admin/people` |
| Change person | `PATCH /v1/admin/people/{id}` |
| New password | `POST /v1/admin/people/{id}/password` |
| Branches | `GET/POST /v1/admin/branches`, `PATCH /v1/admin/branches/{id}` |
| Admin log | `GET /v1/admin/log` |

## Dispatcher extras

`GET /v1/totals`, `GET /v1/offers.csv`, `GET /v1/offers/{id}/audit`, `GET /v1/quota`, `GET /v1/policy-pack`.

## Async states

Loading, empty, failed (with trace id), offline (donor may still queue an offer). A late answer after sign-out is dropped (`turn`).
