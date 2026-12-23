# Sprint 2: from a demo to a product

**23 December 2026, the evening of the day the project started.** Built by Claude, an AI agent, to the owner's brief. No other person has worked on it or reviewed it.

**Goal:** five people can sign in and move an offer from message to receipt, an admin can run the place, and each green merge comes out as a release.

**Goal met on the web.** On the iPhone it is written and not proven: nobody has compiled it.

## Done

| Item | Pull request | Shown by |
|---|---|---|
| Audit trail that nobody can edit | [#21](https://github.com/shadyadel90/food-rescue-dispatch/pull/21) | Tests that tamper with it |
| Two people for each approval, one volunteer for each run, a timer | [#22](https://github.com/shadyadel90/food-rescue-dispatch/pull/22) | Unit and API tests |
| Health checks, JSON logs, containers, dependency and secret scans | [#23](https://github.com/shadyadel90/food-rescue-dispatch/pull/23) | The `image` job |
| Berlin, notes on each country, sample data in one command | [#25](https://github.com/shadyadel90/food-rescue-dispatch/pull/25) | `npm run seed:demo` |
| Web app for five roles on the API and Postgres | [#28](https://github.com/shadyadel90/food-rescue-dispatch/pull/28) | Browser tests with five people |
| Admin panel for people, branches and roles | [#29](https://github.com/shadyadel90/food-rescue-dispatch/pull/29) | Unit, API and browser tests |
| The name Stillwarm | [#30](https://github.com/shadyadel90/food-rescue-dispatch/pull/30) | A test that keeps the old name out |
| Faster lists and totals | [#31](https://github.com/shadyadel90/food-rescue-dispatch/pull/31) | [Before and after](../query-speed.md) |
| iPhone app for five roles, and its screens | [#32](https://github.com/shadyadel90/food-rescue-dispatch/pull/32) | 32 Swift tests that have never run, and Node tests of its words and data |
| Wording, design and screenshots | [#33](https://github.com/shadyadel90/food-rescue-dispatch/pull/33) | [Design](../design/README.md) |
| A release for each merge, settings for free hosting | [#34](https://github.com/shadyadel90/food-rescue-dispatch/pull/34) | [Releases](https://github.com/shadyadel90/food-rescue-dispatch/releases) |
| Two AI reviews and their 36 faults | [#24](https://github.com/shadyadel90/food-rescue-dispatch/pull/24), [#35](https://github.com/shadyadel90/food-rescue-dispatch/pull/35) | A test for each fault in the server and the web app |

The work was planned as issues in one [milestone](https://github.com/shadyadel90/food-rescue-dispatch/milestone/1).

## Not done

| Item | Why |
|---|---|
| iPhone app compiled and run | No Swift tools where it was written. [First steps on a Mac](../../ios/README.md) |
| Anything online | Each host needs the owner's sign-in and makes the page public. [One line each](../hosting.md) |
| A live model call | No key, and it costs money. Three of six eval targets are still missed |
| Photos, voice, push notifications | Need real providers |
| Parts of the admin panel | [Listed in the decision](../adr/0016-admin-panel.md) |
| Food-safety, legal and native-language review | Need people |

## Looking back

**Worked:** drawing the iPhone screens from the app's own words and real answers found four faults before any Mac did. Asking the reviewer to run the code, not only read it, found the faults that mattered.

**Did not:** nine pull requests were merged before the review that found their worst holes. The tests asked "is this step allowed?" and rarely "is the person looking at what they decide on?".

**Change next time:** review before the merge when a pull request touches approval, sign-in or the queue. For each step a person takes, one test with an old screen.
