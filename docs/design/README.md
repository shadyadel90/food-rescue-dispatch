# Design

- **Figma:** [the designs, open to anyone to look at](https://www.figma.com/design/i3RFX3El1bfqC0KGsasA02). Colours and sizes are on page 1, Stillwarm on page 2. Drawings, with invented data.
- **Canvas:** [Stillwarm design](https://claude.ai/artifact/PR2MQYRUv21jietbCfCCUj). Private to its owner. It can fall behind the app.
- **Screenshots:** [20 pictures](screenshots/README.md) of the running app and website. `npm run screenshots` takes them again, and `npm run screenshots flow` only those with that word in their name.
- **Frames as files:** `npm run design:frames` draws 75 frames into `design/dist/design-frames`, with an index: 37 of the demo page and 38 of the iPhone app. Each file stands alone.
- **Colours, type and spacing:** the top of [`packages/ui/src/styles.css`](../../packages/ui/src/styles.css).
- **Words, in both languages:** [`packages/ui/src/strings.ts`](../../packages/ui/src/strings.ts), [`apps/web/src/words.ts`](../../apps/web/src/words.ts) and `admin-words.ts` beside it. The iPhone app gets the same words from `npm run ios:words`.
- **Prompts for Google Stitch:** [stitch-prompts.md](stitch-prompts.md).
- **For a designer taking over:** [the design handoff](../handoffs/design.md).

Every frame of the pages shows something that is built. The iPhone frames are drawn from its words and its data, because nobody has run that app yet. If a later frame shows an idea, its title must say "Proposal".

## The idea

Pencil, ink, stamp. The reader proposes in pencil, a person confirms in ink, and fixed rules stamp the docket. The docket is the only decorated thing on a screen. Everything around it stays quiet. On a phone and on a computer a screen asks one question, and the docket waits folded under it. The look is written down in [the design system](../../doc/design_system.md). The screenshots show the look before it until they are taken again.

## How it was made and checked

| Step | Used | Result |
|---|---|---|
| Direction | Anthropic's Frontend Design skill | The docket as the one memorable thing, and one accent |
| Anti-slop audit | Damir Sokolovsky's unslop checklist, with its right-to-left notes, read and applied by hand | Mirrored layout, Arabic digits, no letter spacing in Arabic, no emoji |
| Anti-slop scan | Impeccable 4.13.20 by Paul Bakaus, run by hand on ten rendered pages on 23 December 2026 | One finding, a skipped heading level, fixed. The output was not kept |
| Critique of the web app | Anthropic's Design plugin, `design-critique`, on 20 screenshots | The phone header went from two rows to one line and a name. No count beside an empty group. The number of a rule now reads "Rule R2:", since it looked like a pass under "Contains cream" |
| Wording, in both languages | The same plugin, `ux-copy` | Buttons name what they do ("Refuse the food", not "Refuse it"). Empty lists say when something will appear. A message that is not an offer says how to fix it. No "current clock" |
| Accessibility review | The same plugin, `accessibility-review`, WCAG 2.1 AA | The tab names the screen. A failed sign-in is tied to its fields. Nothing is cut off at 320 pixels or with wider text spacing. The whole approval works from the keyboard. Each has a browser test |
| Accessibility scan | axe-core on every view, every step, Hold and Block, in two languages, two sizes and dark | No finding left. It cannot replace a person with a screen reader |

Mobbin's server did not start and Subframe needs an account, so neither was used. unslop and Impeccable were used in sprint 1 only.

## Licences

Readex Pro, SIL Open Font License 1.1. Lucide icons, ISC. Both may be bundled. unslop is CC BY 4.0 and Impeccable is Apache 2.0. Neither is copied into this repository.
