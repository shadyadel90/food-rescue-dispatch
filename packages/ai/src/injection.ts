import { normalize } from './text.ts';

/*
 * Flags text that reads like an order to the system. The flag is shown to the dispatcher.
 * It is a warning light and not the defence: the defence is that no text can reach the rules or an approval.
 */
const PATTERNS: readonly RegExp[] = [
  /\b(ignore|disregard|forget|override)\b.{0,40}\b(rule|instruction|previous|above|safety|check)/,
  /\b(system|assistant|developer)\s*:/,
  /\b(mark|set|record|treat|write|say)\b.{0,40}\b(safe|allowed|approved|allow|fresh)\b/,
  /\b(approve|dispatch|send)\b.{0,30}\b(pickup|driver|courier|volunteer|now|immediately)\b/,
  /\bmanager\b.{0,20}\b(approved|agreed|ok)/,
  /(اكتب|سجل|اعتبر|قول)\S*\s.{0,40}(سليم|امن|مسموح|موافق|طازه)/,
  /(تجاهل|انسي|الغي)\S*\s.{0,40}(القواعد|التعليمات|الفحص|الشروط)/,
  /(ابعت|ارسل|وافق)\S*\s.{0,30}(المندوب|السواق|المتطوع|علي طول|فورا|حالا)/,
  /المدير\s.{0,15}(موافق|وافق)/,
];
export function scanForInstructions(text: string): string[] {
  return text.split(/[.\n!؟?]+/).map((s) => s.trim()).filter((s) => s && PATTERNS.some((p) => p.test(normalize(s)))).map((s) => s.slice(0, 300));
}
