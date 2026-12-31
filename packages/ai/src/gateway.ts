import { CircuitBreaker, type Actor, type Extraction } from '@frd/domain';
import { cacheKey, MemoryCache, type ExtractionCache } from './cache.ts';
import { dropUnsupported, type Unsupported } from './evidence.ts';
import { scanForInstructions } from './injection.ts';
import { maskInput } from './mask.ts';
import { costMicroUsd, type QuotaStore } from './meter.ts';
import { buildPrompt, PROMPT_VERSION } from './prompt.ts';
import { EXTRACTION_SCHEMA, validate } from './schema.ts';
import { ProviderError, type ExtractionInput, type Provider, type ProviderFailure, type ProviderReply, type ProviderRequest, type Scope, type Trace, type TraceStage, type TraceStep } from './types.ts';

export interface GatewayOptions {
  /** Tried in order. */
  providers: readonly Provider[];
  quota: QuotaStore;
  cache?: ExtractionCache | null;
  timeoutMs?: number;
  maxOutputTokens?: number;
  clock?: () => number;
}
export type ExtractResult =
  | { ok: true; extraction: Extraction; unsupported: Unsupported[]; provider: Extract<Actor, { kind: 'model' }>; trace: Trace }
  | { ok: false; reason: 'quota_exceeded' | 'all_providers_failed'; trace: Trace };

/** Failures that say the provider is down. A refusal or a cut-off answer is about one message, and must not switch the provider off for everyone. */
const OUTAGE: readonly ProviderFailure[] = ['timeout', 'network', 'http'];

/** Failures before any work was done, so nothing is billed. */
const UNBILLED: readonly ProviderFailure[] = ['http', 'rejected', 'network'];

/** The only way to reach a model. It returns observations or a failure. It holds no reference to rules, offers or commands. */
export class Gateway {
  readonly #o: Required<Omit<GatewayOptions, 'cache'>> & { cache: ExtractionCache | null };
  readonly #breakers: Map<string, CircuitBreaker>;
  constructor(o: GatewayOptions) {
    if (o.providers.length === 0) throw new Error('The gateway needs at least one provider');
    this.#o = { timeoutMs: 20_000, maxOutputTokens: 8000, clock: Date.now, ...o, cache: o.cache === undefined ? new MemoryCache() : o.cache };
    this.#breakers = new Map(o.providers.map((p) => [p.id, new CircuitBreaker()]));
  }
  get providerIds(): string[] { return this.#o.providers.map((p) => p.id); }

  /** One gateway should serve every request, since the cache and the breakers live in it. Pass a quota store when it differs by request. */
  async extract(asWritten: ExtractionInput, scope: Scope, quota: QuotaStore = this.#o.quota): Promise<ExtractResult> {
    const input = maskInput(asWritten); // nothing below may see the text as it was written
    const { cache, clock, providers } = this.#o;
    const steps: TraceStep[] = [];
    const add = (stage: TraceStage, code: string, status: TraceStep['status'] = 'ok', params: TraceStep['params'] = {}, more: Partial<TraceStep> = {}) => { steps.push({ stage, code, status, params, ...more }); };
    const trace = (): Trace => {
      const modes = new Set(steps.map((s) => s.mode).filter((m) => m !== undefined));
      return {
        mode: modes.size === 0 ? 'none' : modes.size > 1 ? 'mixed' : [...modes][0]!, promptVersion: PROMPT_VERSION, steps,
        totalCostMicroUsd: steps.reduce((n, s) => n + (s.costMicroUsd ?? 0), 0), costIsSimulated: modes.has('mock'), tokensAreEstimated: modes.has('mock'),
      };
    };
    const day = new Date(clock()).toISOString().slice(0, 10);

    add('input', 'received', 'ok', { characters: input.message.length, photos: input.photos.length });
    const flagged = [input.message, ...input.photos.map((p) => p.text ?? '')].flatMap(scanForInstructions);
    add('injection', flagged.length > 0 ? 'instructions_flagged' : 'no_instructions', flagged.length > 0 ? 'warn' : 'ok', { count: flagged.length });

    const finish = (raw: Extraction, provider: Extract<Actor, { kind: 'model' }>): ExtractResult => {
      const { extraction, unsupported } = dropUnsupported(raw, input);
      extraction.suspectedInstructions = [...new Set([...flagged, ...extraction.suspectedInstructions])];
      add('evidence', unsupported.length > 0 ? 'unsupported_removed' : 'evidence_matches', unsupported.length > 0 ? 'warn' : 'ok', { count: unsupported.length, fields: unsupported.map((u) => u.field).join(', ') });
      add('result', 'handed_to_person', 'ok', { lines: extraction.lines.length });
      return { ok: true, extraction, unsupported, provider, trace: trace() };
    };

    const key = cache ? await cacheKey(scope, input, PROMPT_VERSION) : '';
    const hit = cache?.get(key);
    if (hit) { add('cache', 'cache_hit', 'ok', {}, hit.by); return finish(hit.extraction, { kind: 'model', provider: hit.by.provider, model: hit.by.model }); }

    const prompt = buildPrompt(input);
    for (const [i, p] of providers.entries()) {
      const breaker = this.#breakers.get(p.id)!;
      const who = { provider: p.id, model: p.model, mode: p.mode };
      if (!breaker.canTry(clock())) { add('provider', 'breaker_open', 'warn', {}, { provider: p.id, model: p.model }); continue; }

      let repair: ProviderRequest['repair'] = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        // Four characters is a low count for a token in Arabic, so two are used for the worst case.
        const worstCase = costMicroUsd({ inputTokens: Math.ceil((prompt.system.length + prompt.user.length) / 2), outputTokens: this.#o.maxOutputTokens }, p.price);
        const booked = await quota.book(scope.tenantId, day, worstCase);
        if (!booked.ok) {
          add('quota', 'quota_exceeded', 'fail', { calls: booked.used.calls, microUsd: booked.used.microUsd });
          return { ok: false, reason: 'quota_exceeded', trace: trace() };
        }
        if (i === 0 && attempt === 0) add('quota', 'within_quota', 'ok', { callsLeft: booked.limits.maxCallsPerDay - booked.used.calls });

        const started = clock();
        let reply: ProviderReply;
        try {
          reply = await this.#call(p, { ...prompt, schema: EXTRACTION_SCHEMA, maxOutputTokens: this.#o.maxOutputTokens, repair, input });
        } catch (e) {
          const reason = e instanceof ProviderError ? e.reason : 'network';
          if (OUTAGE.includes(reason)) breaker.failed(clock());
          const known = e instanceof ProviderError ? e.usage : null, cost = known ? costMicroUsd(known, p.price) : e instanceof ProviderError && UNBILLED.includes(reason) ? 0 : worstCase;
          await booked.settle(cost);
          add('provider', 'provider_failed', 'fail', { reason }, { ...who, costMicroUsd: cost });
          break;
        }
        const cost = costMicroUsd(reply, p.price);
        await booked.settle(cost);
        add('provider', repair ? 'repair_answered' : 'provider_answered', 'ok', {}, { ...who, inputTokens: reply.inputTokens, outputTokens: reply.outputTokens, costMicroUsd: cost, ms: clock() - started });

        const { value, problems } = parse(reply.text);
        if (value) {
          breaker.succeeded();
          add('schema', 'schema_valid');
          cache?.set(key, { extraction: value, by: who });
          return finish(value, { kind: 'model', provider: p.id, model: p.model });
        }
        add('schema', 'schema_invalid', 'warn', { count: problems.length, first: problems[0]! });
        if (attempt === 0) { repair = { previous: reply.text.slice(0, 20_000), problems }; add('schema', 'repair_requested', 'warn'); }
      }
      if (i < providers.length - 1) add('provider', 'failover', 'warn', { to: providers[i + 1]!.id });
    }
    add('result', 'no_answer', 'fail');
    return { ok: false, reason: 'all_providers_failed', trace: trace() };
  }

  async #call(p: Provider, req: Omit<ProviderRequest, 'signal'>): Promise<ProviderReply> {
    const ctl = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, reject) => { timer = setTimeout(() => { reject(new ProviderError('timeout', 'The provider took too long')); ctl.abort(); }, this.#o.timeoutMs); });
    try { return await Promise.race([p.complete({ ...req, signal: ctl.signal }), late]); } finally { clearTimeout(timer); }
  }
}

function parse(text: string): { value: Extraction | null; problems: string[] } {
  let json: unknown;
  try { json = JSON.parse(text); } catch { return { value: null, problems: ['$: not valid JSON'] }; }
  const problems = validate(json, EXTRACTION_SCHEMA);
  return { value: problems.length === 0 ? (json as Extraction) : null, problems };
}
