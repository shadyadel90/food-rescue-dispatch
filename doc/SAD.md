# System architecture, Bilhana

Canonical AKF architecture view. Detail and diagrams stay in [docs/architecture.md](../docs/architecture.md). Decisions stay in [docs/adr/](../docs/adr/README.md). This file links them; it does not replace them.

## Context

```mermaid
flowchart LR
  Baker[Donor message] --> Reader[Reader draft]
  Reader --> Person[Person confirms]
  Person --> Rules[Rules and pack]
  Rules --> Dispatch[Dispatcher]
  Dispatch --> Charity[Charity]
  Charity --> Volunteer[Volunteer and code]
  Rules --> Pg[(Postgres RLS and locks)]
```

One codebase. Domain package imports nothing outside itself. The gateway never calls rules. The API never writes a rule result.

## Containers

| Container | Path | Role |
|---|---|---|
| Domain | `packages/domain` | Rules, packs, workflow, reconcile |
| AI gateway | `packages/ai` | Schema, repair, evidence drop, quota, injection scan, offline reader |
| Database | `packages/db` | Migrations, scope, RLS |
| Platform | `packages/platform` | Passwords, tokens, residency names, logs |
| API | `apps/api` | HTTP `/v1`, sessions, admin |
| Web | `apps/web` | Five roles, offline outbox |
| Demo | `apps/demo` | Static page, real packages, memory instead of Postgres |
| iPhone | `ios/` | Same API; run on a simulator |
| Evals | `evals/` | 63 typed cases |

## Safety layers

1. Types: rules read `lines`, never `draftLines`. [ADR 0001](../docs/adr/0001-rules-decide-models-draft.md)
2. Workflow: one `applyCommand` table. [ADR 0002](../docs/adr/0002-one-workflow-function.md)
3. Postgres: dispatch needs Allow and approval for the same facts. [ADR 0003](../docs/adr/0003-second-lock-in-postgres.md)

Judgements carry `seen`. [ADR 0020](../docs/adr/0020-seen-facts.md)

## Data and tenancy

Every tenant table carries `tenant_id`, `region_id`, `country_code`. RLS is enabled and forced. [ADR 0004](../docs/adr/0004-row-security-by-scope.md). Snapshot: [SCHEMA.sql](./SCHEMA.sql). Live migrations: `packages/db/migrations/001`–`013`.

Logins: `frd_app`, `frd_rules`, `frd_ai`, plus timer and audit readers added later. See [packages/db/README.md](../packages/db/README.md).

## API

HTTP contract: [API.yaml](./API.yaml). Actual prefix is `/v1`, plus `/healthz` and `/readyz`. Offer lists use a `before` cursor. Offer audit returns one offer's chain by `seq`.

## Readers

Pluggable providers. No key means the offline keyword reader, labelled mock. [ADR 0006](../docs/adr/0006-pluggable-readers.md). Evidence must appear in the message. [ADR 0007](../docs/adr/0007-evidence-for-every-value.md). Failed evals stay published. [ADR 0008](../docs/adr/0008-publish-failed-evals.md).

The offline reader now abstains on a quantity unless one definite count is stated. It is still not a model.

## Multi-region cloud and data residency (blueprint)

**Nothing is deployed.** [docs/handoffs/runbook.md](../docs/handoffs/runbook.md) is local only. [ADR 0019](../docs/adr/0019-a-release-for-each-merge.md): a merge makes a downloadable release, not a deployment.

What the code already names:

| Country | Demo residency label | Profile |
|---|---|---|
| EG | `me-central` | `packages/domain/src/locale.ts` |
| DE, GB | `eu-central` | same |
| US | `us-east` | same |

`packages/platform/src/residency.ts` maps a country to env var `FRD_DATABASE_URL_<REGION>`, queue `frd-<region>-notifications`, and buckets `frd-<region>-quarantine` / `frd-<region>-clean`. These are names only.

Target topology, not built:

```mermaid
flowchart TB
  subgraph me [me-central]
    EgApi[API] --> EgDb[(Postgres EG)]
  end
  subgraph eu [eu-central]
    EuApi[API] --> EuDb[(Postgres EU/GB)]
  end
  subgraph us [us-east]
    UsApi[API] --> UsDb[(Postgres US)]
  end
  Baker --> EgApi
  Baker --> EuApi
  Baker --> UsApi
```

Rules for a later rollout:

- One database per residency label. No cross-region replica of offer rows.
- Object storage and queues stay in the same label as the tenant.
- An unknown country is an error. It never falls back to another pack. [docs/architecture.md](../docs/architecture.md)
- Residency labels are demo routing choices, not a legal finding.
- Backups, monitoring, and a privacy review are required before a pilot and are not done.

New countries need a profile, a pack, strings, and possibly a new residency check in a migration. [docs/handoffs/developer.md](../docs/handoffs/developer.md#add-a-country)

## ADR index

| ADR | Decision |
|---|---|
| [0001](../docs/adr/0001-rules-decide-models-draft.md) | Rules decide, a model only drafts |
| [0002](../docs/adr/0002-one-workflow-function.md) | One workflow function |
| [0003](../docs/adr/0003-second-lock-in-postgres.md) | Second lock in Postgres |
| [0004](../docs/adr/0004-row-security-by-scope.md) | Row security by scope |
| [0005](../docs/adr/0005-policy-packs.md) | Versioned packs |
| [0006](../docs/adr/0006-pluggable-readers.md) | Pluggable readers |
| [0007](../docs/adr/0007-evidence-for-every-value.md) | Evidence for every value |
| [0008](../docs/adr/0008-publish-failed-evals.md) | Publish failed evals |
| [0009](../docs/adr/0009-run-typescript-directly.md) | Run TypeScript in Node |
| [0010](../docs/adr/0010-one-page-demo.md) | One-page demo |
| [0011](../docs/adr/0011-offline-outbox.md) | Offline outbox |
| [0012](../docs/adr/0012-audit-chain-in-postgres.md) | Audit chain in Postgres |
| [0013](../docs/adr/0013-two-people-and-a-timer.md) | Two people and a timer |
| [0014](../docs/adr/0014-running-it.md) | Running outside a laptop |
| [0015](../docs/adr/0015-the-web-app.md) | One web app |
| [0016](../docs/adr/0016-admin-panel.md) | Admin panel |
| [0017](../docs/adr/0017-stillwarm.md) | Name Stillwarm, replaced by 0022 |
| [0021](../docs/adr/0021-all-food.md) | All kinds of food |
| [0022](../docs/adr/0022-bilhana.md) | Name Bilhana |
| [0023](../docs/adr/0023-calm-look.md) | Calm look |
| [0018](../docs/adr/0018-one-iphone-app.md) | One iPhone app |
| [0019](../docs/adr/0019-a-release-for-each-merge.md) | Release, no deployment |
| [0020](../docs/adr/0020-seen-facts.md) | Seen facts |

## Not built

Deployment, message provider, live traffic routing, payment, live model, iPhone app on a real phone, expert-approved packs.
