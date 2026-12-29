# 0026. Hide contact details from readers, and any OpenAI-style service can read

**Built, 28 December 2026.** No live or local model has been called yet.

## Why a decision was needed

A kitchen may write a phone number or an email address in its message. No reader needs one. And people should be able to try a live model without paying, while the containers pass on only one provider's key.

## Decision

**Contact details are hidden first.** Phone numbers in Latin and Arabic digits, email addresses, links and long numbers are replaced by a mark before the reader, the cache and the evidence check see the text. Counts, dates, times and temperatures stay. A quote is checked against the hidden text, so no quote can bring a number back. Nothing is ever put back. A number that could be either a phone number or a count is hidden. A count beside a phone number stays.

**Readings are deleted after 30 days.** Confirmed facts, rule results and the history stay.

**A model on the same computer is the other free way.** Ollama is in `compose.yml` under a profile of its own, so it starts only when somebody asks. The same adapter reaches it. How long a reader may take can be set, because such a model is slow.

**The containers pass the settings of the OpenAI-style adapter and the model choice** as well. To try it, Groq is the suggested free service: its services agreement says inputs are not used for training, and the model named in the [design](../plan/implementation-design.md#part-6) allows 100 calls a day. Gemini's free tier may use inputs, so it is for made-up data only. Both were read on 27 December 2026 and can change.

**No key means the offline reader, as today**, and the screen says so. Whether to use a key is the owner's choice.

## Rejected

- **Trust the provider's terms.** Terms change, and what was never sent cannot leak.
- **Ask a model to find the private parts.** They would have to be sent first.
- **Hide people's names too.** A list of names is always incomplete, and food words look like names. The form asks people to leave names out.
- **Keep readings for ever for later tests.** The evals use written cases.

## What it costs

A long number that mattered, such as a batch number, is hidden too. A person can still type it in the facts.

A name, an address or a phone number written in words can still get through.

Counts written one after another with nothing between them, such as "120 45 60 18 24", look like a phone number and are hidden.

The cache in memory has no date. It holds at most 500 readings, without contact details, and ends when the process does. Backups keep deleted rows for as long as the backups are kept.

The evals must run again, because the reader now sees other text. A daily limit of 100 calls is soon used up, and then a person fills in the facts.

## AKF reference

18 invariants 1 and 2 (one gateway, and private details stay out). 18 TC-SEC-04 (evidence). This builds on [ADR 0006](0006-pluggable-readers.md) and [ADR 0007](0007-evidence-for-every-value.md).
