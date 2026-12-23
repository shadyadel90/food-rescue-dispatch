# 0006. Pluggable readers, with an honest offline mode

**Accepted, 23 December 2026**

## Why a decision was needed

The model should be replaceable, and the demo should run with no key and no cost.

## Decision

Providers share one small interface. There are adapters for Anthropic and for any OpenAI style endpoint with strict JSON schema output. With no key, an offline keyword reader is used and the trace, the page and the cost say so. With a key, the offline reader is never added, so a stand-in answer cannot pass for a model's.

## Rejected

- **A framework for agents.** One call with one schema does not need it.
- **Fall back to the offline reader when a live one fails.** The person fills in the facts instead, and nobody is misled.

## What it costs

The adapters are thin and tested only on hand-written answers. The first live call may find something the tests did not.
