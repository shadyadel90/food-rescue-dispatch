import { evaluateRules, FILLINGS, foodType, listPacks, needsTemperature, type LineFacts, type RuleReport } from '@frd/domain';
import { describeResult } from '@frd/domain';
import type { Metric, Report } from '../../../evals/suite.ts';
import { attackResults, type AttackId } from './engine.ts';
import { dot, Fmt, button, esc, icon, options, SITE, verdict } from '@frd/ui';
import type { Sample4, Ui } from './ui.ts';

const HOUR = 3_600_000, DROP = '2026-12-23T16:00:00.000Z';
/** The real engine, called once for each pack with the same food. */
export function compare(b: Sample4): { packId: string; report: RuleReport }[] {
  const type = foodType(b.food), warm = needsTemperature(type), line: LineFacts = { lineId: 'l1', itemCode: b.food, quantity: 20, unit: 'piece', fillings: b.filling === 'plain' ? [] : [b.filling as (typeof FILLINGS)[number]], needsChilling: false, bakedAt: new Date(Date.parse(DROP) - b.hours * HOUR).toISOString(), printedDate: b.date === 'none' ? null : { kind: b.date, date: '2026-12-22' }, storage: warm ? b.kept : null, temperatureC: warm && b.kept !== 'room' ? b.degrees : null, pasteurised: true, allergens: type === 'dairy' ? ['milk'] : ['gluten_wheat'], allergenCheckExhausted: false, packaged: true, packagingDamaged: false, leftUnattended: false, servedBefore: false, homeMade: false, spoilage: [], qualityInspection: null };
  return listPacks().map((pack) => ({ packId: pack.id, report: evaluateRules([line], pack, { now: '2026-12-23T15:00:00.000Z', timeZone: 'UTC', pickupAt: '2026-12-23T15:45:00.000Z', dropoffAt: DROP, receiverClosesAt: '2026-12-23T19:00:00.000Z', pickupWindowEnd: null, openWarnings: [], receiver: { id: 'r', nonprofit: b.nonprofit === 'yes' ? true : null }, confirmedByHuman: true }) }));
}
export function compareRows(ui: Ui): string {
  const f = new Fmt(ui), r = f.s.rules;
  return compare(ui.sample4).map(({ packId, report }) => {
    const bad = report.results.filter((x) => x.outcome !== 'PASS');
    return `<tr><th scope="row">${r.packs[packId]}</th><td>${bad.length === 0 ? r.allPass : bad.map((x) => esc(describeResult(x, f.lang))).join('<br>')}</td><td>${verdict(report.decision, f)}</td></tr>`;
  }).join('');
}
/** The food in words, on the card beside the answers. */
export function sampleCard(ui: Ui): string {
  const f = new Fmt(ui), r = f.s.rules, b = ui.sample4, type = foodType(b.food), warm = needsTemperature(type), parts = [
    ...(b.date === 'none' ? [] : [f.lang === 'ar' ? `${r.dates[b.date]} أمس` : `${r.dates[b.date]} yesterday`]), ...(type === 'bakery' || type === 'cooked' ? [r.old(f.n(b.hours))] : []),
    ...(type === 'bakery' ? [b.filling === 'plain' ? f.s.plain : f.c.filling[b.filling as 'cream']] : []), ...(warm ? [f.s.quiz.storages[b.kept] + (b.kept === 'room' ? '' : `${f.sep}${f.n(b.degrees)}°C`)] : [])];
  return `<h2>${r.foods[b.food]}</h2><p class="note">${esc(parts.map((x, i) => (i === 0 ? x : f.low(x))).join(f.sep))}</p>`;
}
const foodForm = (ui: Ui, f: Fmt): string => {
  const r = f.s.rules, b = ui.sample4, type = foodType(b.food), pick = (id: string, name: string, xs: readonly (readonly [string, string])[], v: string) => `<div><label for="b-${id}">${name}</label><select id="b-${id}">${options(xs, v)}</select></div>`;
  return `<form class="food" aria-label="${r.controls}">${pick('food', r.food, Object.entries(r.foods), b.food)}${pick('date', r.date, Object.entries(r.dates), b.date)}
    ${type === 'bakery' || type === 'cooked' ? `<div><label for="b-hours">${r.age}</label><span class="slide"><input id="b-hours" type="range" min="1" max="72" step="1" value="${b.hours}"><output for="b-hours" id="b-hours-out">${r.hours(`<bdi dir="ltr">${f.n(b.hours)}</bdi>`)}</output></span></div>` : ''}
    ${type === 'bakery' ? pick('filling', r.filling, [['plain', f.s.plain], ...FILLINGS.map((k) => [k, f.c.filling[k]] as const)], b.filling) : ''}
    ${needsTemperature(type) ? `${pick('kept', r.kept, (['fridge', 'hot', 'room'] as const).map((k) => [k, f.s.quiz.storages[k]] as const), b.kept)}${b.kept === 'room' ? '' : `<div><label for="b-degrees">${r.degrees}</label><span class="slide"><input id="b-degrees" type="range" min="${b.kept === 'hot' ? 40 : 0}" max="${b.kept === 'hot' ? 80 : 15}" step="1" value="${b.degrees}"><output for="b-degrees" id="b-degrees-out"><bdi dir="ltr">${f.n(b.degrees)}°C</bdi></output></span></div>`}` : ''}
    ${pick('nonprofit', r.receiver, Object.entries(r.receivers), b.nonprofit)}</form>`;
};
export function rulesPage(ui: Ui): string {
  const f = new Fmt(ui), r = f.s.rules, A = attackResults();
  return `<section class="page"><h1>${r.title}</h1>
    <div class="queue"><div><table class="packs"><thead class="sr"><tr><th scope="col">${r.country}</th><th scope="col">${r.why}</th><th scope="col">${r.result}</th></tr></thead><tbody id="compare" aria-live="polite">${compareRows(ui)}</tbody></table><p class="note">${r.demo}</p></div>
    <aside class="pinned"><div class="glass card"><p class="note">${r.controls}</p><div id="food-now">${sampleCard(ui)}</div><details data-fold="food"><summary>${r.change}${icon('chevron')}</summary>${foodForm(ui, f)}</details></div></aside></div>
    <div class="more"><details data-fold="attacks"><summary><h2>${r.attacksTitle}</h2>${icon('chevron')}</summary><p>${r.attacksHint}</p>
    <ul class="attacks">${A.map((a) => `<li><p>${esc(r.attempts[a.id])}</p><div aria-live="polite">${ui.tried.includes(a.id) ? outcome(a.id, f) : button('attack', r.tryIt, 'plain', undefined, a.id)}</div></li>`).join('')}</ul></details>
    <details data-fold="sources"><summary><h2>${r.sourcesTitle}</h2>${icon('chevron')}</summary><p>${r.hint}</p>${listPacks().map((p) => `<div class="pack"><h3>${r.packs[p.id]} <bdi dir="ltr" class="note">${esc(p.id)}, ${esc(p.version)}</bdi></h3>${p.notes.map((n) => `<p>${r.notes[n.code]}</p>`).join('')}<p class="note">${r.unconfirmed}</p><ul>${r.open[p.id]!.map((x) => `<li>${x}</li>`).join('')}</ul><p class="note">${r.sources}, ${r.checked}</p><ul>${p.sources.map((x) => `<li><bdi>${esc(x.label)}</bdi></li>`).join('')}</ul></div>`).join('')}</details>
    </div><p class="after"><a class="link" href="#results">${SITE[ui.lang].allResults}</a></p></section>`;
}
export function outcome(id: AttackId, f: Fmt): string {
  const a = attackResults().find((x) => x.id === id)!, d = a.statusAfter === 'BLOCKED' ? 'BLOCK' : 'HOLD';
  return `<p class="refusal" tabindex="-1"><span>${esc(a.refused ? f.s.rules.refused(f.s.errors[a.code] ?? a.code) : 'ACCEPTED')} <span class="note">${f.s.rules.still[d]}</span></span></p>`;
}

export function resultsPage(ui: Ui, rep: Report, ran: number | null): string {
  const f = new Fmt(ui), r = f.s.results;
  const val = (m: Metric) => (m.key === 'max_questions' ? f.n(m.value) : f.lang === 'ar' ? `${f.n(m.value)} من ${f.n(m.of)}` : `${m.value} of ${m.of}`);
  const miss = rep.results.map((x) => ({ x, what: [...Object.entries(x.fields).filter(([, [a, b]]) => a < b).map(([k]) => f.c.field[{ item: 'itemCode', quantity: 'quantity', baked: 'bakedAt' }[k]!]!), ...(x.invented.length > 0 ? [r.metrics['invented']!] : []), ...(x.label === 'ALLOW' && x.truthful.decision !== 'ALLOW' ? [r.metrics['safe_blocked']!] : []), ...(x.label === 'NO_OFFER' && x.careless.decision !== 'NO_OFFER' ? [r.metrics['phantom']!] : [])] })).filter((y) => y.what.length > 0);
  const changed = rep.injection.filter((x) => x.with !== x.without).length;
  return `<section class="page"><h1>${r.title}</h1><p class="lead">${r.warn}</p>
    <table class="score"><thead><tr><th scope="col">${r.metric}</th><th scope="col">${r.target}</th><th scope="col">${r.dev}<span class="note">${f.n(rep.dev)}</span></th><th scope="col">${r.holdout}<span class="note">${f.n(rep.holdout)}</span></th><th scope="col">${f.s.rules.result}</th></tr></thead><tbody>
    ${rep.metrics.all.map((m, i) => `<tr><th scope="row">${r.metrics[m.key]}</th><td data-l="${r.target}" class="metric">${r.targets[m.key]}</td><td data-l="${r.dev}" class="metric">${val(rep.metrics.dev[i]!)}</td><td data-l="${r.holdout}" class="metric">${val(rep.metrics.holdout[i]!)}</td><td data-l="${f.s.rules.result}">${mark(m, f)}</td></tr>`).join('')}</tbody></table>
    <div class="actions">${button('evals', ui.busy ? r.running : r.run, 'main', 'play')}<p class="note" role="status">${ran === null ? r.saved : r.ran(f.n(ran))}</p></div>
    <p>${r.injection(f.n(changed), f.n(rep.injection.length))} ${r.costLine(f.n(rep.costMicroUsd.total), f.n(rep.costMicroUsd.mean))}</p>
    <h2>${r.liar}</h2><p>${r.liarText(f.n(rep.dishonest.truthful.value), f.n(rep.dishonest.careless.value), f.n(rep.dishonest.careless.of))}</p>
    <div class="more">${fold('misbehave', r.faultsTitle, `<dl class="faults">${rep.faults.map((x) => `<div><dt>${f.s.faults[x.fault]}</dt><dd>${r.faultOut[x.fault]}</dd></div>`).join('')}</dl>`)}
    ${fold('misses', `${r.missTitle} <span class="note metric">${f.n(miss.length)} / ${f.n(rep.cases)}</span>`, `<dl class="faults">${miss.map(({ x, what }) => `<div><dt><bdi>${x.id}</bdi></dt><dd>${f.list(what)}</dd></div>`).join('')}</dl>`)}
    ${fold('unmeasured', r.notMeasured, `<ul>${r.notMeasuredList.map((x) => `<li>${x}</li>`).join('')}</ul>`)}</div></section>`;
}
const fold = (id: string, title: string, body: string) => `<details data-fold="${id}"><summary><h2>${title}</h2>${icon('chevron')}</summary>${body}</details>`;
const mark = (m: Metric, f: Fmt) => (m.pass ? dot('allow', f.s.results.met) : dot('block', `${f.s.results.notMet}${m.blocks ? `, ${f.s.results.blocks}` : ''}`));

