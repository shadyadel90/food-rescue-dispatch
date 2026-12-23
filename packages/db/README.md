# @frd/db

Postgres schema and a small client that sets the scope for each transaction.

| Migration | What it adds |
|---|---|
| `001_scope_and_people.sql` | Tenants, regions, branches, people |
| `002_offers.sql` | Offers, rule results, approvals, history, readings, costs |
| `003_safety_locks.sql` | Triggers that refuse an unsupported dispatch, and append only history |
| `004_row_security.sql` | Forced row security and what each login may do |
| `005_approval_and_quota.sql` | An approval for the same facts at every later step, and booked model calls |

| Login | May write |
|---|---|
| `frd_app` | Offers, approvals, history, files, notifications and some fields of a person. **Not** rule results |
| `frd_rules` | Rule results, and nothing else |
| `frd_ai` | Readings and costs. It may correct the cost of a call, and nothing else |

`npm run test:db` starts a throwaway Postgres. Set `FRD_ADMIN_DATABASE_URL` to use your own **empty** database. It must be a superuser's address on a server with trust authentication, because the three logins have no password. That is for tests only.
