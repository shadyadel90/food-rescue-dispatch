# 0028. Notes wait in the database until they are read

**Built, 29 December 2026.** The inbox came on 28 December. Web push is off until its key is set, and no real push was ever sent.

## Why a decision was needed

Everybody has to keep a page open to see that it is their turn. An offer that nobody looks at simply expires.

## Decision

**A note is a row, written in the same transaction as the move it is about.** If the move is saved, the note is too. If not, there is none. One event gives a person one note, however often it is tried. Postgres writes it with a trigger, because the person who acts cannot always see who has to hear of it.

**Only whoever acts next gets one.** Not the person who did the step, and not a dispatcher who may not approve because they stated the facts. When the offer moves on, its earlier notes leave the inbox.

**The inbox in the app reads those rows.** It is always there and needs no key.

**Web push is added on top** when push keys are set and the person has said yes on that device. The sender works after the save, skips a note whose offer has moved on, tries at most five times and then stops. A push service that is down never holds up an offer: the sender has a timer of its own. The try is counted before it is sent, so two senders never send the same note. Only the push services of the known browsers are called.

A note says what to do and nothing more: "An offer waits for your answer". What travels is only the kind of note and the language, encrypted, and the browser makes the words. No code, name, food or address, because it can show on a locked screen.

Email and text messages stay off.

## Rejected

- **Send from the request itself.** A slow provider would slow down the approval, and a crash would lose the note.
- **A separate queue service.** One more thing to run, for a few rows. Turned down in [ADR 0013](0013-two-people-and-a-timer.md) as well.
- **Text messages.** One to Egypt costs about 40 US cents at the price read on 27 December 2026, and it would reach real people.
- **Put the offer in the note.** Convenient, and private facts would pass through a push service.

## What it costs

Every move writes a few more rows. Notes are deleted after 30 days, read or not, so that none stays for somebody who never looks.

If the process dies between sending and writing it down, the push goes out again. The device shows one of each kind, so the second replaces the first.

On an iPhone, web push works only after the site is added to the Home Screen. The Android app shows the inbox since 29 December 2026, and the iPhone app since the day after. Their own push needs store accounts.

A sleeping service sends nothing. What was due goes out when it wakes, if it still matters.

## AKF reference

05 invariants 1 and 4, and TC-SEC-09 (a note is never lost and never sent twice).
