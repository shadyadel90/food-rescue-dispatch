# 0019. A release for each merge, and no deployment

**Accepted, 23 December 2026**

## Why a decision was needed

The owner asked for continuous delivery, and also for nothing public and nothing that can be billed.

## Decision

Each merge into `main` that passes every test becomes a GitHub release, `v0.2.<run number>`. It holds the demo page, the container image and their checksums. The image is saved after it was started and checked, so what ships is what was checked.

Nothing is deployed. The demo page is ready for three free hosts, and only the owner can switch one on ([how](../hosting.md)).

A release that has begun is left to finish. Older runs of a pull request are cancelled.

## Rejected

- **A container registry.** Private storage there counts toward a bill.
- **Tags made by hand.** One more step to forget, and the owner asked for delivery that runs by itself.
- **Holding releases until the evals pass.** They would never start. The notes of each release say that it is not for real food.

## What it costs

A long list of releases, and three or four minutes of Actions time for each merge. Old releases can be deleted by hand.
