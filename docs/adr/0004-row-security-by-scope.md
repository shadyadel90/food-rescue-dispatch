# 0004. Row security by tenant, region and country

**Accepted, 23 December 2026**

## Why a decision was needed

Many bakeries and charities share tables. One missing filter would show one group's offers to another.

## Decision

Every table with a tenant has forced row security on `tenant_id`, `region_id` and `country_code`. Offers, parties and people also check the branch path. The scope is set for one transaction only, so it cannot stay on a pooled connection. No scope means no rows.

## Rejected

- **Filter in each query.** Safe until someone forgets.
- **A database for each tenant.** Strong, but heavy for many small charities. A separate database for each data region is still the plan.

## What it costs

Every query needs a scope, including support work. Reports across regions need their own path, which is not built.
