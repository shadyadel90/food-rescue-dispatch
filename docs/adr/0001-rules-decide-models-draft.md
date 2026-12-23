# 0001. Rules decide, a model only drafts

**Accepted, 23 December 2026**

## Why a decision was needed

A baker's message is messy, so reading it suits a model. Whether food may travel is a safety question, and a model can be wrong or be talked round by text in a photo.

## Decision

The model returns observations. A person confirms them. A pure function, `evaluateRules`, answers Allow, Hold or Block. The model has no tools and no command that confirms or approves. There is no override, for any role.

## Rejected

- **Let the model decide, with a confidence score.** A score is not a reason, and nobody can test it rule by rule.
- **Let a dispatcher override a Block.** Under time pressure the exception becomes the habit. If a rule is wrong, change the pack, where it is versioned and reviewed.

## What it costs

A right Block on food that was in fact fine cannot be waved through. And the rules are only as true as the facts a person confirms: the evals show 16 of 29 unsafe offers allowed when a reader lies and nobody reads.
