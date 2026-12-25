# 0017. The product is called Stillwarm

**Accepted, 23 December 2026. Replaced by [0022](0022-bilhana.md) on 25 December 2026**

## Why a decision was needed

"Food Rescue Dispatch" says what the software does. It is long, it has no short form, and in Arabic it was a different name again. The owner chose **Stillwarm**.

## Decision

People read Stillwarm in the website, the web app, the dashboard, the iPhone screens, the README, the current documents and the design frames. Arabic screens show the same name in Latin letters, so that everyone says one name.

The names that only machines read stay: the repository, the packages, the containers, the database logins, the Swift modules and the settings that start with `FRD_`. Renaming them would break running set-ups and change nothing a person sees.

Records from before today keep the old name, because that is what was decided and reviewed then.

## Rejected

- **Renaming everything.** Every import, login and setting would change in one pull request that nobody could review.
- **An Arabic translation of the name.** Two names for one product is what this ends.

## Still open

Nobody has checked whether the name is free to use: no trademark, company name, domain or app store search was done. Do that before anything goes public.
