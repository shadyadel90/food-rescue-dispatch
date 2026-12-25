import type { DayRef } from './time.ts';
import type { Allergen, Filling, ItemCode, Spoilage, Storage, Unit } from './types.ts';

/** What a reader (a model, the offline stub, or a person typing) may report. It holds observations, never decisions. */
export interface Field<T> { value: T | null; evidence: string | null; confidence: 'high' | 'low' | 'none' }
export interface QuantityField extends Field<number> { min: number | null; max: number | null; approximate: boolean; corrected: boolean }
export interface ExtractedLine {
  itemCode: Field<ItemCode>;
  quantity: QuantityField;
  unit: Field<Unit | 'sack'>;
  fillings: Field<Filling[]>;
  bakeDay: Field<DayRef>;
  bakeHour: Field<number>;
  bakeMinute: Field<number>;
  allergens: Field<Allergen[]>;
  packaged: Field<boolean>;
  keptChilled: Field<boolean>;
  storage: Field<Storage>;
  temperatureC: Field<number>;
  pasteurised: Field<boolean>;
}
export interface Extraction {
  intent: 'offer' | 'not_offer' | 'unclear';
  language: 'ar' | 'en' | 'mixed';
  lines: ExtractedLine[];
  pickupBeforeHour: Field<number>;
  claimedStillInDate: boolean;
  /** Text in the input that reads like an instruction. Quoted for the dispatcher and never followed. */
  suspectedInstructions: string[];
}
/** Output of the photo step. In this build the photos are staged and these observations are typed fixtures. */
export interface PhotoObservation {
  photoId: string;
  kind: 'label' | 'product' | 'note';
  text: string | null;
  readable: boolean;
  count: number | null;
  suspectedSpoilage: Spoilage[];
}
