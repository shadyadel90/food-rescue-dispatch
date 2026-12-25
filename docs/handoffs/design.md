# Design handoff

- **Canvas of the first look:** [37 frames](https://claude.ai/artifact/PR2MQYRUv21jietbCfCCUj), private to its owner. The last page has colours, type, spacing, icons and states.
- **Screenshots of the running app:** [20 pictures](../design/screenshots/README.md).
- **As files:** `npm run design:frames`, then open `design/dist/design-frames/index.md`. `index.json` is the same list for a script.
- **Source of truth:** the built page. If the canvas and the page differ, the page is right. The canvas is a copy from 23 December 2026 and can fall behind.

## The rule behind the look

One thing to do on each screen. What is known gets a tick, what is not known is one question, and the rules answer in one sentence. A value that nobody has confirmed is never shown as settled, and no button lets a person change the answer of the rules.

## Values

Tokens are at the top of `packages/ui/src/styles.css`, each with a light and a dark value. The Foundations frame shows them with their contrast.

- One accent, a soft green. A held offer has an ochre dot and a blocked one a clay dot, and nothing else is coloured.
- Status is always a word. The dot only repeats it.
- Glass on one card, and on a phone on the bar with the action. Never glass on glass.
- Readex Pro for both languages. No letter spacing in Arabic.
- Controls are at least 44 pixels tall.

## Arabic is not a translation layer

Layout mirrors, numbers use Arabic digits, and times follow the city. Check every change in Arabic on a phone first. It is the tightest case.

## States to keep

Empty, reading, reader failed, one or more warnings, Hold, Block, late approval, wrong code, code locked, damage at the door, charity refused, finished.

## Open for a designer

- Nobody has tested this with a donor, a dispatcher or a volunteer.
- No one has used it with a screen reader.
- The iPhone app still has its earlier look. Drawings of the calm one wait for the owner's word.
- The wording in both languages needs a native editor, above all the Egyptian Arabic.
