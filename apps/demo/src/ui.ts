import type { Lang } from '@frd/domain';
import type { ViewId } from '@frd/ui';
import type { DemoRun } from './engine.ts';

export interface Ui { view: ViewId; lang: Lang; run: DemoRun; sample: string; busy: boolean; error: string | null; tried: string[]; sample4: Sample4 }
/** The one food that the rules page puts to all four packs. */
export interface Sample4 { food: 'tinned_food' | 'yogurt' | 'cooked_meal' | 'loaf' | 'fruit'; date: 'none' | 'use_by' | 'best_before' | 'unspecified'; hours: number; filling: string; kept: 'fridge' | 'hot' | 'room'; degrees: number; nonprofit: 'yes' | 'unknown' }
