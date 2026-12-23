# 0012. The database keeps the audit trail

**Accepted, 23 December 2026**

## Why a decision was needed

The offer's history says what happened, but it lives beside the offer and can hold anything the code puts in it. An auditor needs a record that is complete, that nobody can edit, and that holds no personal details.

## Decision

A trigger writes an entry whenever an event is stored. An offer cannot change its status without an event, and an event cannot name anyone but the person signed in. So a forgetful code path fails instead of leaving a hole. Entries of one tenant form a chain: each holds the SHA-256 hash of the one before it. A trigger refuses every change and delete. A list of allowed fields decides what is kept, and everything else is dropped. A refused attempt changes no offer, so the API reports it, with codes only.

`npm run audit:check` walks the chain with a login that can only read.

## Rejected

- **Write entries from the API.** One forgotten call and the trail has a hole that nobody sees.
- **A list of fields to remove.** A new field would leak until someone thought of it.
- **An outside ledger service.** It costs money and adds a second place to trust. Worth another look before real use.

## What it costs

Entries of one tenant take turns, so two decisions in the same tenant wait for each other for a moment. Someone with the owner's login could rebuild the whole chain. Keeping the newest hash somewhere else would show it, and nothing does that yet.
