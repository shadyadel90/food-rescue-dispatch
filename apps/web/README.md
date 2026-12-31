# Web app

`npm run app` builds it, starts the API on a throwaway Postgres with sample data, and prints the logins. The API serves the app at the same address.

| File | What it holds |
|---|---|
| `src/main.ts` | State, actions, keeping the list current, the queue for offers written offline |
| `src/screens.ts` | What each role sees for an offer in each state |
| `src/admin.ts` | People, branches and the list of changes, for admins |
| `src/inbox.ts` | What waits for this person, and the number of new notes |
| `src/push.ts`, `src/sw.ts` | The yes to web push on this device, and the worker that shows one |
| `src/overview.ts` | Who has the food now, and the counts of the whole organisation |
| `src/join.ts` | Asking to join, the applicant's page, the training and its quiz |
| `src/api.ts` | Every request, and what a failure means |
| `src/words.ts` | Words that only the app needs, in both languages |
| `src/web.css` | Layout. Colours, type and controls come from `packages/ui` |

Add `?branch=alexandria&login=dispatcher-eg` to the address to fill in the sign-in form.

The app hides what a role cannot do, and that is a courtesy. The API and Postgres refuse it whatever the page shows.
