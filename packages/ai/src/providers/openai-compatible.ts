import type { Price } from '../meter.ts';
import { repairMessage } from '../prompt.ts';
import { forProvider } from '../schema.ts';
import { httpFailure, ProviderError, type Provider, type ProviderReply, type ProviderRequest } from '../types.ts';

interface ChatReply { choices?: { finish_reason?: string; message?: { content?: string | null; refusal?: string | null } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } }

const MOST = 1_000_000;
/** The answer as text. An answer past the limit is dropped, not read to its end. */
async function short(res: Response): Promise<string> {
  const parts: Uint8Array[] = []; let size = 0;
  for await (const part of res.body ?? []) { size += part.length; if (size > MOST) throw new ProviderError('incomplete', 'The answer was too long'); parts.push(part); }
  return Buffer.concat(parts).toString('utf8');
}

/** For any server with an OpenAI style chat completions endpoint and strict JSON schema output. */
export class OpenAICompatibleProvider implements Provider {
  readonly id = 'openai-compatible';
  readonly mode = 'live';
  readonly model: string;
  readonly price: Price;
  readonly #key: string; readonly #url: string; readonly #fetch: typeof globalThis.fetch;
  constructor(o: { apiKey: string; model: string; baseUrl: string; price: Price; fetch?: typeof globalThis.fetch }) {
    const { protocol, hostname } = new URL(o.baseUrl);
    if (protocol !== 'https:' && !(protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(hostname))) throw new Error('The address of the model provider must start with https');
    this.model = o.model; this.price = o.price; this.#key = o.apiKey; this.#url = `${o.baseUrl.replace(/\/+$/, '')}/chat/completions`; this.#fetch = o.fetch ?? globalThis.fetch;
  }
  async complete(req: ProviderRequest): Promise<ProviderReply> {
    const messages = [{ role: 'system', content: req.system }, { role: 'user', content: req.user }];
    if (req.repair) messages.push({ role: 'assistant', content: req.repair.previous }, { role: 'user', content: repairMessage(req.repair.problems) });
    let res: Response;
    try {
      res = await this.#fetch(this.#url, {
        method: 'POST', redirect: 'error', signal: req.signal, headers: { 'content-type': 'application/json', authorization: `Bearer ${this.#key}` },
        body: JSON.stringify({ model: this.model, messages, max_completion_tokens: req.maxOutputTokens, response_format: { type: 'json_schema', json_schema: { name: 'offer', strict: true, schema: forProvider(req.schema) } } }),
      });
    } catch (e) {
      throw (e as Error).name === 'AbortError' ? new ProviderError('timeout', 'The provider took too long') : new ProviderError('network', 'Could not reach the provider');
    }
    if (!res.ok) throw new ProviderError(httpFailure(res.status), `The provider answered ${res.status}`);
    const body = JSON.parse(await short(res)) as ChatReply;
    const c = body.choices?.[0], { prompt_tokens: i, completion_tokens: n } = body.usage ?? {}, usage = Number.isInteger(i) && Number.isInteger(n) ? { inputTokens: i!, outputTokens: n! } : null;
    if (c?.message?.refusal) throw new ProviderError('refusal', 'The provider declined', usage);
    if (c?.finish_reason !== 'stop' || typeof c.message?.content !== 'string') throw new ProviderError('incomplete', 'The answer stopped early', usage);
    if (!usage) throw new ProviderError('incomplete', 'The answer had no usage, so its cost is unknown');
    return { text: c.message.content, ...usage, estimated: false };
  }
}
