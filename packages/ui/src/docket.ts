import type { OfferEvent } from '@frd/domain';
import { ARRIVAL } from './arrival.ts';
import { esc, Fmt, stamp, type Page } from './view.ts';

const SIGN = [['confirmed', 'facts_confirmed'], ['approved', 'dispatch_approved'], ['accepted', 'charity_accepted'], ['claimed', 'run_claimed'], ['handed', 'pickup_confirmed'], ['received', 'receipt_confirmed']] as const;

/** The one paper record of the run. Pencil is a proposal, ink is a person's word, the stamp is the rules. */
export function docket(ui: Page): string {
  const f = new Fmt(ui), s = f.s.docket, { run, lang } = ui, o = run.offer;
  const inked = !!o?.confirmedBy && !run.editing;
  const lines = !o ? [] : inked ? o.lines : run.form;
  const hand = (t: string, known = true) => (known ? `<dd class="${inked ? 'ink' : 'pencil'}">${esc(t)}</dd>` : `<dd class="blank">${esc(t)}</dd>`);
  const last = (type: string): OfferEvent | undefined => o?.events.filter((e) => e.type === type).at(-1);
  const signed = (type: string) => { const e = last(type); return e && !(type === 'dispatch_approved' && !o!.approval) ? `<dd class="ink">${esc(e.actor.kind === 'human' ? f.s.who[e.actor.role] : f.s.who.system)}${f.sep}<time datetime="${esc(e.at)}"><bdi dir="ltr">${esc(f.time(e.at))}</bdi></time></dd>` : '<dd class="blank"></dd>'; };
  const w = ARRIVAL[lang], took = (id: string) => o?.receipt?.lines?.[id], a = o?.arrival;
  // An app from before names no arrival, and then the paper does not make one up.
  const arrived = a && a.how !== 'signed' ? `<dt>${w.arrived}</dt><dd class="ink">${esc(f.s.who[a.how === 'code' ? 'volunteer' : 'charity'])}${f.sep}<time datetime="${esc(a.at)}"><bdi dir="ltr">${esc(f.time(a.at))}</bdi></time></dd>` : '';
  return `<article class="docket" aria-label="${s.title}">
    <header><h2>${s.title}</h2>${o ? `<p>${s.no} <bdi dir="ltr">${f.digits(esc(run.no))}</bdi></p>` : ''}</header>
    <dl class="parties"><dt>${s.from}</dt><dd>${esc(run.place.donor[lang])}</dd><dt>${s.to}</dt><dd>${esc(run.place.receiver[lang])}</dd></dl>
    ${lines.length === 0 ? `<p class="none">${s.empty}</p>` : lines.map((l) => {
      const out = inked ? o!.ruleReport?.lines.find((x) => x.lineId === l.lineId)?.decision : undefined;
      return `<dl class="goods">
        <dt>${s.items}</dt>${hand(l.itemCode === null && l.quantity === null ? f.s.notKnown : `${f.item(l)}${f.sep}${f.amount(l)}`, l.itemCode !== null)}
        <dt>${s.baked}</dt>${l.bakedAt ? `<dd class="${inked ? 'ink' : 'pencil'}"><time datetime="${esc(l.bakedAt)}"><bdi>${esc(f.dayTime(l.bakedAt, run.now))}</bdi></time></dd>` : `<dd class="blank">${esc(f.s.notKnown)}</dd>`}
        ${l.keptAs ? `<dt>${s.kept}</dt>${hand(f.kept(l))}` : ''}
        <dt>${s.date}</dt>${hand(f.printed(l), l.printedDate !== null)}
        <dt>${s.allergens}</dt>${hand(f.allergens(l), l.allergens !== null)}
        ${inked && o!.charity && out === 'ALLOW' ? `<dt>${o!.handover?.counts ? s.carried : s.accepted}</dt><dd class="ink">${o!.charity.quantities[l.lineId] ? esc(f.amount(f.moved(o!, l))) : f.n(0)}</dd>` : ''}
        ${inked && took(l.lineId) ? `<dt>${w.received}</dt><dd class="ink">${esc(f.amount({ unit: l.unit, quantity: took(l.lineId)!.received }))}</dd>${took(l.lineId)!.refused > 0 ? `<dt>${w.refused}</dt><dd class="ink">${esc(f.amount({ unit: l.unit, quantity: took(l.lineId)!.refused }))}</dd>` : ''}` : ''}
        ${out && lines.length > 1 ? `<dt>${f.s.rules.result}</dt><dd class="out ${out.toLowerCase()}">${f.s.lineOut[out]}</dd>` : ''}</dl>`;
    }).join('')}
    <dl class="signs">${SIGN.map(([k, type]) => `${k === 'received' ? arrived : ''}<dt>${s.sign[k]}</dt>${signed(type)}`).join('')}</dl>
    <div class="mark">${inked && o!.ruleReport ? stamp(o!.ruleReport.decision, f) : ''}</div>
  </article>`;
}
