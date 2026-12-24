import { packForCountry, type ExtractedLine, type Field } from '@frd/domain';
import { Fmt, esc, icon, verdict } from '@frd/ui';
import type { Ui } from './ui.ts';

/** Raw message, reader output, checks, cost, then the rules. Drawn from the gateway's own trace, not from a script. */
export function trace(ui: Ui): string {
  const f = new Fmt(ui), t = f.s.trace, { run } = ui, tr = run.trace;
  const head = `<header><h2 id="trace-h">${t.title}</h2><p>${t.hint}</p></header>`;
  if (!tr) return `<section class="trace" aria-labelledby="trace-h">${head}<p class="none">${t.empty}</p></section>`;
  const orders = run.extraction?.suspectedInstructions ?? [];
  const mark = (text: string) => orders.reduce((h, x) => h.replaceAll(esc(x), `<mark>${esc(x)}</mark>`), esc(text));
  const provider = tr.steps.find((x) => x.provider);
  const tokens = tr.steps.reduce(([a, b], x) => [a + (x.inputTokens ?? 0), b + (x.outputTokens ?? 0)] as [number, number], [0, 0] as [number, number]);
  const calls = tr.steps.filter((x) => x.costMicroUsd !== undefined).length;
  const report = run.offer?.ruleReport, pack = packForCountry(run.place.key);
  const row = (n: string, title: string, body: string) => `<li><h3>${title}</h3><div class="${n}">${body}</div></li>`;
  return `<section class="trace" aria-labelledby="trace-h">${head}<ol>
    ${row('raw', t.raw, `<blockquote dir="auto">${mark(run.message)}</blockquote>${run.photos.filter((p) => p.text).map((p) => `<p>${f.s.photo[p.kind]}: <q dir="auto">${mark(p.text!)}</q></p>`).join('')}`)}
    ${row('wrote', t.reader, `<p class="mode"><strong>${t.offline}</strong> <bdi>${esc(provider?.provider)}/${esc(provider?.model)}</bdi></p>
      ${run.extraction ? run.extraction.lines.map((l) => fields(l, f)).join('') : `<p>${f.s.failed}</p>`}<p class="note">${t.proposed} ${t.notReal}</p>
      ${run.extraction ? `<details><summary>${t.json}${icon('chevron')}</summary><pre dir="ltr" tabindex="0">${esc(JSON.stringify(run.extraction, null, 1))}</pre></details>` : ''}`)}
    ${row('checks', t.checks, `<ul>${tr.steps.map((x) => `<li class="${esc(x.status)}">${icon(x.status === 'ok' ? 'check' : x.status === 'warn' ? 'warn' : 'circleX')}<span>${esc((f.s.traceStep[x.code] ?? (() => x.code))(x.params, f.n))}</span></li>`).join('')}</ul>`)}
    ${row('cost', t.cost, `<p><strong>${f.n(tr.totalCostMicroUsd)}</strong> ${t.micro}</p><p class="note">${t.simulated}. ${t.calls}: ${f.n(calls)}. ${t.tokens(f.n(tokens[0]), f.n(tokens[1]))}.</p>`)}
    ${row('engine', t.rules, report ? `<p>${verdict(report.decision, f)} <span class="note">${esc(f.s.pack(pack.id, pack.version)).replace(esc(pack.id), `<bdi dir="ltr" class="rule-id">${esc(pack.id)}</bdi>`).replace(esc(pack.version), `<bdi dir="ltr" class="metric">${esc(pack.version)}</bdi>`)}</span></p><p class="note">${t.noModel}</p>` : `<p>${run.notAnOffer ? f.s.notOffer : t.waiting}</p><p class="note">${t.noModel}</p>`)}
  </ol></section>${history(ui, f)}`;
}
function fields(l: ExtractedLine, f: Fmt): string {
  const c = f.c, F = c.field, rows: [string, string | null, Field<unknown>][] = [
    [F['itemCode']!, l.itemCode.value && c.item[l.itemCode.value], l.itemCode],
    [F['quantity']!, l.quantity.value === null ? null : f.n(l.quantity.value), l.quantity],
    [F['bakedAt']!, l.bakeHour.value === null ? null : f.digits(`${String(l.bakeHour.value).padStart(2, '0')}:${String(l.bakeMinute.value ?? 0).padStart(2, '0')}`), l.bakeHour],
    [F['fillings']!, l.fillings.value && (l.fillings.value.length === 0 ? f.s.plain : f.list(l.fillings.value.map((x) => c.filling[x]))), l.fillings],
    [F['packaged']!, l.packaged.value === null ? null : l.packaged.value ? f.s.yes : f.s.no, l.packaged],
    [F['allergens']!, l.allergens.value && f.list(l.allergens.value.map((x) => c.allergen[x])), l.allergens],
  ];
  return `<dl>${rows.map(([k, v, x]) => `<div><dt>${esc(k)}</dt><dd class="${v ? 'pencil' : 'blank'}">${k === f.c.field['bakedAt'] && v ? `<bdi dir="ltr" class="metric">${esc(v)}</bdi>` : esc(v ?? f.s.notKnown)}</dd><dd class="heard" dir="auto">${x.evidence ? `<q>${esc(x.evidence)}</q>` : ''}</dd></div>`).join('')}</dl>`;
}
function history(ui: Ui, f: Fmt): string {
  const ev = ui.run.offer?.events ?? [];
  if (ev.length === 0) return '';
  return `<section class="history" aria-labelledby="hist-h"><h2 id="hist-h">${f.s.history}</h2><ol>${ev.map((e) => `<li><time datetime="${esc(e.at)}"><bdi dir="ltr">${esc(f.time(e.at))}</bdi></time><strong>${esc(f.s.events[e.type] ?? e.type)}</strong><span>${e.actor.kind === 'human' ? f.s.who[e.actor.role] : f.s.who[e.actor.kind]}</span><span class="note">${f.s.attribution[e.attribution]}</span></li>`).join('')}</ol></section>`;
}
