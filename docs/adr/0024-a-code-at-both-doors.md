# 0024. A code at the door on both ends, and the food is judged when it arrives

**Accepted, 27 December 2026. Built, 28 December 2026**, for the server and the web app, on 29 December 2026 for Android, and on 30 December 2026 for the iPhone app.

## Why a decision was needed

The rules count the planned drive as time out of the fridge. Nothing compares the real drive with the limit, so food that took too long could still be signed for. The arrival has no proof beside one button.

## Decision

**A second four digit code.** The server makes it at the pickup and shows it to the destination only. The volunteer types it on arrival. That moment, by the server's clock, is the arrival time. Five wrong tries lock it, and a dispatcher can make a new one.

**The rules then run once more** with the real time on the way and the same limits. A line past its limit is refused and cannot be received. The other lines can. Food that a dispatcher cleared because no official time exists gets no invented limit.

**The destination signs** with a count for each line and a reason for whatever it refuses. It can refuse any line. It cannot take one that the rules refused. A receipt that takes one is turned down as a whole and nothing is saved, so nobody signs for something they did not read. The rest can then be signed for.

**There is no Hold at the door.** Nobody there can settle a doubt, so a best before date that passed on the way with no quality check is refused as well.

**With no phone at the door**, the destination signs alone later and states when the food arrived. The time must lie between the pickup and now, and the record shows who stated it. Once the code was typed, nobody can state another time.

The result has a table of its own. The facts and the approval stay as they were, and one late line cannot freeze the offer. Postgres keeps the same lock: no receipt outside those times, for more than was picked up, or for a line that the arrival check refused.

A phone app from before part 4 sends "received" with no time. The server then takes the moment of signing. That can refuse good food that was signed for late, and never lets late food through. With late food beside good food they can only refuse all of it, and the good part has to be signed for on the web.

## Rejected

- **Judge everything by the moment of signing.** Late paperwork would turn good food into bad.
- **Only a warning.** It would be the first rule that a person can press past.
- **A second temperature reading.** Good, and not every door has a thermometer. It can be added later.
- **Follow the volunteer by GPS.** More private data than the question is worth.

## What it costs

One more step for the volunteer and one more code to explain. A stated time is a person's word.

Receipts now have a result for each line, so totals, the export and three clients change.

This adds a stop to the 120 minutes of [ADR 0013](0013-two-people-and-a-timer.md), which stay about paperwork. In [ADR 0021](0021-every-kind-of-food.md) it is still true that nobody measures again. The clock is what is new.

The lock needs an arrival result, which the code from before does not write. Going back to that code needs a new migration that drops the trigger `guard_arrival`.

## AKF reference

04 (a move happens only when its conditions hold). 12 TC-DSP-09. 13 (nobody goes round a decision). AKF has no food safety rules, so the limits are those of the packs.
