import Anthropic from '@anthropic-ai/sdk';
import type { Price } from '../meter.ts';
import { repairMessage } from '../prompt.ts';
import { forProvider } from '../schema.ts';
import { httpFailure, ProviderError, type Provider, type ProviderReply, type ProviderRequest } from '../types.ts';

export class AnthropicProvider implements Provider {
  readonly id = 'anthropic';
  readonly mode = 'live';
  readonly model: string;
  readonly price: Price;
  readonly #client: Anthropic;
  constructor(o: { apiKey: string; model: string; price: Price; fetch?: typeof globalThis.fetch }) {
    this.model = o.model; this.price = o.price;
    this.#client = new Anthropic({ apiKey: o.apiKey, maxRetries: 0, ...(o.fetch ? { fetch: o.fetch } : {}) }); // the gateway owns retries and failover
  }
  async complete(req: ProviderRequest): Promise<ProviderReply> {
    let m: Anthropic.Message;
    try {
      m = await this.#client.messages.create({
        model: this.model, max_tokens: req.maxOutputTokens, system: req.system,
        messages: [{ role: 'user', content: req.repair ? `${req.user}\n\nYour earlier answer:\n${req.repair.previous}\n\n${repairMessage(req.repair.problems)}` : req.user }],
        output_config: { effort: 'low', format: { type: 'json_schema', schema: forProvider(req.schema) as Record<string, unknown> } },
      }, { signal: req.signal });
    } catch (e) {
      if (e instanceof Anthropic.APIConnectionTimeoutError || e instanceof Anthropic.APIUserAbortError) throw new ProviderError('timeout', 'The provider took too long');
      if (e instanceof Anthropic.APIConnectionError) throw new ProviderError('network', 'Could not reach the provider');
      if (e instanceof Anthropic.APIError) throw new ProviderError(httpFailure(e.status), `The provider answered ${e.status}`);
      throw e;
    }
    const u = m.usage;
    // Cached input is counted at the full input price, so the meter can only overstate it.
    const usage = { inputTokens: u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0), outputTokens: u.output_tokens };
    if (m.stop_reason === 'refusal') throw new ProviderError('refusal', 'The provider declined', usage);
    if (m.stop_reason !== 'end_turn') throw new ProviderError('incomplete', `The answer stopped early: ${m.stop_reason}`, usage);
    const text = m.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
    return { text, ...usage, estimated: false };
  }
}
