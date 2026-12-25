# Design system, Bilhana

The built page is the source of truth. If a canvas and the page differ, the page is right. Designer notes: [docs/handoffs/design.md](../docs/handoffs/design.md). Process: [docs/design/README.md](../docs/design/README.md).

Tokens live at the top of `packages/ui/src/styles.css`. The choice behind them is [ADR 0023](../docs/adr/0023-calm-look.md).

## Idea

One quiet ground, one green, one thing to do on each screen. What is known is a row with a tick. What is not known is one question. The rules answer in one sentence, and no person can change it.

## Tokens

- Ground, one soft light, ink, second ink, one green accent.
- An ochre dot for Hold and a clay dot for Block. The word beside the dot carries the meaning.
- Glass on one card, and on a phone on the bar with the action.
- Readex Pro for Arabic and English. No letter spacing in Arabic.
- Controls at least 44 pixels tall, buttons 50 to 54.
- Light and dark via `light-dark()` and `prefers-color-scheme`.

## RTL and `<bdi>`

Arabic is not a translation layer. Layout uses logical properties. Numbers use Arabic digits. Times follow the city.

Isolate Latin codes, times, pack ids, logins and trace ids with `<bdi>` (and `dir="ltr"` where a code must stay left-to-right). `<bdi>` is in use for handover codes, source labels, and trace fragments.

Do not flip logos, search, checkmarks or clocks in RTL. Directional chevrons may mirror.

## Surfaces

| Surface | Where |
|---|---|
| Public demo | `apps/demo` |
| Signed-in web app | `apps/web` |
| iPhone drawings | `docs/design/screenshots/iphone/` — the app on a simulator, in its earlier look |

## States to keep

Empty, reading, reader failed, warnings, Hold, Block, late approval, wrong code, code locked, damage at the door, charity refused, finished, offline queue.

## Open

No donor, dispatcher or volunteer has been tested. No screen-reader session. Native editors still needed for both languages, especially Egyptian Arabic.
