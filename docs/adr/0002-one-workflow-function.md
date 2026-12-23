# 0002. One workflow function in one codebase

**Accepted, 23 December 2026**

## Why a decision was needed

The API, the dashboard and the demo all move offers. If each holds its own copy of the steps, they drift, and the drift is a safety fault.

## Decision

`applyCommand(offer, command, actor, context)` is the only way to change an offer. It is pure, and takes the time as input. The API and the demo both call it. Packages stay in one repository, with a check that keeps `packages/domain` free of imports.

## Rejected

- **A service for each step.** It adds a network between steps that must agree, for a load nobody has measured.
- **A workflow engine.** Worth another look when timers and retries across days are needed.

## What it costs

The API has to load, change and store an offer in one transaction. Parts cannot be scaled apart until they are split.
