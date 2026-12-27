# 0022. Any source, any destination

**Accepted, 27 December 2026. Not built yet.**

## Why a decision was needed

A branch works with exactly one kitchen and one charity. Real food comes from many places, and a "no" from the one charity ends an offer that another could have taken.

## Decision

**A branch becomes an area with many places.** A place is a source (restaurant, bakery, shop, hotel, caterer, event kitchen, other) or a destination (charity, community kitchen, public fridge, distributor who hands food to families).

**A donor or a charity person belongs to one place**, and row security shows them only the offers of that place. The database looks the place up from the signed-in person, so a query that forgets it still shows nothing extra. Dispatchers and volunteers work for the whole area.

**The system proposes a destination, a dispatcher decides.** The source comes from the person who writes. The proposal is made when the facts are confirmed, because the kind of food is not known before. It takes destinations that accept the food, are open when it would arrive and meet what the country's pack asks of a receiver. The nearest comes first. The dispatcher can pick another before approving.

**The destination is part of what the rules judged.** A new one makes a new facts version, runs the rules again and voids the approval. Postgres refuses a changed destination under an old version, and an approval for another destination.

**A "no" goes back to the dispatcher** with the next destination filled in. So does no answer in 20 minutes, a demo choice, as long as another destination is left. The offer ends when a "no" leaves none, or when the food's time is over.

**No name or address of a family is ever stored.** A distributor writes only how many people were served.

An area with one source and one destination stays valid and behaves as before. The phone apps need no change.

## Rejected

- **Send it to the next destination without asking.** The dispatcher approved one trip. Another distance and closing time is another judgement.
- **Offer it to every destination at once.** Several people get ready, and all but one for nothing.
- **A list of families.** It would be the most private data here, and the run does not need it.
- **A separate branch for each pair of places.** It hides the choice in the setup and needs a new login for each pair.

## What it costs

A dispatcher approves again after each "no", and food gets older meanwhile.

"Accepts this food" and the opening hours are what an admin typed. A destination that changes its hours for a day must say no.

Once a destination has said yes it stays. To change it, a dispatcher cancels and the food is offered again.

## AKF reference

02 invariants 1 and 2 (the database closes what is not yours). 12 TC-DSP-04 and 11 (ask the next one after a "no"). 13 invariant 2 (an approval is for one exact thing).
