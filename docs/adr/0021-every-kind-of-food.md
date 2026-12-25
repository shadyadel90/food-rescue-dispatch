# 0021. Every kind of food, and a review where no official number was found

**Accepted, 25 December 2026**

## Why a decision was needed

The rules took dry baked goods and blocked everything else. Shops and kitchens give away meals, fruit, milk and meat too. Most of that is safe only while it stays cold or hot, and the limits differ from country to country.

## Decision

The service takes every kind of food. For each kind a pack holds what an official source of that country says, with the link, what it supports and the day it was read. The result depends on what was found:

1. **The source gives a temperature and a time out of the fridge or off the heat.** The food clears if both are met. The drive counts as time out, because nobody can check a fridge on a bicycle.
2. **The source gives a temperature and nothing about the trip, or advises against the donation.** Food past the number is blocked. The rest waits for a dispatcher.
3. **Nothing was found.** The food waits for a dispatcher. A number from another country is never used in its place.

A dispatcher's review is a recorded fact with their name on it. It settles only the question of the missing rule. It moves no limit and fills in no missing fact. Whoever reviewed cannot approve, so a second dispatcher still does. A "no" blocks that food and lets the bread beside it go.

The donor states how the food is kept, its temperature, when that was measured and how long it has been out. **No reader fills in a temperature.** A message can say "in the fridge", and that is all it can say.

Bread with a filling, or bread that needs a fridge, counts as prepared food. Dry bread keeps its old rules.

Postgres keeps its own copy of the few numbers that clear food with no review, and refuses an ALLOW that has neither the number nor the review.

## Rejected

- **One set of numbers for all countries.** It would look official in places where nobody has said so.
- **Letting a review pass food above a limit.** That is an override under another name.
- **A block where no rule was found.** It throws good food away, and says something about safety that nobody has checked.

## What it costs

In Egypt every food but dry bread needs a review, because no official number was found. So does hot food in Britain, and meals in the EU. A branch with one dispatcher cannot send any of it.

An offer with bread and a filled item now waits until somebody has measured the filled item. Before, the filled item was blocked at once and the bread went.

Nobody measures again at the pickup. The temperature is the donor's word.
