import type { Price } from '../meter.ts';
import { repairMessage } from '../prompt.ts';
import { forProvider } from '../schema.ts';
import { httpFailure, ProviderError, type Provider, type ProviderReply, type ProviderRequest } from '../types.ts';

interface ChatReply { choices?: { finish_reason?: string; message?: { content?: string | null; refusal?: string | null } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } }

/** For any server with an OpenAI style chat completions endpoint and strict JSON schema output. */
export class OpenAICompatibleProvider implements Provider {
  readonly id = 'openai-compatible';
  readonly mode = 'live';
  readonly model: string;
  readonly price: Price;
  readonly #key: string; readonly #url: string; readonly #fetch: typeof globalThis.fetch;
  constructor(o: { apiKey: string; model: string; baseUrl: string; price: Price; fetch?: typeof globalThis.fetch }) {
    this.model = o.model; this.price = o.price; this.#key = o.apiKey; this.#url = `${o.baseUrl.replace(/\/+$/, '')}/chat/completions`; this.#fetch = o.fetch ?? globalThis.fetch;
  }
  async complete(req: ProviderRequest): Promise<ProviderReply> {
    const messages = [{ role: 'system', content: req.system }, { role: 'user', content: req.user }];
    if (req.repair) messages.push({ role: 'assistant', content: req.repair.previous }, { role: 'user', content: repairMessage(req.repair.problems) });
    let res: Response;
    try {
      res = await this.#fetch(this.#url, {
        method: 'POST', signal: req.signal, headers: { 'content-type': 'application/json', authorization: `Bearer ${this.#key}` },
        body: JSON.stringify({ model: this.model, messages, max_completion_tokens: req.maxOutputTokens, response_format: { type: 'json_schema', json_schema: { name: 'offer', strict: true, schema: forProvider(req.schema) } } }),
      });
    } catch (e) {
      throw (e as Error).name === 'AbortError' ? new ProviderError('timeout', 'The provider took too long') : new ProviderError('network', 'Could not reach the provider');
    }
    if (!res.ok) throw new ProviderError(httpFailure(res.status), `The provider answered ${res.status}`);
    const body = (await res.json()) as ChatReply;
    const c = body.choices?.[0], { prompt_tokens: i, completion_tokens: n } = body.usage ?? {}, usage = Number.isInteger(i) && Number.isInteger(n) ? { inputTokens: i!, outputTokens: n! } : null;
    if (c?.message?.refusal) throw new ProviderError('refusal', 'The provider declined', usage);
    if (c?.finish_reason !== 'stop' || typeof c.message?.content !== 'string') throw new ProviderError('incomplete', 'The answer stopped early', usage);
    if (!usage) throw new ProviderError('incomplete', 'The answer had no usage, so its cost is unknown');
    return { text: c.message.content, ...usage, estimated: false };
  }
}
