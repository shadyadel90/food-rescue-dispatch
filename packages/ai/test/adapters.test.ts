import test from 'node:test';
import assert from 'node:assert/strict';
import { ProviderError, EXTRACTION_SCHEMA, buildPrompt } from '../src/index.ts';
import { AnthropicProvider, OpenAICompatibleProvider, gatewayFromEnv, limitsFromEnv } from '../src/node.ts';

// Hand-written HTTP answers in each provider's documented shape. No live call is made in this file.
const KEY = 'test-key-not-real';
const reply = (status: number, body: unknown) => { const calls: { url: string; init: RequestInit }[] = []; const fetch = (async (url: string | URL | Request, init?: RequestInit) => { calls.push({ url: String(url instanceof Request ? url.url : url), init: init! }); return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }); }) as typeof globalThis.fetch; return { fetch, calls }; };
const req = () => { const p = buildPrompt({ message: 'hello', photos: [], locale: 'en-GB' }); return { ...p, schema: EXTRACTION_SCHEMA, maxOutputTokens: 4000, signal: AbortSignal.timeout(2000), input: { message: 'hello', photos: [], locale: 'en-GB' }, repair: null }; };
const price = { inputMicroUsdPerMTok: 1, outputMicroUsdPerMTok: 1 };
const msg = (o: object) => ({ id: 'm', type: 'message', role: 'assistant', model: 'some-model', content: [{ type: 'text', text: '{"a":1}' }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 12, output_tokens: 3 }, ...o });

test('anthropic adapter: asks for schema output, sends no tools, reads usage', async () => {
  const { fetch, calls } = reply(200, msg({}));
  const r = await new AnthropicProvider({ apiKey: KEY, model: 'some-model', price, fetch }).complete(req());
  assert.deepEqual(r, { text: '{"a":1}', inputTokens: 12, outputTokens: 3, estimated: false });
  const body = JSON.parse(String(calls[0]!.init.body));
  assert.equal(body.output_config.format.type, 'json_schema'); assert.equal(body.tools, undefined);
  assert.doesNotMatch(JSON.stringify(body.output_config), /maxLength|maximum|minimum|maxItems/);
  assert.doesNotMatch(String(calls[0]!.init.body), new RegExp(KEY));
});
test('anthropic adapter: cached input tokens still count as input', async () => {
  const { fetch } = reply(200, msg({ usage: { input_tokens: 10, cache_read_input_tokens: 5, cache_creation_input_tokens: 2, output_tokens: 1 } }));
  assert.equal((await new AnthropicProvider({ apiKey: KEY, model: 'm', price, fetch }).complete(req())).inputTokens, 17);
});
for (const [name, status, body, code] of [['refusal', 200, msg({ stop_reason: 'refusal', content: [] }), 'refusal'], ['cut off', 200, msg({ stop_reason: 'max_tokens' }), 'incomplete'], ['schema failure', 200, msg({ stop_reason: 'schema_enforcement_failed' }), 'incomplete'], ['overload', 529, { type: 'error', error: { type: 'overloaded_error', message: 'x' } }, 'http'], ['rate limit', 429, { type: 'error', error: { type: 'rate_limit_error', message: 'x' } }, 'http']] as const)
  test(`anthropic adapter: ${name} becomes a typed failure`, async () => {
    const { fetch, calls } = reply(status, body);
    await assert.rejects(new AnthropicProvider({ apiKey: KEY, model: 'm', price, fetch }).complete(req()), (e) => e instanceof ProviderError && e.reason === code && !e.message.includes(KEY));
    assert.equal(calls.length, 1); // retries belong to the gateway
  });
const chat = (o: object) => ({ choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: '{"a":1}', ...o } }], usage: { prompt_tokens: 9, completion_tokens: 2 } });
test('openai-compatible adapter: strict schema, no tools, usage, base URL', async () => {
  const { fetch, calls } = reply(200, chat({}));
  const r = await new OpenAICompatibleProvider({ apiKey: KEY, model: 'm', baseUrl: 'https://llm.example/v1', price, fetch }).complete(req());
  assert.deepEqual(r, { text: '{"a":1}', inputTokens: 9, outputTokens: 2, estimated: false });
  assert.equal(calls[0]!.url, 'https://llm.example/v1/chat/completions');
  const body = JSON.parse(String(calls[0]!.init.body)); assert.equal(body.response_format.json_schema.strict, true); assert.equal(body.tools, undefined);
});
test('openai-compatible adapter: refusal and HTTP errors are typed and never leak the key', async () => {
  const mk = (s: number, b: unknown) => new OpenAICompatibleProvider({ apiKey: KEY, model: 'm', baseUrl: 'https://llm.example/v1', price, fetch: reply(s, b).fetch }).complete(req());
  await assert.rejects(mk(200, chat({ content: null, refusal: 'no' })), (e) => e instanceof ProviderError && e.reason === 'refusal');
  await assert.rejects(mk(500, { error: { message: `bad ${KEY}` } }), (e) => e instanceof ProviderError && e.reason === 'http' && !e.message.includes(KEY));
});
test('environment: no key means the offline mock, a key puts live providers first', () => {
  assert.deepEqual(gatewayFromEnv({}).providerIds, ['mock']);
  assert.deepEqual(gatewayFromEnv({ ANTHROPIC_API_KEY: KEY }).providerIds, ['anthropic']);
  const both = { ANTHROPIC_API_KEY: KEY, FRD_OPENAI_COMPAT_API_KEY: KEY, FRD_OPENAI_COMPAT_BASE_URL: 'https://llm.example/v1', FRD_OPENAI_COMPAT_MODEL: 'm', FRD_OPENAI_COMPAT_INPUT_MICRO_USD_PER_MTOK: '1000000', FRD_OPENAI_COMPAT_OUTPUT_MICRO_USD_PER_MTOK: '2000000' };
  assert.deepEqual(gatewayFromEnv(both).providerIds, ['anthropic', 'openai-compatible']);
  assert.throws(() => gatewayFromEnv({ FRD_OPENAI_COMPAT_API_KEY: KEY }), /FRD_OPENAI_COMPAT_BASE_URL/);
  assert.throws(() => gatewayFromEnv({ ANTHROPIC_API_KEY: KEY, FRD_ANTHROPIC_MODEL: 'unlisted' }), /price/i);
});
test('daily limits come from the environment, and a limit that is not a number is refused', () => {
  assert.deepEqual(limitsFromEnv({}), { maxCallsPerDay: 200, maxMicroUsdPerDay: 1_000_000 });
  assert.deepEqual(limitsFromEnv({ FRD_MAX_CALLS_PER_DAY: '5', FRD_MAX_MICRO_USD_PER_DAY: '' }), { maxCallsPerDay: 5, maxMicroUsdPerDay: 1_000_000 });
  assert.throws(() => limitsFromEnv({ FRD_MAX_CALLS_PER_DAY: 'many' }), /whole number/);
});
test('a live gateway does not quietly fall back to the mock', async () => {
  const g = gatewayFromEnv({ ANTHROPIC_API_KEY: KEY }, { fetch: reply(500, { type: 'error', error: { type: 'api_error', message: 'x' } }).fetch });
  const r = await g.extract({ message: '40 plain rolls', photos: [], locale: 'en-GB' }, { tenantId: 't', regionId: 'r', countryCode: 'GB' });
  assert.equal(r.ok, false); assert.doesNotMatch(JSON.stringify(r.trace), new RegExp(KEY));
});
test('a model on this computer: a free price and any word as the key, asked at its own address, with the contact details hidden', async () => {
  const answer = { intent: 'not_offer', language: 'en', lines: [], pickupBeforeHour: { value: null, evidence: null, confidence: 'none' }, claimedStillInDate: false, suspectedInstructions: [] };
  const { fetch, calls } = reply(200, chat({ content: JSON.stringify(answer) }));
  const local = { FRD_OPENAI_COMPAT_API_KEY: 'local', FRD_OPENAI_COMPAT_BASE_URL: 'http://ollama:11434/v1', FRD_OPENAI_COMPAT_MODEL: 'invented-model', FRD_OPENAI_COMPAT_INPUT_MICRO_USD_PER_MTOK: '0', FRD_OPENAI_COMPAT_OUTPUT_MICRO_USD_PER_MTOK: '0' };
  const g = gatewayFromEnv(local, { fetch }); assert.deepEqual(g.providerIds, ['openai-compatible']);
  const r = await g.extract({ message: 'call me on 07700 900123', photos: [], locale: 'en-GB' }, { tenantId: 't', regionId: 'r', countryCode: 'GB' });
  assert.ok(r.ok); assert.equal(r.trace.mode, 'live'); assert.equal(r.trace.totalCostMicroUsd, 0); assert.equal(calls[0]!.url, 'http://ollama:11434/v1/chat/completions');
  assert.match(String(calls[0]!.init.body), /call me on \[phone\]/); assert.doesNotMatch(String(calls[0]!.init.body), /900123/);
});
test('how long a reader may take comes from the environment', async () => {
  const slow = ((_: unknown, init?: RequestInit) => new Promise((_ok, no) => { init!.signal!.addEventListener('abort', () => no(Object.assign(new Error('x'), { name: 'AbortError' }))); })) as typeof globalThis.fetch;
  const env = { FRD_OPENAI_COMPAT_API_KEY: KEY, FRD_OPENAI_COMPAT_BASE_URL: 'https://llm.example/v1', FRD_OPENAI_COMPAT_MODEL: 'm', FRD_OPENAI_COMPAT_INPUT_MICRO_USD_PER_MTOK: '0', FRD_OPENAI_COMPAT_OUTPUT_MICRO_USD_PER_MTOK: '0', FRD_READER_TIMEOUT_SECONDS: '1' };
  const r = await gatewayFromEnv(env, { fetch: slow }).extract({ message: '40 rolls', photos: [], locale: 'en-GB' }, { tenantId: 't', regionId: 'r', countryCode: 'GB' });
  assert.ok(!r.ok); assert.ok(r.trace.steps.some((s) => s.params['reason'] === 'timeout'));
  assert.throws(() => gatewayFromEnv({ ...env, FRD_READER_TIMEOUT_SECONDS: 'long' }), /whole number/);
});
test('an answer that was cut off or refused still says what it used', async () => {
  const used = { inputTokens: 100, outputTokens: 8000 }, says = (body: object) => (async () => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })) as typeof fetch, price = { inputMicroUsdPerMTok: 1, outputMicroUsdPerMTok: 1 };
  for (const stop_reason of ['max_tokens', 'refusal']) await assert.rejects(new AnthropicProvider({ apiKey: 'k', model: 'm', price, fetch: says({ ...msg({ stop_reason }), usage: { input_tokens: 90, cache_read_input_tokens: 10, output_tokens: 8000 } }) }).complete(req()), (e) => { assert.deepEqual((e as ProviderError).usage, used); return true; });
  for (const c of [{ finish_reason: 'length', message: { content: '{' } }, { finish_reason: 'stop', message: { content: null, refusal: 'no' } }]) await assert.rejects(new OpenAICompatibleProvider({ apiKey: 'k', model: 'm', baseUrl: 'https://x.test/v1', price, fetch: says({ choices: [c], usage: { prompt_tokens: 100, completion_tokens: 8000 } }) }).complete(req()), (e) => { assert.deepEqual((e as ProviderError).usage, used); return true; });
});
