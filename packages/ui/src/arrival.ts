import { describeResult, localParts, MAX_CODE_ATTEMPTS, REFUSE_REASONS, zonedToUtc, type LineFacts, type Offer, type RefuseReason, type RuleResult } from '@frd/domain';
import { ARRIVAL, type ArrivalWords } from './arrival-words.ts';
import { button, esc, icon, numberBox, options, western, type Fmt } from './view.ts';

export { ARRIVAL, type ArrivalWords };
const carried = (o: Offer): { l: LineFacts; n: number }[] => o.lines.map((l) => ({ l, n: o.handover?.counts?.[l.lineId] ?? 0 })).filter((x) => x.n > 0);

/** Where the volunteer types the second code. */
export function arriveForm(o: Offer, f: Fmt, value = ''): string {
  const w = ARRIVAL[f.lang], tries = o.arrivalCode!.attempts;
  return `<div><label class="field" for="arrival-code">${w.code}</label><input id="arrival-code" class="code" inputmode="numeric" autocomplete="off" maxlength="4" dir="ltr" value="${esc(value)}" aria-describedby="arrive-hint${tries > 0 ? ' left' : ''}"${tries > 0 ? ' aria-invalid="true"' : ''}>${tries > 0 ? `<p id="left" class="bad">${f.s.wrong(f.n(MAX_CODE_ATTEMPTS - tries))}</p>` : ''}<p class="note" id="arrive-hint">${w.arriveHint}</p></div>
    <div class="actions">${button('arrive', w.arrive, 'main', 'check')}</div>`;
}
/** What the arrival check stopped, in the words of the rules. */
export function lateList(o: Offer, results: readonly RuleResult[], f: Fmt): string {
  if (results.length === 0) return '';
  const name = (id: string | null) => { const l = o.lines.find((x) => x.lineId === id); return l ? f.item(l) : ''; };
  return `<ul class="warnings">${results.map((r) => `<li>${icon('warn')}<span><strong>${esc(name(r.lineId))}</strong> ${esc(describeResult(r, f.lang))}</span></li>`).join('')}</ul><p class="hold">${ARRIVAL[f.lang].late}</p>`;
}
/** A count for each line, and a reason that shows once a count is smaller. Food that came too late has no box, so there is nothing to press past. */
export function receiptForm(o: Offer, f: Fmt, results: readonly RuleResult[], typed: Record<string, string>, refusing: boolean): string {
  const w = ARRIVAL[f.lang], late = new Set(results.map((r) => r.lineId)), fine = carried(o).filter((x) => !late.has(x.l.lineId));
  const why = Object.entries(w.reasons).filter(([k]) => k !== 'rules') as [RefuseReason, string][];
  if (fine.length === 0) return `${lateList(o, results, f)}<div class="actions">${button('receive', w.lateAll, 'main', undefined, 'rejected')}</div>`;
  if (refusing) return `<div class="sure"><p>${w.refuseAll}</p>${why.map(([k, t]) => button('receive', t, 'quiet', undefined, `rejected:${k}`)).join('')}${button('keep', w.keep)}</div>`;
  return `${lateList(o, results, f)}<div class="counts">${fine.map(({ l, n }) => {
    const id = l.lineId, t = typed[`rec-${id}`], value = t === undefined ? n : /^\d+$/.test(western(t)) ? Number(western(t)) : null;
    return `<div><label for="rec-${id}">${esc(w.take(f.item(l)))}</label>${numberBox(`rec-${id}`, value, f, `data-most="${n}"`)}<div class="why" ${value === n ? 'hidden' : ''}><label for="why-${id}">${w.why}</label><select id="why-${id}">${options([['', f.s.notKnown], ...why], typed[`why-${id}`] ?? '')}</select></div></div>`;
  }).join('')}</div><div class="actions">${button('receive', f.s.received, 'main', 'check', 'received')}${button('refuse', f.s.refused)}</div>`;
}
/** Shows the reason as soon as a count is smaller than what was carried. */
export function listenToReceipt(): void {
  document.addEventListener('input', (e) => { const el = e.target as HTMLInputElement; if (el.id.startsWith('rec-')) el.parentElement!.querySelector<HTMLElement>('.why')!.hidden = western(el.value) === el.dataset['most']; });
}
/** Reads the form. Null means that a reason is missing. A box that holds no number is sent as one that the rules of the count refuse. */
export function readReceipt(o: Offer, results: readonly RuleResult[], arg: string): { result: 'received' | 'rejected'; lines: Record<string, { received: number; reason?: RefuseReason }> } | null {
  const late = new Set(results.map((r) => r.lineId)), [result, all] = arg.split(':') as ['received' | 'rejected', RefuseReason?], lines: Record<string, { received: number; reason?: RefuseReason }> = {};
  for (const { l, n } of carried(o)) {
    const id = l.lineId; if (late.has(id)) { lines[id] = { received: 0 }; continue; }
    if (result === 'rejected') { lines[id] = { received: 0, reason: all ?? 'other' }; continue; }
    const text = western((document.getElementById(`rec-${id}`) as HTMLInputElement).value), received = /^\d+$/.test(text) ? Number(text) : n + 1, reason = (document.getElementById(`why-${id}`) as HTMLSelectElement).value as RefuseReason | '';
    if (received < n && !REFUSE_REASONS.includes(reason as RefuseReason)) return null;
    lines[id] = received < n ? { received, reason: reason as RefuseReason } : { received };
  }
  return { result, lines };
}
/** The time on the clock of the city. A minute has sixty seconds, so the minute of the pickup itself counts as the pickup. */
export function whenBox(o: Offer, f: Fmt, now: string, value = ''): string {
  const w = ARRIVAL[f.lang], local = (iso: string) => { const p = localParts(iso, f.zone); return `${p.date}T${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`; };
  return `<div><label class="field" for="arrived">${w.when}</label><input id="arrived" type="datetime-local" dir="ltr" min="${local(o.handover!.at!)}" max="${local(now)}" value="${esc(value)}" aria-describedby="arrived-hint"><p class="note" id="arrived-hint">${w.whenHint}</p></div>`;
}
export function readWhen(o: Offer, zone: string, value: string): string | null {
  const m = /^(\d{4}-\d\d-\d\d)T(\d\d):(\d\d)/.exec(value); if (!m) return null;
  const at = zonedToUtc(m[1]!, Number(m[2]), Number(m[3]), zone), early = Date.parse(o.handover!.at!) - Date.parse(at);
  return early > 0 && early < 60_000 ? o.handover!.at! : at;
}
/** When the food came and what became of each line. Empty for a run from before the arrival check. */
export function arrivalNote(o: Offer, f: Fmt, now: string): string {
  const w = ARRIVAL[f.lang], a = o.arrival; if (!a) return '';
  const got = o.receipt?.lines, rows = got ? `<dl class="plan">${carried(o).map(({ l }) => { const x = got[l.lineId]!; return `<div><dt>${esc(f.item(l))}</dt><dd>${[...(x.received > 0 ? [`${w.received}: ${f.amount({ unit: l.unit, quantity: x.received })}`] : []), ...(x.refused > 0 ? [`${w.refused}: ${f.amount({ unit: l.unit, quantity: x.refused })}${x.reason ? `${f.sep}${f.low(w.reasons[x.reason])}` : ''}`] : [])].map(esc).join('<br>')}</dd></div>`; }).join('')}</dl>` : '';
  return `<p>${esc(w.at[a.how](f.at(a.at, now)))}${!got && a.report.results.length === 0 ? ` ${w.inTime}` : ''}</p>${got ? rows : lateList(o, a.report.results, f)}`;
}
