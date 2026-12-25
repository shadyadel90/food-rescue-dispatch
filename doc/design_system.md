# Design system — Stillwarm

The built page is the source of truth. If a canvas and the page differ, the page is right. Designer notes: [docs/handoffs/design.md](../docs/handoffs/design.md). Process: [docs/design/README.md](../docs/design/README.md).

## Idea

Pencil is what the reader proposed. Ink is what a person confirmed. The stamp is the rules. Never show a proposed value in ink, and never let a person place the stamp.

## Look 1

One calm ground, white cards, one green button. No shadow, no gradient, no border on a control or a card. One question on a screen, one filled button, and under it one quiet line of text. The owner chose it from drawings on 25 December 2026.

| Token | Light | Role |
|---|---|---|
| `--bg` / `--paper` | #f7f6f3 / #ffffff | The page, cards and fields |
| `--ink` / `--soft` | #353a36 / #6c6f69 | Text, quiet text |
| `--sink` / `--line` | #ebeae4 / #ecebe6 | Soft fill, the line between two rows |
| `--action-bg` | #5a7869 | The main button |
| `--accent` | #4e6b5c | Links and Allow. Darker than the button, so that it reads at 4.5 to 1 |
| `--hold`, `--block` / `--hold-fill` | #7a6440 / #f3ede0 | A problem. Warm, never red |
| `--radius-md` / `--radius-sm` | 7 / 5 | The corner, and the corner inside a card |
| `--tall` / `--touch` | 52 / 44 | Button and smallest target. 56 and 48 on Android |

- Hold and Block share a tint, so the icon and the words tell them apart. They always stand beside it.
- Title 28, body 17, rows 16, small 14, the charity's number 52. Weights 400 and 500. Readex Pro for both scripts, with no letter spacing in Arabic.
- The bar has three places: words at the top of a computer, icons under the thumb on a phone.
- Light and dark via `light-dark()`, `data-theme` and `prefers-color-scheme`.

## Kinds of food

The page offers nine kinds. `factsNeeded` in `packages/domain` says what each one has to be asked, and the form asks that and nothing else: soup gets its temperature, when that was read, the minutes out of the fridge and its date label, and carrots get none of these.

- The donor types the temperature. The screen never proposes one.
- Food that no official rule clears stops at "Paused until we’re sure". A dispatcher answers with one of two buttons, and a colleague approves.
- The words promise nothing about safety. They say which rule was met, or that a person has to look.

## RTL and `<bdi>`

Arabic is not a translation layer. Layout uses logical properties. Numbers use Arabic digits. Times follow the city.

Isolate Latin codes, times, pack ids, logins and trace ids with `<bdi>` (and `dir="ltr"` where a code must stay left-to-right).  Existing `<bdi>` use on `main` includes handover codes, source labels, and trace fragments.

Do not flip logos, search, checkmarks or clocks in RTL. Directional chevrons may mirror.

## Surfaces

| Surface | Where |
|---|---|
| Public demo | `apps/demo` |
| Signed-in web app | `apps/web` |
| iPhone pictures | `docs/design/screenshots/iphone/`, taken by the tests on a simulated iPhone |

## States to keep

Empty, reading, reader failed, warnings, Hold, Block, late approval, wrong code, code locked, damage at the door, charity refused, finished, offline queue.

## Open

No baker, dispatcher or volunteer has been tested. No screen-reader session. Native editors still needed for both languages, especially Egyptian Arabic.
