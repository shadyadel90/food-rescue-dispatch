# 0010. The demo runs the real packages in one page

**Accepted, 23 December 2026**

## Why a decision was needed

People should be able to try to break the rules without installing anything. A mock-up with canned answers would prove nothing.

## Decision

The page bundles the domain package, the gateway and the offline reader, with memory in place of Postgres. Code, styles, fonts and icons sit in one HTML file that makes no network request. No key can be entered in the page.

## Rejected

- **A hosted API behind the page.** It needs hosting and accounts, which are out of scope for now.
- **React.** Its state tools help with bigger apps. Here plain functions return HTML and one test checks escaping.

## What it costs

The page does not show row security or the database locks. The Postgres tests do that. Each view redraws as a whole, so focus and typed text need care.
