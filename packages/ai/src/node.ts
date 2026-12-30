import { Gateway, type GatewayOptions } from './gateway.ts';
import { MemoryQuotaStore, type Price, type QuotaLimits } from './meter.ts';
import { AnthropicProvider } from './providers/anthropic.ts';
import { MockProvider } from './providers/mock.ts';
import { OpenAICompatibleProvider } from './providers/openai-compatible.ts';
import type { Provider } from './types.ts';

export { AnthropicProvider, OpenAICompatibleProvider };

/** List prices in micro-USD for a million tokens, copied on 23 Dec 2026. Check the provider's page before relying on them. */
const PRICES: Record<string, Price> = {
  'claude-opus-5-6': { inputMicroUsdPerMTok: 4_000_000, outputMicroUsdPerMTok: 20_000_000 },
  'claude-sonnet-5-6': { inputMicroUsdPerMTok: 2_000_000, outputMicroUsdPerMTok: 10_000_000 },
  'claude-haiku-5-5': { inputMicroUsdPerMTok: 100_000, outputMicroUsdPerMTok: 500_000 },
};
const DEFAULT_MODEL = 'claude-opus-5-6';

type Env = Record<string, string | undefined>;
const need = (env: Env, name: string): string => { const v = env[name]; if (!v) throw new Error(`Set ${name}`); return v; };
const whole = (env: Env, name: string): number => { const n = Number(need(env, name)); if (!Number.isInteger(n) || n < 0) throw new Error(`${name} must be a whole number`); return n; };
const priceFrom = (env: Env, prefix: string): Price => ({ inputMicroUsdPerMTok: whole(env, `${prefix}_INPUT_MICRO_USD_PER_MTOK`), outputMicroUsdPerMTok: whole(env, `${prefix}_OUTPUT_MICRO_USD_PER_MTOK`) });

/** An unreadable limit is an error. As a number it would be NaN, and nothing is ever above NaN. */
export function limitsFromEnv(env: Env = process.env): QuotaLimits {
  const or = (name: string, usual: number) => (env[name] ? whole(env, name) : usual);
  return { maxCallsPerDay: or('FRD_MAX_CALLS_PER_DAY', 200), maxMicroUsdPerDay: or('FRD_MAX_MICRO_USD_PER_DAY', 1_000_000) };
}

/** With no key the gateway uses the offline mock. With a key it uses live providers only, so a mock answer can never pass for a live one. */
export function gatewayFromEnv(env: Env = process.env, o: Partial<GatewayOptions> & { fetch?: typeof globalThis.fetch } = {}): Gateway {
  const { fetch, ...rest } = o;
  const providers: Provider[] = [];
  if (env['ANTHROPIC_API_KEY']) {
    const model = env['FRD_ANTHROPIC_MODEL'] || DEFAULT_MODEL;
    const custom = Boolean(env['FRD_ANTHROPIC_INPUT_MICRO_USD_PER_MTOK']);
    const price = custom ? priceFrom(env, 'FRD_ANTHROPIC') : PRICES[model];
    if (!price) throw new Error(`No price is known for "${model}". Set FRD_ANTHROPIC_INPUT_MICRO_USD_PER_MTOK and FRD_ANTHROPIC_OUTPUT_MICRO_USD_PER_MTOK`);
    providers.push(new AnthropicProvider({ apiKey: env['ANTHROPIC_API_KEY'], model, price, ...(fetch ? { fetch } : {}) }));
  }
  if (env['FRD_OPENAI_COMPAT_API_KEY']) providers.push(new OpenAICompatibleProvider({ apiKey: env['FRD_OPENAI_COMPAT_API_KEY'], baseUrl: need(env, 'FRD_OPENAI_COMPAT_BASE_URL'), model: need(env, 'FRD_OPENAI_COMPAT_MODEL'), price: priceFrom(env, 'FRD_OPENAI_COMPAT'), ...(fetch ? { fetch } : {}) }));
  if (providers.length === 0) providers.push(new MockProvider());
  const quota = new MemoryQuotaStore(limitsFromEnv(env));
  // A model on an ordinary computer can need a minute or more.
  const wait = env['FRD_READER_TIMEOUT_SECONDS'] ? { timeoutMs: whole(env, 'FRD_READER_TIMEOUT_SECONDS') * 1000 } : {};
  return new Gateway({ providers, quota, ...wait, ...rest });
}
