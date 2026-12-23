# Runbook

Local use only. Nothing is deployed.

## Start and stop

| To | Run |
|---|---|
| Open the demo | `npm run demo`, then http://localhost:4173. Set `PORT` to change it |
| Start the API | `npm run api:dev`, on port 8787. Logins are printed |
| Check it is up | `curl http://127.0.0.1:8787/healthz` |
| Stop either | Ctrl+C. The throwaway database is deleted |

## Use a real model

1. Put `ANTHROPIC_API_KEY` in your shell. Never commit it. `.env` is ignored by git, but nothing loads it for you: run `node --env-file=.env evals/run.ts`.
2. Check the prices in `packages/ai/src/node.ts`. They were copied on 23 December 2026.
3. Run the evals first. **This costs money.** They stop at `FRD_EVAL_MAX_MICRO_USD`, 2 US dollars unless you change it.
4. The report says `live`. If it says `mock`, the key was not seen.

Daily limits for each tenant are `FRD_MAX_CALLS_PER_DAY` and `FRD_MAX_MICRO_USD_PER_DAY`.

## When something goes wrong

| You see | It means | Do this |
|---|---|---|
| The offer waits in `NEEDS_INFO` with no draft | Every reader failed, or the quota is used up | Type the facts in by hand. The rules work the same |
| `quota_exceeded` | The tenant's daily limit | Look at `GET /v1/quota`. Raise the limit only if the use is real |
| `breaker_open` in the trace | A reader failed several times and is being skipped | Wait. It is tried again by itself |
| `handover_locked` | Five wrong codes | A dispatcher sends a new code, after checking who is at the door |
| `rules_not_allow` on approval | The answer changed since the check, often because of the time | Read the new reason. There is no way round it |
| `permission denied` or no rows from Postgres | No scope was set for the transaction | Use the client in `packages/db`, never a bare connection |
| `initdb` not found | Postgres server programs are missing | Install Postgres 16, or set `PG_BIN` |
| Browser tests cannot start | No Chromium | Set `CHROMIUM_PATH` |

## If unsafe food was allowed

1. Stop the run by phone. The app is not the fastest way to reach a volunteer.
2. Keep the record. History, results and approvals cannot be changed, and hold the facts, the pack version and who confirmed.
3. Add the message to the evals before changing any code.

## Before a real pilot

A qualified person has approved the pack. A live reader meets the eval targets. Someone has been named to answer the phone. Backups, monitoring and a privacy review exist. **None of these is done.**
