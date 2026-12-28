# 0022. Any source, any destination

**Accepted. Built, 27 December 2026.**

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

## Settled while building

- **A pick that the rules would block is refused, and the offer stays as it was.** A block is final. Without this, one wrong choice of place would end good food.
- **If the place on the screen would be closed by the time of the approval, the approval is refused** and the next place is filled in. The dispatcher looks again.
- **If nobody is left to ask when the 20 minutes are over, the place that has not answered keeps the offer.** Only a "no" can end it early.
- **The service itself saves the one row that a "no" hands on**, with the nil id in place of the person. Row security lets nobody write a row that is no longer theirs. The workflow has decided by then, and the history names the person.
- **A person who is unknown, closed or without a place sees no offers.** Before the approval a charity gets the same 404 as for an offer that does not exist, so such an attempt is no longer in the refusal log.
- **A place that is not open yet at arrival holds the food.** The rules judged only the closing time before.
- **A charity does not see which other places were asked.** After its "no" it gets the offer as it knew it, closed, because the phone apps of today read an offer there.
- **A dispatcher can write an offer only where there is one source.** Nothing says which place a message is from.

## Rejected

- **Send it to the next destination without asking.** The dispatcher approved one trip. Another distance and closing time is another judgement.
- **Offer it to every destination at once.** Several people get ready, and all but one for nothing.
- **A list of families.** It would be the most private data here, and the run does not need it.
- **A separate branch for each pair of places.** It hides the choice in the setup and needs a new login for each pair.

## What it costs

A dispatcher approves again after each "no", and food gets older meanwhile.

"Accepts this food" and the opening hours are what an admin typed. A destination that changes its hours for a day must say no.

Once a destination has said yes it stays. To change it, a dispatcher cancels and the food is offered again.

The iPhone app shows the nearest place until a destination is chosen, because it falls back to the place of the person. Part 4 mends that. The docket on the web says "Not chosen yet".

Opening hours are inside one day. A place that closes after midnight has to be entered as 23:59.

## AKF reference

02 invariants 1 and 2 (the database closes what is not yours). 12 TC-DSP-04 and 11 (ask the next one after a "no"). 13 invariant 2 (an approval is for one exact thing).
