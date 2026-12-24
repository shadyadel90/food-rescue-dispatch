# 0007. Every value needs evidence

**Accepted, 23 December 2026**

## Why a decision was needed

A model that fills a gap with a likely answer is more dangerous here than one that leaves it empty.

## Decision

Each value comes with the words it was read from. The gateway removes a value whose words are not in the message, and shows a warning. An unknown is `null`, and a required `null` is a Hold. At most two questions go back to the baker.

## Rejected

- **Trust the schema.** It checks shape, not truth.
- **A second model as a judge.** It can share the first one's mistake, and it doubles the cost.

## What it costs

A reader can quote real words and still misread them. The offline reader now leaves a count empty when the message does not state one definite quantity. Other held-out misses remain: unread items, quantities and bake times.
