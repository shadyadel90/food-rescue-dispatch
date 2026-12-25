# Design handoff

- **Canvas:** [37 frames](https://claude.ai/artifact/PR2MQYRUv21jietbCfCCUj), private to its owner. The last page has colours, type, spacing, icons and states.
- **Screenshots of the running app:** [20 pictures](../design/screenshots/README.md).
- **As files:** `npm run design:frames`, then open `design/dist/design-frames/index.md`. `index.json` is the same list for a script.
- **Source of truth:** the built page. If the canvas and the page differ, the page is right. The canvas is a copy from 23 December 2026 and can fall behind.

## The rule behind the look

Pencil is what the reader proposed. Ink is what a person confirmed. The stamp is the rules. Never show a proposed value in ink, and never let a person place the stamp.

## Values

Tokens are at the top of `packages/ui/src/styles.css`, each with a light and a dark value. The Foundations frame shows them with their contrast.

- One accent, green, which also means Allow. Hold and Block share one warm tint and are told apart by their icon and words. Red is not used.
- Status is always an icon and a word as well as a colour.
- Readex Pro for both languages. No letter spacing in Arabic.
- Controls are at least 44 pixels tall.

## Arabic is not a translation layer

Layout mirrors, numbers use Arabic digits, and times follow the city. Check every change in Arabic on a phone first. It is the tightest case.

## States to keep

Empty, reading, reader failed, one or more warnings, Hold, Block, late approval, wrong code, code locked, damage at the door, charity refused, finished.

## Open for a designer

- Nobody has tested this with a baker, a dispatcher or a volunteer.
- No one has used it with a screen reader.
- The iPhone screens are drawings made from the app's words and data. Nobody has seen the app run.
- The wording in both languages needs a native editor, above all the Egyptian Arabic.
