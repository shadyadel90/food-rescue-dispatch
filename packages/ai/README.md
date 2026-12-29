# @frd/ai

The only way to reach a model. It returns observations for a person to check, or a failure. It holds no reference to rules, offers or commands.

`gatewayFromEnv()` picks the readers:

| Keys set | Readers used |
|---|---|
| None | The offline keyword reader. The trace says `mock` and the cost is simulated |
| `ANTHROPIC_API_KEY` | Anthropic |
| The five `FRD_OPENAI_COMPAT_` values: key, address, model and two prices | That endpoint. With an Anthropic key as well, it comes second, when Anthropic fails |

Before any of them reads, `src/mask.ts` puts `[phone]`, `[email]`, `[link]` or `[number]` in place of contact details. The cache and the check of the quotes see the same text. Counts, dates, times and temperatures stay. A name, or a number written in words, is not found.

`FRD_READER_TIMEOUT_SECONDS` is how long a reader may take, 20 without it. How to try a free or a local model is in the [runbook](../../docs/handoffs/runbook.md#use-a-real-model).

With a key set, the offline reader is never used as a fallback.

**No live call has been made with either adapter.** Their tests use hand-written HTTP answers. Prices are in `src/node.ts`, copied on 23 December 2026, so check them first. A model that is not listed there needs `FRD_ANTHROPIC_INPUT_MICRO_USD_PER_MTOK` and `FRD_ANTHROPIC_OUTPUT_MICRO_USD_PER_MTOK`.

To add a reader, implement `Provider` from `src/types.ts`: an id, a model, a price, a mode and one `complete` call. Throw a `ProviderError` when it fails, so the gateway can move on.
