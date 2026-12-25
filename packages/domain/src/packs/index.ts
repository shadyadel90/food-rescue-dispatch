import { EG_PACK } from './eg.ts';
import { EU_PACK } from './eu.ts';
import { GB_PACK } from './gb.ts';
import { US_PACK } from './us.ts';
import type { PolicyPack } from './types.ts';

const PACKS: readonly PolicyPack[] = [EG_PACK, EU_PACK, GB_PACK, US_PACK];
export const listPacks = (): readonly PolicyPack[] => PACKS;

/** There is no default pack. An unknown country must fail loudly, not borrow another country's rules. */
export function packForCountry(country: string): PolicyPack {
  const pack = PACKS.find((p) => p.countries.includes(country));
  if (!pack) throw new Error(`No policy pack for country "${country}"`);
  return pack;
}
export type { FoodRule, PolicyPack, PackSource, ReviewReason } from './types.ts';
