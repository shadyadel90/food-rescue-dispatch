# 0020. A judgement names the facts it was made on

**Accepted, 23 December 2026**

## Why a decision was needed

A review showed two ways to approve food by mistake with no rule broken. A dispatcher pressed Approve while the baker added milk to the allergens. Another pressed "The quality is fine" on an old page, and the old facts came back over the new ones.

## Decision

Every change to the facts raises their version. Confirming facts, settling a doubt and approving must name the version that was on the screen. The server compares it under the same lock that saves the change. If it is older, the answer is `facts_changed` with the new facts, and the person decides again.

The API refuses these three steps when no version is sent, so a new client can't forget it.

## Rejected

- **The last one wins.** It is how the fault came about.
- **A lock while someone looks.** People leave pages open.
- **Merging the two versions.** Nobody would have seen the result.

## What it costs

A person sometimes has to press twice. The iPhone app and the web app have to send one more number.
