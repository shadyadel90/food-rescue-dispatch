import type { PhotoObservation } from '@frd/domain';
import type { Price } from './meter.ts';
import type { JsonSchema } from './schema.ts';

export interface Scope { tenantId: string; regionId: string; countryCode: string }
export interface ExtractionInput {
  /** Typed text, or the transcript of a voice note. No speech model is wired in this build. */
  message: string;
  photos: readonly PhotoObservation[];
  locale: string;
}
export interface Prompt { system: string; user: string }
export interface ProviderRequest extends Prompt {
  schema: JsonSchema;
  maxOutputTokens: number;
  signal: AbortSignal;
  repair: { previous: string; problems: readonly string[] } | null;
  /** For the offline mock only. Real adapters send `system` and `user`. */
  input: ExtractionInput;
}
export interface Usage { inputTokens: number; outputTokens: number }
export interface ProviderReply extends Usage { text: string; estimated: boolean }
export interface Provider {
  readonly id: string;
  readonly model: string;
  readonly mode: 'mock' | 'live';
  readonly price: Price;
  complete(req: ProviderRequest): Promise<ProviderReply>;
}
/** `rejected`: this request was not accepted, for example because it is too long. `http`: any other error answer. */
export type ProviderFailure = 'timeout' | 'http' | 'rejected' | 'refusal' | 'incomplete' | 'network';
export const httpFailure = (status: number | undefined): ProviderFailure => (status === 400 || status === 413 || status === 422 ? 'rejected' : 'http');
export class ProviderError extends Error {
  readonly reason: ProviderFailure;
  /** What the provider bills for the failed call, when it said so. */
  readonly usage: Usage | null;
  constructor(reason: ProviderFailure, message: string, usage: Usage | null = null) { super(message); this.name = 'ProviderError'; this.reason = reason; this.usage = usage; }
}

export type TraceStage = 'input' | 'injection' | 'quota' | 'cache' | 'provider' | 'schema' | 'evidence' | 'result';
export interface TraceStep {
  stage: TraceStage; code: string; status: 'ok' | 'warn' | 'fail';
  params: Record<string, string | number>;
  provider?: string; model?: string; mode?: 'mock' | 'live';
  inputTokens?: number; outputTokens?: number; costMicroUsd?: number; ms?: number;
}
export interface Trace {
  mode: 'mock' | 'live' | 'mixed' | 'none';
  promptVersion: string;
  steps: TraceStep[];
  totalCostMicroUsd: number;
  /** True when any part of the cost came from the mock's made-up price. */
  costIsSimulated: boolean;
  tokensAreEstimated: boolean;
}
