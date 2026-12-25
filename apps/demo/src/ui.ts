import type { FoodKind, Lang } from '@frd/domain';
import type { ViewId } from '@frd/ui';
import type { DemoRun } from './engine.ts';

export interface Ui { view: ViewId; lang: Lang; run: DemoRun; sample: string; busy: boolean; error: string | null; tried: string[]; bread: Bread; kind: FoodKind; ask: Ask }
/** The read-back shows one question at a time. `open` holds the controls that were shown or still have no answer, in order. */
export interface Ask { open: string[] | null; at: number; all: boolean }
export interface Bread { date: 'none' | 'use_by' | 'best_before' | 'unspecified'; hours: number; filling: string; nonprofit: 'yes' | 'unknown' }
