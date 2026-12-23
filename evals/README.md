# Evals

```sh
npm run evals
```

Runs 48 typed cases through the real gateway, workflow and rules, then writes `results/stub.md` and `results/stub.json`. **It exits with 1 while any target is missed, and it does today.**

- `dev`: the 13 kick-off scripts. The offline reader was written with these in view.
- `holdout`: 35 cases written afterwards in other words. Never tune the reader on them.

Each case is run twice, with a person who answers truthfully and one who confirms whatever they are shown.

The saved results come from the offline keyword reader, so they are **not** a measure of any model. A model run needs a key and costs money.
