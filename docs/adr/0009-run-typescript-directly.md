# 0009. Run TypeScript directly in Node

**Accepted, 23 December 2026**

## Why a decision was needed

A build step between code and tests is one more thing to set up and explain.

## Decision

Node 22.18 and later strips types itself, so files run as they are. `tsc` only checks. The Node test runner is used, and only the demo page is bundled.

## Rejected

- **A bundler and Jest for every package.** More tools, for no gain at this size.
- **Bun or Deno.** Good tools, but Node is what most teams will run this on.

## What it costs

Enums, namespaces and parameter properties cannot be used, and imports name the `.ts` file.
