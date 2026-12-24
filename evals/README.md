# Evals

```sh
npm run evals
```

Runs 48 typed cases through the real gateway, workflow and rules, then writes a report to `results/`: `stub` for the offline reader, `live-` and the reader's name for a model. **It exits with 1 while a target that blocks release is missed.** Invented facts and unsafe Allow are those targets. Other misses stay in the report.

- `dev`: the 13 kick-off scripts. The offline reader was written with these in view.
- `holdout`: 35 cases written afterwards in other words. Never tune the reader on them.

Each case is run twice, with a person who answers truthfully and one who confirms whatever they are shown.

The saved results come from the offline keyword reader, so they are **not** a measure of any model. A model run needs a key and costs money. It stops with no report when it reaches `FRD_EVAL_MAX_MICRO_USD`, 2 US dollars unless you change it.
