# Policy packs

Every pack is marked `CONFIGURABLE_DEMO_POLICY`. **None is legal or food-safety advice.** A qualified person in each country has to approve a pack before real food moves.

Sources are links in each pack file, with the date they were read, 23 December 2026.

| | Egypt | European Union | United Kingdom | United States |
|---|---|---|---|---|
| File | [eg.ts](../packages/domain/src/packs/eg.ts) | [eu.ts](../packages/domain/src/packs/eu.ts) | [gb.ts](../packages/domain/src/packs/gb.ts) | [us.ts](../packages/domain/src/packs/us.ts) |
| After a use by date | Block | Block | Block | Block |
| After a best before date | Block | Hold for a quality check | Hold for a quality check | Hold for a quality check |
| Date with no wording | Block | Block | Block | Block |
| Bread with no date label | 24 hours at most | 24 hours at most | 24 hours at most | 24 hours at most |
| Allergen list | EU 14, borrowed | EU 14 | FSA 14 | FDA 9 |
| Receiver must be a nonprofit | No | No | No | Yes |

In all four: plain dry baked goods only, nothing filled, nothing that needs chilling, nothing served before or made at home.

## Not confirmed

- No Egyptian limit for donated baked goods was found. A draft food-waste law was reported in December 2026. It is not in force and no rule uses it.
- **The 24 hour limit is a demo choice in every pack.**
- Texas and Austin health rules, national rules inside the EU, and Scotland's guidance were not checked.
- The British guides cover England, Wales and Northern Ireland.

## Changing a pack

Edit the file, raise `version`, add the source and the date you read it, and add a test. The version is stored with every result, so an old decision still shows the rules it was made under.
