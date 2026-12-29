# Runbook

Local use only. Nothing is deployed.

## Start and stop

| To | Run |
|---|---|
| Open the demo | `npm run demo`, then http://localhost:4173. Set `PORT` to change it |
| Start the API for development | `npm run app`, on port 8787. Logins are printed |
| See the sample data without starting anything | `npm run seed:demo` |
| Fill a database of your own | `FRD_ADMIN_DATABASE_URL=... npm run seed:demo`. It refuses one that already has data |
| Start it in containers, and keep the data | `npm run up`. It writes passwords to `.env` and prints the demo login |
| Start a released build | In a checkout of its tag: `docker load -i stillwarm-server.tar.gz`, then `npm run up -- --no-build` |
| Check it can work | `curl http://127.0.0.1:8787/readyz` |
| Read the log of the containers | `docker compose logs api` |
| Stop the containers | `docker compose down`. Add `-v` to delete the data |
| Stop either | Ctrl+C. The throwaway database is deleted |

## Set up a real organisation

Set these for `apps/api/src/setup.ts`, or in `.env` for the containers. With `npm run up`, which makes demo people, use a database of your own instead: `FRD_ADMIN_DATABASE_URL=... FRD_LOGIN_PASSWORD=... node apps/api/src/setup.ts`.

| Setting | What it is |
|---|---|
| `FRD_FIRST_ORG`, `FRD_FIRST_AREA`, `FRD_FIRST_COUNTRY` | The name, the short name that people type to sign in, and `EG`, `GB`, `DE` or `US` |
| `FRD_FIRST_TIME_ZONE` | Needed in the US, such as `America/Chicago` |
| `FRD_FIRST_ADMIN_LOGIN`, `FRD_FIRST_ADMIN_PASSWORD` | The first admin, who has the overview. At least 12 characters, and another one is chosen at the first sign-in |
| `FRD_PRACTICE` | A country code makes the practice area, for example `GB` |

It happens once. With an organisation in the database the settings change nothing. Take the password out of the settings afterwards. The admin then adds places and people in the app.

The owner of the database may be an ordinary login that can make roles. The set-up stops if it cannot see its own rows, or if a login of the services can pass row security.

## Use a real model

1. Put `ANTHROPIC_API_KEY` in your shell. Never commit it. `.env` is ignored by git, but nothing loads it for you. Use `node --env-file=.env evals/run.ts`, or for the API `node --env-file=.env scripts/with-postgres.ts node apps/api/src/main.ts`.
2. Check the prices in `packages/ai/src/node.ts`. They were copied on 23 December 2026.
3. Run the evals first. **This costs money.** They stop with no report at `FRD_EVAL_MAX_MICRO_USD`, 2 US dollars unless you change it.
4. The report says `live`. If it says `mock`, the key was not seen.

Contact details are hidden before any reader sees a message ([ADR 0026](../adr/0026-hide-contact-details.md)). Names and addresses in words are not, so try a model with made-up messages.

**In containers,** put the same settings in `.env` and run `npm run up`. Compose reads that file. `docker compose logs api` names the reader in the line `listening`.

**A free service.** Groq was the suggestion on 27 December 2026. Check its terms, the model's name and its limits on the day. The free limit was 100 calls a day, so stay below it:

```sh
FRD_OPENAI_COMPAT_API_KEY=<your key>
FRD_OPENAI_COMPAT_BASE_URL=https://api.groq.com/openai/v1
FRD_OPENAI_COMPAT_MODEL=openai/gpt-oss-120b
FRD_OPENAI_COMPAT_INPUT_MICRO_USD_PER_MTOK=0
FRD_OPENAI_COMPAT_OUTPUT_MICRO_USD_PER_MTOK=0
FRD_MAX_CALLS_PER_DAY=90
```

The limit is for each tenant in one region, and the evals set their own, so one run of the evals can use up the day.

**A model on your own computer.** Nothing leaves it, and it needs several GB of disk and memory. Ollama is in `compose.yml` and starts only when you ask:

```sh
docker compose --profile local-model up -d ollama
docker compose exec ollama ollama pull <model>
```

Use the lines above with any word as the key, `http://ollama:11434/v1` as the address, the name of that model, and `FRD_READER_TIMEOUT_SECONDS=120`. Then `npm run up`. **Nobody has tried this yet.**

`FRD_MAX_CALLS_PER_DAY` and `FRD_MAX_MICRO_USD_PER_DAY` limit the API for each tenant in one region. Without them the limits are 200 calls and 1 US dollar a day. Each call is booked at its worst-case cost and corrected afterwards, so a burst can be refused a little early.

## Give somebody the overview

The overview shows counts for every area and country of an organisation. With the owner's login, for an account that exists:

```sql
INSERT INTO overseers (person_id) SELECT id FROM people WHERE login = 'the-login' AND tenant_id = 'the-organisation';
DELETE FROM overseers WHERE person_id = (SELECT id FROM people WHERE login = 'the-login' AND tenant_id = 'the-organisation');
```

The second line takes it back. The person sees the page after they load the app again. If an admin sets a new password for them, the right ends and has to be given again. A change with the owner's login is not in the trail.

## Find one request in the log

Every answer has an `x-trace-id` header. Search the log for it. A person who reports a fault can read it from the error, and it says nothing about them.

## When something goes wrong

| You see | It means | Do this |
|---|---|---|
| The offer waits in `NEEDS_INFO` with no draft | Every reader failed, or the quota is used up | Type the facts in by hand. The rules work the same |
| `quota_exceeded` | The tenant's daily limit | Look at `GET /v1/quota`. Raise the limit only if the use is real |
| `breaker_open` in the trace | A reader failed three times in a row and is being skipped | Wait. One call is let through after 30 seconds |
| `/readyz` says `migrations_missing` | The API is newer than its database | Run `setup.ts` again, or `npm run up` |
| `/readyz` says `database` | Postgres does not answer, or the login is wrong | Look for `not ready` in the log |
| `handover_locked` | Five wrong codes, also when the run changed hands in between | A dispatcher sends a new code, after checking who is at the door |
| `facts_changed` | Someone changed the facts after this screen was drawn | Read the new facts, then decide |
| `no_branch` | Someone who works above the branches tried to make an offer | The baker of that branch makes it |
| `same_person` on approval | This dispatcher stated the facts, or settled a warning or a check | A colleague approves |
| `already_claimed` | Another volunteer took the run first | Pick another. It comes back after 90 minutes if nobody picks it up |
| `rules_not_allow` on approval | The answer changed since the check, often because of the time | Read the new reason. There is no way round it |
| No rows, or `violates row-level security policy` | No scope was set for the transaction | Use the client in `packages/db`, never a bare connection |
| `permission denied` from Postgres | The wrong login for that table | See [packages/db](../../packages/db/README.md) |
| `pg_config ENOENT`, or `initdb` not found | Postgres server programs are missing | Install Postgres 16, or set `PG_BIN` |
| Browser tests cannot start | No Chromium | Set `CHROMIUM_PATH` |

## Let someone in, or shut them out

Sign in as an admin and open **People**. Add the person, then give them the password yourself: it is shown once. They choose their own at the first sign-in. **Close the account** signs them out at once and keeps their name on past approvals.

People can also ask to join, at `/#join`, once an admin has opened a branch under **Joining**. Nobody is told that a request came in, so look there now and then. A volunteer has to pass the quiz before you can approve. For a place, copy its position from a map. Someone who asked has no other way to get a role: **People** does not list them.

If no admin can sign in, only the owner's database login can help. Set `closed_at` to null for one admin and give them a hash made with `PasswordHasher` from `packages/platform`.

## Check the audit trail

```sh
docker compose exec api node apps/api/src/audit-check.ts <tenant id>   # in containers
FRD_DATABASE_URL=... npm run audit:check -- <tenant id>                # anywhere else, with the password of the service logins
```

It exits with 1 and names the first entry that was changed or is missing. Keep the line it prints somewhere outside the database: it is what would show a chain that someone rebuilt.

## If unsafe food was allowed

1. Stop the run by phone. The app is not the fastest way to reach a volunteer.
2. Keep the record. History, results and approvals cannot be changed, and hold the facts, the pack version and who confirmed.
3. Add the message to the evals before changing any code.

## Before a real pilot

A qualified person has approved the pack. A live reader meets the eval targets. Someone has been named to answer the phone. Backups, monitoring and a privacy review exist. **None of these is done.**
