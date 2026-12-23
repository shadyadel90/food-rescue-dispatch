# 0014. How the API runs outside a laptop

**Accepted, 23 December 2026**

## Why a decision was needed

`npm run api:dev` makes a database, uses the owner's login and prints the password. That is right for a laptop and wrong anywhere else.

## Decision

Two programs. `setup.ts` runs once with the owner's login: it adds the migrations, sets the passwords of the five service logins and ends. `serve.ts` gets a login that owns nothing.

`/healthz` says that the process is up. `/readyz` says that the database answers and has every migration this build knows. A container that is not ready gets no requests, and is not restarted for it.

Each request writes one line of JSON with a trace id. A caller's own W3C trace id is kept, and the answer carries it back. The line holds ids, the route's pattern, the status and the time. The log drops whole fields that can hold what a person wrote, and looks for phones, emails, keys and tokens in the rest. A database error keeps its code and loses its text, because Postgres quotes the row.

## Rejected

- **Migrate when the API starts.** It would need the owner's login for as long as it runs, and two copies would race.
- **A logging library.** The useful part is what gets removed, and that is 30 lines with tests.
- **Metrics and tracing servers.** Nobody would look at them yet. The log lines have the numbers.

## What it costs

A fault in a migration stops the start. A scrubbed error can take longer to understand.
