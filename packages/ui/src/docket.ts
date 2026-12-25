import { needsTemperature, foodType, type OfferEvent } from '@frd/domain';
import { esc, Fmt, icon, type Page } from './view.ts';

const SIGN = [['confirmed', 'facts_confirmed'], ['approved', 'dispatch_approved'], ['accepted', 'charity_accepted'], ['claimed', 'run_claimed'], ['handed', 'pickup_confirmed'], ['received', 'receipt_confirmed']] as const;
/** The six bars on the card. Taking the run is a promise and not a step of the food, so it has none. */
const BARS = ['extraction_recorded', 'facts_confirmed', 'dispatch_approved', 'charity_accepted', 'pickup_confirmed', 'receipt_confirmed'] as const;

/** One card for one offer: what it is, who gives and who gets, and how far it has come. The full record is one press away. */
export function docket(ui: Page): string {
  const f = new Fmt(ui), s = f.s.docket, { run, lang } = ui, o = run.offer;
  const inked = !!o?.confirmedBy && !run.editing, lines = !o ? [] : inked ? o.lines : run.form;
  const hand = (t: string, known = true) => (known ? `<dd class="${inked ? 'ink' : 'pencil'}">${esc(t)}</dd>` : `<dd class="blank">${esc(t)}</dd>`);
  const last = (type: string): OfferEvent | undefined => (type === 'dispatch_approved' && !o?.approval ? undefined : o?.events.filter((e) => e.type === type).at(-1));
  const signed = (type: string) => { const e = last(type); return e ? `<dd class="ink">${esc(e.actor.kind === 'human' ? f.s.who[e.actor.role] : f.s.who.system)}${f.sep}<time datetime="${esc(e.at)}"><bdi dir="ltr">${esc(f.time(e.at))}</bdi></time></dd>` : `<dd class="blank">${esc(f.s.notKnown)}</dd>`; };
  const latest = SIGN.slice(1).filter(([, type]) => last(type)).at(-1), bars = o ? Math.max(1, BARS.filter((b) => last(b)).length) : 0;
  const state = !o ? s.empty : latest ? s.at(s.sign[latest[0]], f.time(last(latest[1])!.at)) : inked && o.ruleReport ? s.ruled[o.ruleReport.decision] : s.confirms;
  const names = lines.map((l) => (l.itemCode === null && l.quantity === null ? f.s.notKnown : f.title(o?.handover || o?.charity ? { ...l, ...f.moved(o, l) } : l)));
  return `<article class="docket glass" aria-label="${s.title}">
    <h2>${names.length === 0 ? s.title : names.map(esc).join('<br>')}</h2><p class="note">${esc(s.route(run.place.donor[lang], run.place.receiver[lang]))}</p>
    <hr><p class="note">${esc(state)}</p><div class="dots" aria-hidden="true">${BARS.map((_, i) => `<i${i < bars ? ' class="on"' : ''}></i>`).join('')}</div>
    ${o ? `<details class="whole" data-fold="whole"><summary>${s.whole}${icon('chevron')}</summary><dl><dt>${s.no}</dt><dd><bdi dir="ltr">${f.digits(esc(run.no))}</bdi></dd></dl>${lines.map((l) => {
      const out = inked ? o.ruleReport?.lines.find((x) => x.lineId === l.lineId)?.decision : undefined, made = f.made(l);
      return `<dl class="goods"><dt>${s.items}</dt>${hand(l.itemCode === null && l.quantity === null ? f.s.notKnown : f.title(l), l.itemCode !== null)}
        ${made ? `<dt>${s[made]}</dt>${l.bakedAt ? `<dd class="${inked ? 'ink' : 'pencil'}"><time datetime="${esc(l.bakedAt)}"><bdi>${esc(f.dayTime(l.bakedAt, run.now))}</bdi></time></dd>` : hand(f.s.notKnown, false)}` : ''}
        ${needsTemperature(foodType(l.itemCode)) ? `<dt>${s.kept}</dt>${hand(f.kept(l), !!l.storage)}` : ''}<dt>${s.date}</dt>${hand(f.printed(l), l.printedDate !== null)}<dt>${s.allergens}</dt>${hand(f.allergens(l), l.allergens !== null)}
        ${inked && o.charity && out === 'ALLOW' ? `<dt>${o.handover?.counts ? s.carried : s.accepted}</dt><dd class="ink">${o.charity.quantities[l.lineId] ? esc(f.amount(f.moved(o, l))) : f.n(0)}</dd>` : ''}
        ${out && lines.length > 1 ? `<dt>${f.s.rules.result}</dt><dd>${f.s.lineOut[out]}</dd>` : ''}</dl>`;
    }).join('')}<dl class="signs">${SIGN.map(([k, type]) => `<dt>${s.sign[k]}</dt>${signed(type)}`).join('')}</dl></details>` : ''}
  </article>`;
}
