# Policy packs

Every pack is marked `CONFIGURABLE_DEMO_POLICY`. **None is legal or food-safety advice.** A qualified person in each country has to approve a pack before real food moves.

Sources are links in each pack file, with the date they were read, 23 or 25 December 2026. The pages were read through a tool that extracts text, so check the wording before quoting it.

| | Egypt | European Union | United Kingdom | United States |
|---|---|---|---|---|
| File | [eg.ts](../packages/domain/src/packs/eg.ts) | [eu.ts](../packages/domain/src/packs/eu.ts) | [gb.ts](../packages/domain/src/packs/gb.ts) | [us.ts](../packages/domain/src/packs/us.ts) |
| After a use by date | Block | Block | Block | Block |
| After a best before date | Block | Hold for a quality check | Hold for a quality check | Hold for a quality check |
| Date with no wording | Block | Block | Block | Block |
| Bread with no date label | 24 hours at most | 24 hours at most | 24 hours at most | 24 hours at most |
| Allergen list | EU 14, borrowed | EU 14 | FSA 14 | FDA 9 |
| Receiver must be a nonprofit | No | No | No | Yes |

In all four: nothing that was served before or made at home.

## Other food

Added on 25 December 2026, in version 2026.12.2 of each pack. [ADR 0021](adr/0021-every-kind-of-food.md) says why it works this way. **Clears** means that the rules allow it with no review, once the donor has stated every fact. A dispatcher still approves every offer.

| | Egypt | European Union | United Kingdom | United States |
|---|---|---|---|---|
| Chilled meals, sandwiches, cream cakes, cut fruit | Review | Review | Clears at 8°C or below and under 4 hours out | Clears at 5°C or below and under 1 hour out |
| Milk, cheese, yoghurt | Review | Review | Clears, same limits | Clears, same limits |
| Hot meals | Review | Review | Review, block below 63°C | Clears at 57.2°C or above and under 1 hour off the heat |
| Raw meat, poultry, mince | Review | Review, block above 7, 4 and 2°C | Review, block above 8°C | Clears at 5°C or below and under 1 hour out |
| Raw fish | Review | Review | Review, block above 8°C | Clears, same limits |
| Eggs | Review | Review | Review, block above 20°C | Clears at 7°C or below and under 1 hour out |
| Frozen food | Review | Review, block above -18°C | Review, block above -18°C | Review, block above -18°C |
| Whole fruit and vegetables | Review | Clears | Clears | Review |
| Tins, dry packets, sealed drinks, inside their date | Review | Clears | Clears | Clears |
| Anything else | Review | Review | Review | Review |

The time out includes the drive. Food that needs a date and has none goes to a review, and so does a packet that is not sealed.

## Not confirmed

- No Egyptian limit for donated baked goods was found. A draft food-waste law was reported in December 2026. It is not in force and no rule uses it.
- **The 24 hour limit is a demo choice in every pack.**
- No official Egyptian number was found for any other food. Decision 11 of 2020 of the National Food Safety Authority asks for a suitable temperature and gives none. It was read in a copy, because the Authority's own pages did not open.
- The hour for the United States is the shorter of two that the FDA gives, for weather above 90°F, on a page for homes. The Food Code itself was not read.
- A temperature has to be read on the day of the offer or later. That is a demo choice about paperwork. No source was found for how old a reading may be.
- Berlin, Scotland, Texas and Austin have [notes with sources](country-notes.md). They changed no rule. The other EU member states were not checked.

## Changing a pack

Edit the file, raise `version`, add the source and the date you read it, and add a test. The version is stored with every result, so an old decision still shows the rules it was made under.
