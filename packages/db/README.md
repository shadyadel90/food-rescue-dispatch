# @frd/db

Postgres schema and a small client that sets the scope for each transaction.

| Migration | What it adds |
|---|---|
| `001_scope_and_people.sql` | Tenants, regions, branches, people |
| `002_offers.sql` | Offers, rule results, approvals, history, readings, costs |
| `003_safety_locks.sql` | Triggers that refuse an unsupported dispatch, and append only history |
| `004_row_security.sql` | Forced row security and what each login may do |
| `005_approval_and_quota.sql` | An approval for the same facts at every later step, and booked model calls |
| `006_audit_trail.sql` | A trail of decisions that nobody can edit, one hash chain for each tenant |
| `007_timer_and_two_people.sql` | When an offer is due, a login for the timer, and two people for each approval |
| `008_readiness.sql` | Lets the API see which migrations are in |
| `009_second_review.sql` | Closes what a review found: no silent status change, no event in another person's name, a wiped chain is noticed |
| `010_branch_codes.sql` | A short name for each branch, so that people can sign in |
| `011_admin.sql` | What an admin may add and change, sessions that end with a change, and the trail of admin changes |
| `012_query_speed.sql` | Columns and indexes for the lists and totals, [measured](../../docs/query-speed.md) |
| `013_third_review.sql` | Admin audit covers every field a change can touch. A failed reading stays in the lists |
| `014_late_receipts.sql` | A run that nobody signed for can end, with a reason and by a dispatcher |
| `015_every_kind_of_food.sql` | Which facts each kind of food needs before an ALLOW is stored, and the few official numbers that clear food with no review |
| `016_sign_in_limit.sql` | Tries to sign in, counted before the password is checked, and kept over a restart |
| `017_places.sql` | Many sources and destinations in one branch, the place of a person, row security by place, the destination in results and approvals, people served |
| `018_joining.sql` | People who ask to join: a role that sees nothing, requests, training passes, and an approval that only an admin of the area can give |
| `019_arrival.sql` | The result of the check on arrival, the lock on a receipt, and row security by offer for its history, results, approvals, readings and trail |
| `020_overview.sql` | The right to see counts over all areas and countries of an organisation, the one function that gives them, and a mark for practice areas |
| `021_reading_dates.sql` | Readings are deleted after 30 days |
| `022_notes.sql` | Notes that say whose turn it is, written inside the save, read only by their own person, and deleted after 30 days |
| `023_practice.sql` | A practice area and its made-up people, who has the overview, and what the owner may do where it is an ordinary login |
| `024_backup.sql` | The owner may read the last two tables, so that a backup is whole |

| Login | May write |
|---|---|
| `frd_app` | Offers, approvals, history, files and some fields of a person. It reads notes and marks them as read. For an admin also people, branches and parties. **Not** rule results |
| `frd_rules` | Rule results and arrival results, and nothing else |
| `frd_ai` | Readings and costs. It may correct the cost of a call, and nothing else |
| `frd_timer` | Nothing. It sees where an offer is and when it is due, and which areas are practice |
| `frd_audit` | Nothing. It reads the audit trail of one tenant |

`npm run test:db` starts a throwaway Postgres. Set `FRD_ADMIN_DATABASE_URL` to use your own **empty** database. It must be a superuser's address on a server with trust authentication, because the three logins have no password. That is for tests only.
