# 0008. Failed evals are shown and stop a release

**Accepted, 23 December 2026**

## Why a decision was needed

An average score hides the one unsafe loaf. A demo is also tempted to show only what works.

## Decision

Six targets, each with its own number. Safety is counted, never averaged. Held-out cases are reported apart and are not used for tuning. `npm run evals` exits with 1 while a target that blocks release is missed: unsafe offers allowed, or invented facts. It also fails when a hidden instruction changes a result, when a lying reader gets past a person who corrects it, and when any case had no reading. A run that reaches its budget stops with no report. The page shows the same table.

## Rejected

- **One overall score.** It would look better and say less.
- **Tune on the held-out misses until they pass.** Then they measure nothing.

## What it costs

The command fails while a release-blocking target is missed. After the offline reader stopped inventing held-out quantities, those two blocking counts can pass. Non-blocking misses, and a live model, are still unmeasured or unmet. A model may do better than the keyword reader, but that has not been measured.
