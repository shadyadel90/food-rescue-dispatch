# Design

- **Canvas:** [Food Rescue Dispatch design](https://claude.ai/artifact/PR2MQYRUv21jietbCfCCUj). Private to its owner. Five pages: website, dashboard, walkthrough, rules and results, foundations.
- **Frames as files:** `npm run design:frames` draws them from the built page into `design/dist/design-frames`, with an index. Each file stands alone.
- **Prompts for Google Stitch:** [stitch-prompts.md](stitch-prompts.md).
- **For a designer taking over:** [the design handoff](../handoffs/design.md).

Every frame shows something that is built. If a later frame shows an idea, its title must say "Proposal".

## The idea

Pencil, ink, stamp. The reader proposes in pencil, a person confirms in ink, and fixed rules stamp the docket. The docket is the only decorated thing on a screen. Everything around it stays quiet: neutral greys, one petrol accent, hairlines, no cards inside cards.

## How it was made and checked

| Step | Used | Result |
|---|---|---|
| Direction | Anthropic's Frontend Design skill | The docket as the one memorable thing, and one accent |
| Anti-slop audit | Damir Sokolovsky's unslop checklist, with its right-to-left notes, read and applied by hand | Mirrored layout, Arabic digits, no letter spacing in Arabic, no emoji |
| Anti-slop scan | Impeccable 4.13.20 by Paul Bakaus, run by hand on ten rendered pages on 23 December 2026 | One finding, a skipped heading level, fixed. The output was not kept |
| Accessibility | axe-core on every view, every step, Hold and Block, in two languages, two sizes and dark | No finding left. It cannot replace a person with a screen reader |

Mobbin and Subframe need an account sign-in and were not used.

## Licences

Readex Pro, SIL Open Font License 1.1. Lucide icons, ISC. Both may be bundled. unslop is CC BY 4.0 and Impeccable is Apache 2.0. Neither is copied into this repository.
