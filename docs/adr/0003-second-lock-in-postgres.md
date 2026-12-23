# 0003. A second safety lock in Postgres

**Accepted, 23 December 2026**

## Why a decision was needed

Code has bugs, and someone will one day write a script against the database.

## Decision

Triggers refuse a dispatch that has no Allow result and no dispatcher's approval for exactly the same facts. Three logins split the power: `frd_app` cannot write rule results, `frd_rules` can only add them, `frd_ai` can only add readings and costs. Results, approvals and history are append only.

## Rejected

- **Trust the code alone.** One missed check would be enough.
- **Put every rule in SQL.** Two full copies of the rules would drift. The trigger repeats only the hardest facts.

## What it costs

A new status or a changed fact shape needs a migration as well as code. Someone with the database owner's login can still drop a trigger.
