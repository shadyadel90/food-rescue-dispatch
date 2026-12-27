import type { PolicyPack } from './packs/index.ts';
import { kindOf } from './rules.ts';
import type { FoodKind, LineFacts } from './types.ts';

/** What kind of place gives food, and what kind of place takes it. */
export const SOURCE_TYPES = ['restaurant', 'bakery', 'shop', 'hotel', 'caterer', 'event_kitchen', 'other'] as const;
export const DESTINATION_TYPES = ['charity', 'community_kitchen', 'public_fridge', 'distributor'] as const;
export type PlaceType = (typeof SOURCE_TYPES)[number] | (typeof DESTINATION_TYPES)[number];

/** A place that takes food, with the trip there as it stands now. */
export interface Destination {
  id: string; nonprofit: boolean | null;
  /** The kinds it takes. Empty means every kind. */
  accepts: readonly FoodKind[];
  /** An admin has closed it. It gets no new food. */
  closed: boolean;
  /** Empty means that it is open from the start of the day. */
  opensAt: string | null;
  closesAt: string | null;
  pickupAt: string; dropoffAt: string; meters: number;
}
export interface SaidNo { destinationId: string; reason: 'no' | 'no_answer'; at: string }
/** Why a place is not proposed. A dispatcher may still pick it, and the rules then judge that choice. */
export type Misfit = 'said_no' | 'no_answer' | 'not_open' | 'not_accepted' | 'nonprofit_unknown';

const isOpen = (d: Destination): boolean => d.closesAt !== null && Date.parse(d.dropoffAt) <= Date.parse(d.closesAt) && (d.opensAt === null || Date.parse(d.dropoffAt) >= Date.parse(d.opensAt));
/** Can the food arrive there at all? A closed place and closed doors are the same to whoever carries it. */
export const canArrive = (d: Destination): boolean => !d.closed && isOpen(d);
export const takesFood = (lines: readonly LineFacts[], d: Destination, pack: PolicyPack): boolean =>
  d.accepts.length === 0 || lines.every((l) => { const kind = kindOf(l, pack); return kind === null || d.accepts.includes(kind); });

export function misfits(o: { lines: readonly LineFacts[]; declined?: readonly SaidNo[] }, d: Destination, pack: PolicyPack): Misfit[] {
  const no = o.declined?.findLast((x) => x.destinationId === d.id), out: Misfit[] = [];
  if (no) out.push(no.reason === 'no' ? 'said_no' : 'no_answer');
  if (!isOpen(d)) out.push('not_open');
  if (!takesFood(o.lines, d, pack)) out.push('not_accepted');
  if (pack.requireNonprofitReceiver && d.nonprofit !== true) out.push('nonprofit_unknown');
  return out;
}
/** Every open place of the area. The ones that fit come first, then the nearest. */
export function rankDestinations(o: { lines: readonly LineFacts[]; declined?: readonly SaidNo[] }, all: readonly Destination[], pack: PolicyPack): { to: Destination; misfits: Misfit[] }[] {
  return all.filter((d) => !d.closed).map((to) => ({ to, misfits: misfits(o, to, pack) }))
    .sort((a, b) => Number(a.misfits.length > 0) - Number(b.misfits.length > 0) || a.to.meters - b.to.meters || (a.to.id < b.to.id ? -1 : 1));
}
