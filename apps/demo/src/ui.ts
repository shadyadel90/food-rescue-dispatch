import type { Lang } from '@frd/domain';
import type { ViewId } from '@frd/ui';
import type { DemoRun } from './engine.ts';

export interface Ui { view: ViewId; lang: Lang; run: DemoRun; sample: string; busy: boolean; error: string | null; tried: string[]; bread: Bread }
export interface Bread { date: 'none' | 'use_by' | 'best_before' | 'unspecified'; hours: number; filling: string; nonprofit: 'yes' | 'unknown' }
