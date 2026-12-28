# 0025. One overview across areas and countries

**Accepted, 27 December 2026. Not built yet.**

## Why a decision was needed

Row security shows every person one organisation, region and country. That is right for daily work, and it means that nobody can see how the whole service is doing. Inside an area, "who has the food now" takes several screens.

## Decision

**The overview is a right on an account, not a sixth role.** It is given with the database owner's login or by somebody who already has it. An admin of one region cannot give it.

**It sees counts and nothing else**: offers, delivered, refused, people served and waiting too long, by country, area, source and destination. The counts come from one database function that checks the right itself. Row security is not opened, and there is no way from a count to an offer.

**An area gets an operations page** for its dispatchers and admins: who has the food now, who received it and what is late. It uses the row security that exists. It names the place and the person who acted, inside that area only.

Practice areas ([ADR 0027](0027-one-small-place-to-run-it.md)) are never in the totals.

## Rejected

- **Let the overview account pass row security.** One mistake in a query would then show everything.
- **A copy of the data for reports.** A second store to protect and keep fresh, for a few counts.
- **Give every admin the overview.** Their work ends at their region.
- **Hide small counts.** The names are those of organisations, and a small count says nothing about a person who was served.

## What it costs

The function is a door through row security, so it is short, returns fixed columns and has its own tests.

It covers one database. If countries get their own databases, someone has to add the counts of each.

"People served" is what distributors wrote, and can be missing.

## AKF reference

02 invariants 1 and 2 (closed unless a scope is set). 07 invariant 3 (only listed fields leave). 16 (what an operator must see).
