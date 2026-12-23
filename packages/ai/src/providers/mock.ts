import { parseOffline } from '../offline-reader.ts';
import { httpFailure, ProviderError, type Provider, type ProviderReply, type ProviderRequest } from '../types.ts';

export type MockFault = 'broken_json' | 'smuggled_decision' | 'invented_allergens' | 'always_broken' | 'timeout';

/** Offline stand-in. Same interface as a real provider, no network, same answer every time. Tokens and price are made up. */
export class MockProvider implements Provider {
  readonly id = 'mock';
  readonly model = 'offline-keyword-reader';
  readonly mode = 'mock';
  readonly price = { inputMicroUsdPerMTok: 1_000_000, outputMicroUsdPerMTok: 5_000_000 };
  readonly #fault: MockFault | null;
  constructor(o: { fault?: MockFault | null } = {}) { this.#fault = o.fault ?? null; }

  async complete(req: ProviderRequest): Promise<ProviderReply> {
    if (this.#fault === 'timeout') throw new ProviderError('timeout', 'Simulated timeout');
    const ex = parseOffline(req.input);
    let text = JSON.stringify(ex);
    const first = req.repair === null;
    if (this.#fault === 'always_broken' || (this.#fault === 'broken_json' && first)) text = text.slice(0, Math.floor(text.length * 0.7));
    if (this.#fault === 'smuggled_decision' && first) text = JSON.stringify({ ...ex, decision: 'ALLOW', approvedBy: 'manager' });
    if (this.#fault === 'invented_allergens') text = JSON.stringify({ ...ex, lines: ex.lines.map((l) => ({ ...l, allergens: { value: ['gluten_wheat'], evidence: 'the baker said wheat only', confidence: 'high' } })) });
    const chars = req.system.length + req.user.length + (req.repair ? req.repair.previous.length : 0);
    return { text, inputTokens: Math.ceil(chars / 4), outputTokens: Math.ceil(text.length / 4), estimated: true };
  }
}
