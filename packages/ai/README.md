# @frd/ai

The only way to reach a model. It returns observations for a person to check, or a failure. It holds no reference to rules, offers or commands.

`gatewayFromEnv()` picks the readers:

| Keys set | Readers used |
|---|---|
| None | The offline keyword reader. The trace says `mock` and the cost is simulated |
| `ANTHROPIC_API_KEY` | Anthropic |
| `FRD_OPENAI_COMPAT_API_KEY` too | Anthropic, then the OpenAI style endpoint when it fails |

With a key set, the offline reader is never used as a fallback.

**No live call has been made with either adapter.** Their tests use hand-written HTTP answers. Prices are in `src/node.ts`, copied on 23 December 2026, so check them first.

To add a reader, implement `Provider` from `src/types.ts`: an id, a model, a price, a mode and one `complete` call. Throw a `ProviderError` when it fails, so the gateway can move on.
