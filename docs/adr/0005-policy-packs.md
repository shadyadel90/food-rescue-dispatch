# 0005. Country rules as versioned packs

**Accepted, 23 December 2026**

## Why a decision was needed

The same bread is treated differently after its best before date in Egypt, Britain and the United States. The code should not fill up with country checks.

## Decision

A pack is data: allowed items, blocked fillings, what a passed date does, age limit, allergen list, sources and unconfirmed points. The rule function takes the pack as input. The pack's id and version are stored with each result. A country with no pack is an error.

## Rejected

- **A rules engine with its own language.** More freedom than four small packs need, and harder to review.
- **Fall back to the strictest pack.** It would hide that nobody has checked that country.

## What it costs

A rule that fits no field needs code. Packs change by release, not in a settings screen, which is slower on purpose.
