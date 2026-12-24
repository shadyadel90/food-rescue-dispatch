# Design system — Stillwarm

The built page is the source of truth. If a canvas and the page differ, the page is right. Designer notes: [docs/handoffs/design.md](../docs/handoffs/design.md). Process: [docs/design/README.md](../docs/design/README.md).

This file does not restyle the product. Open pull request [#39](https://github.com/shadyadel90/food-rescue-dispatch/pull/39) holds the paper-and-ink operational polish. Tokens on `main` still live at the top of `packages/ui/src/styles.css`.

## Idea

Pencil is what the reader proposed. Ink is what a person confirmed. The stamp is the rules. Never show a proposed value in ink, and never let a person place the stamp.

## Tokens on main

- Canvas, paper, ink, one petrol accent.
- Green, amber and red mean Allow, Hold and Block only.
- Status is an icon and a word as well as a colour.
- Readex Pro for Arabic and English. No letter spacing in Arabic.
- Controls at least 44 pixels tall.
- Light and dark via `light-dark()` and `prefers-color-scheme`.

PR #39 proposes a paper-white canvas, warm stone bands, warm ink actions, monospace operational figures, and crisp evidence frames. Those CSS files are owned by that PR.

## RTL and `<bdi>`

Arabic is not a translation layer. Layout uses logical properties. Numbers use Arabic digits. Times follow the city.

Isolate Latin codes, times, pack ids, logins and trace ids with `<bdi>` (and `dir="ltr"` where a code must stay left-to-right). PR #39 extends that wrapping on the docket and demo pages. Existing `<bdi>` use on `main` includes handover codes, source labels, and trace fragments.

Do not flip logos, search, checkmarks or clocks in RTL. Directional chevrons may mirror.

## Surfaces

| Surface | Where |
|---|---|
| Public demo | `apps/demo` |
| Signed-in web app | `apps/web` |
| iPhone drawings | `docs/design/screenshots/iphone/` — the app has not been run |

## States to keep

Empty, reading, reader failed, warnings, Hold, Block, late approval, wrong code, code locked, damage at the door, charity refused, finished, offline queue.

## Open

No baker, dispatcher or volunteer has been tested. No screen-reader session. Native editors still needed for both languages, especially Egyptian Arabic.
