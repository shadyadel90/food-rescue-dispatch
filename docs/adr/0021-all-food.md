# 0021. All kinds of food, each with its own facts

**Accepted, 25 December 2026**

## Why a decision was needed

The first version took dry baked goods and nothing else, because they need no temperature. The owner wants the service to cover all food: cooked meals, fruit and vegetables, dairy and packaged food as well as bread. A tray of rice and a loaf are safe for different reasons, so one list of questions cannot serve both.

## Decision

Each item belongs to one kind of food, and the kind decides which facts are needed and which rules run. The list is in `packages/domain/src/food.ts`, and the rules, the questions, the reader and the forms all read it from there.

- Cooked food needs the hour it was cooked, where it was kept and its temperature (R4 and R12).
- Cut produce and dairy need a fridge and its temperature (R12).
- Dairy has to be pasteurised (R13), sealed and dated.
- Tins and dry packets have to be sealed and dated.
- Whole fruit and vegetables need no mould and no damage.

A missing or unknown fact holds the offer for a person. Nothing is guessed from the kind of food. Each limit is a number in the country's pack, with an official source and the day it was read. Postgres repeats the check with the loosest limits of the four packs, and refuses an item it does not know.

## Rejected

- **One list of questions for all food.** A donor with a box of apples would be asked for a thermometer.
- **Meat, fish and eggs on their own.** They need a closer look at sources first. Until then they are held as "other".
- **Filled pastries and cream cakes.** They stay blocked. A filling in a pastry has no temperature that a donor measures.

## What it costs

A donor of cooked food needs a thermometer, or the offer waits. The iPhone form cannot ask for a temperature or about milk yet, so such an offer is finished on the web.

## Still open

No food-safety expert has reviewed any of it. No Egyptian temperature was found, so Egypt borrows the figures of the World Health Organization. See [the policy packs](../policy-packs.md).
