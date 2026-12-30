# API

`npm run app` starts a throwaway Postgres, creates demo people and prints their logins and password. It listens on this machine only. `npm run up` starts the API and Postgres 16 in containers and keeps the data.

| Request | Who | What it does |
|---|---|---|
| `GET /healthz` | Anyone | Says it is up |
| `GET /readyz` | Anyone | Says the database answers and has every migration |
| `POST /v1/sessions` | Anyone | Signs in with a branch, a login and a password. Ten wrong tries close a login for 15 minutes, on every server and after a restart |
| `GET /v1/me` | Signed in | Who this is, and their branch |
| `POST /v1/me/password` | Signed in | Changes your own password, and ends your sessions |
| `GET /v1/join/areas` | Anyone | The areas that are open to join |
| `POST /v1/join` | Anyone | Asks to join as a volunteer, a source or a destination. 20 in 15 minutes for one area |
| `GET /v1/me/application` | Applicant | Their own request |
| `GET, POST /v1/me/training` | Applicant, volunteer | The cards and the questions. Marks the answers |
| `GET /v1/admin/applications` | Admin | Who asked to join |
| `POST /v1/admin/applications/:id` | Admin | Approves, with a place where one is needed, or refuses with a reason |
| `POST /v1/admin/branches/:path/joining` | Admin | Opens or closes a branch to new people |
| `GET, POST /v1/admin/people` | Admin | Lists people, adds one and shows their first password once |
| `PATCH /v1/admin/people/:id` | Admin | Changes name, role or branch. Closes or opens the account |
| `POST /v1/admin/people/:id/password` | Admin | Makes a new password and shows it once |
| `POST /v1/admin/people/:id/overview` | Admin who has the overview | Gives the overview to that person, or takes it back |
| `GET, POST /v1/admin/branches` | Admin | Lists branches, adds one with its bakery and charity |
| `PATCH /v1/admin/branches/:path` | Admin | Changes the bakery and the charity, where there is one of each |
| `GET, POST /v1/admin/places` | Admin | Lists sources and destinations, adds one |
| `PATCH /v1/admin/places/:id` | Admin | Changes a place, closes or opens it |
| `GET /v1/admin/log` | Admin | The last 50 changes by admins |
| `GET /v1/offers` | Signed in | What this role needs to see, 50 at a time. `state=closed` for the rest |
| `GET /v1/totals` | Dispatcher, admin | Offers of each day, by how they ended |
| `GET /v1/operations` | Dispatcher, admin | Who has the food now, who received it today and what is late, in their area |
| `GET /v1/inbox` | Everyone but an applicant | What waits for this person, 50 at most, and how many notes are new |
| `POST /v1/inbox/read` | Everyone but an applicant | Marks their own notes as read, by `ids` |
| `POST, DELETE /v1/me/push` | Everyone but an applicant | Adds this browser to the person's own devices, or removes it. Not there while push is off |
| `GET /v1/overview` | Accounts with the overview | Counts by country, area, source and destination. `days` from 1 to 92 |
| `GET /v1/offers.csv` | Dispatcher, admin | One row for each item, for a spreadsheet |
| `POST /v1/offers` | Donor, for their own place. Dispatcher, where there is one source | Reads a message into a draft. The same key twice is one offer |
| `GET /v1/offers/:id` | People in the same scope | Shows an offer. With `lang=ar` or `lang=en`, the rule results also come as sentences |
| `GET /v1/offers/:id/handover-code` | Baker | Shows the code for the volunteer |
| `GET /v1/offers/:id/arrival-code` | Charity | Shows the second code, until the volunteer has typed it |
| `POST /v1/offers/:id/commands` | By role | Moves the offer, through `applyCommand` |
| `GET /v1/offers/:id/destinations` | Dispatcher | Every open destination, best first, and what speaks against it |
| `POST /v1/offers/:id/served` | Charity | How many people were served. A number only |
| `GET /v1/offers/:id/audit` | Dispatcher, admin | Every decision and refused attempt on an offer |
| `GET /v1/quota` | Dispatcher, admin | Today's reader calls and cost |
| `GET /v1/policy-pack` | Signed in | The rules for the person's country |

The role comes from the database, never from the request. A person with a first password gets 403 `password_change_needed` until they choose their own. "Not yours" and "does not exist" get the same 404. A refused step answers 409 with a reason, or 403 when the role may not do it.
