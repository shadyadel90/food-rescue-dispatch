# Architecture

One codebase, one database and one workflow function. Parts are separated by what they are allowed to do.

```mermaid
flowchart LR
  B[Baker's message] --> G[AI gateway]
  G -->|draft and warnings| W[Workflow]
  P[A person confirms] -->|facts| W
  W --> R[Rules and policy pack]
  R -->|Allow, Hold, Block| W
  D[Dispatcher] -->|approve| W
  W --> L[(Postgres: row security and safety locks)]
```

## Three layers between a message and a delivery

1. **The type of the data.** A reader writes to `draftLines`. The rules read only `lines`, which a person fills by confirming.
2. **The workflow.** `applyCommand` holds one table of who may do what and in which status. No row lets a model confirm or approve. Approval runs the rules again with the current time.
3. **The database.** A trigger refuses every step from the offer to the charity up to pickup unless there is an Allow result and a dispatcher's approval for the same facts and the same destination. The app's own login cannot write a rule result.

A bug in one layer still meets the next. The tests attack each layer on its own.

## Life of an offer

```mermaid
stateDiagram-v2
  [*] --> CAPTURED
  CAPTURED --> READ_BACK: reader drafts
  CAPTURED --> NEEDS_INFO: something is missing
  NEEDS_INFO --> IN_REVIEW: Allow
  NEEDS_INFO --> ON_HOLD: Hold
  NEEDS_INFO --> BLOCKED: Block
  READ_BACK --> IN_REVIEW: Allow
  READ_BACK --> ON_HOLD: Hold
  READ_BACK --> BLOCKED: Block
  ON_HOLD --> IN_REVIEW: fact or check recorded
  IN_REVIEW --> OFFERED: dispatcher approves
  OFFERED --> ACCEPTED: charity accepts
  OFFERED --> IN_REVIEW: a no, or no answer, and another place is left
  OFFERED --> DECLINED: a no, and none is left
  ACCEPTED --> CLAIMED: volunteer takes the run
  CLAIMED --> PICKED_UP: right code, food looks fine
  PICKED_UP --> RECEIVED: judged by the real time on the way, late lines refused
  PICKED_UP --> REJECTED: every line refused
  PICKED_UP --> CANCELLED: nobody signed, dispatcher gives a reason
```

This is the main path. Every status up to `CLAIMED` can also fall back to Hold or Block when a new fact arrives, and can expire or be cancelled. The full list is in `003_safety_locks.sql` and `014_late_receipts.sql`.

## Inside the gateway

Scan for hidden instructions, look in the cache, check quota, call a provider, check the answer against the schema, repair once, fail over, remove any value whose quoted evidence is not in the message, hand the draft to a person. Every step lands in the trace that the demo shows. The cache and the breakers live in one gateway object, shared by all requests to one process. The demo page runs with no cache. Cost is a whole number of micro-USD.

The request carries no tools, so a model has nothing to approve or dispatch with.

## Many countries

| Differs by country | Where it lives |
|---|---|
| Food rules, allergen list, sources | `packages/domain/src/packs` |
| Time zone, language, money, distance unit, data region | `COUNTRY_PROFILES` in `packages/domain/src/locale.ts` |
| Rows a person can see | `tenant_id`, `region_id`, `country_code` on every table that holds a tenant's data |
| Queue and storage names | `packages/platform/src/residency.ts` |

An unknown country is an error. It never falls back to another country's rules.

To add one, see the [developer handoff](handoffs/developer.md#add-a-country).

## Not built

No deployment, no message provider, no route planning with live traffic, no payment. The region map decides names only. The iPhone app runs on a simulated iPhone and has not been on a real one.
