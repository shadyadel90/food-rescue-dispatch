# Policy packs

Every pack is marked `CONFIGURABLE_DEMO_POLICY`. **None is legal or food-safety advice.** A qualified person in each country has to approve a pack before real food moves.

Sources are links in each pack file, with the date they were read: 23 December 2026 for baked goods, 25 December 2026 for every other food.

| | Egypt | European Union | United Kingdom | United States |
|---|---|---|---|---|
| File | [eg.ts](../packages/domain/src/packs/eg.ts) | [eu.ts](../packages/domain/src/packs/eu.ts) | [gb.ts](../packages/domain/src/packs/gb.ts) | [us.ts](../packages/domain/src/packs/us.ts) |
| After a use by date | Block | Block | Block | Block |
| After a best before date | Block | Hold for a quality check | Hold for a quality check | Hold for a quality check |
| Date with no wording | Block | Block | Block | Block |
| Bread with no date label | 24 hours at most | 24 hours at most | 24 hours at most | 24 hours at most |
| Fridge, at most | 5°C | 5°C | 8°C | 40°F |
| Kept hot, at least | 60°C | 60°C | 63°C | 140°F |
| Cooked food at room temperature | 2 hours | 2 hours | 2 hours | 2 hours |
| Cooked food from a fridge | 48 hours | 48 hours | 48 hours | 72 hours |
| Allergen list | EU 14, borrowed | EU 14 | FSA 14 | FDA 9 |
| Receiver must be a nonprofit | No | No | No | Yes |

## By kind of food

| Kind | Items | Extra rules |
|---|---|---|
| Baked goods | Bread, rolls, bagels, croissants, biscuits, scones | R2 no filling, nothing chilled. R4 age |
| Cooked | Meals, rice dishes, soup | R4 age. R12 kept hot or cold, with a temperature |
| Produce | Whole fruit and vegetables | R6 no mould or damage |
| Cut produce | Cut or peeled fruit and vegetables | R12 kept cold |
| Dairy | Milk, yogurt, cheese | R3 a date label. R12 kept cold. R13 pasteurised |
| Packaged | Tins, pasta, rice, flour | R3 a date label |

What is not taken in any of them: filled pastries, cream cakes, raw milk, food served before, and food made at home. Meat, fish and eggs on their own have no item yet, so they are held for a person as "other".

A fact that is missing or unknown always leads to Hold, never to Allow. Postgres checks the same facts again with the loosest limits of the four packs.

## Not confirmed

- No Egyptian limit for donated baked goods was found. A draft food-waste law was reported in December 2026. It is not in force and no rule uses it.
- **The 24 hour limit for loose bread is a demo choice in every pack.**
- **No Egyptian temperature was found.** Egypt uses the figures of the World Health Organization, and its 48 hours in a fridge are borrowed from the UK. So are the 48 hours of the EU pack.
- The guidance in the UK allows four hours for cold food out of a fridge. The pack uses two, the stricter choice.
- Berlin, Scotland, Texas and Austin have [notes with sources](country-notes.md). They changed no rule. The other EU member states were not checked.

## Changing a pack

Edit the file, raise `version`, add the source and the date you read it, and add a test. The version is stored with every result, so an old decision still shows the rules it was made under.
