# 0011. Offers wait in an encrypted outbox on the phone

**Accepted, 23 December 2026**

## Why a decision was needed

Bakeries close late and the signal in a back room is weak. A lost offer is lost bread.

## Decision

The iPhone module saves an offer before sending, in an encrypted database with its key in the Keychain. Each offer has a key made on the phone. The server stores the same key once, so a retry never makes a second offer.

## Rejected

- **Send straight away and show an error.** The baker has gone home by then.
- **Let the phone run the rules offline.** An old pack on a phone could allow what the server now blocks.

## What it costs

**The module has not been compiled**, so this is a design with code, not a proven part. The server side of the key is tested.
