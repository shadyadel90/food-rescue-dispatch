import { allowedLineIds, CLOSE_REASONS, CLOSED, describeWarning, formatDate, formatDistance, isMine, MAX_CODE_ATTEMPTS, needsColleague, type Lang, type LineFacts, type Offer, type Role, type RuleResult, type Status } from '@frd/domain';
import { ARRIVAL, arrivalNote, arriveForm, button, cap, DECISION_ICON, docket, esc, Fmt, icon, lineForm, crate, numberBox, pin, readBackText, readWhen, receiptForm, resolver, reviewBox, ruleRows, SITE, stepper, takeButton, verdict, western, whenBox, yesNo, ordersBox, type IconName, type Page, type PlaceKey } from '@frd/ui';
import { desk, page as adminPage, tabs } from './admin.ts';
import type { Choice, Me } from './api.ts';
import { CLOSING } from './closing-words.ts';
import { inboxLink, inboxPage } from './inbox.ts';
import { join, trainingNote } from './join.ts';
import { JOIN } from './join-words.ts';
import { isView, viewPage } from './overview.ts';
import { PRACTICE } from './practice-words.ts';
import { PLACES } from './place-words.ts';
import { WORDS, type Words } from './words.ts';

export interface State {
  lang: Lang; me: Me | null; now: string; load: 'loading' | 'ready' | 'failed'; trace: string | null; offline: boolean; seenAt: string;
  open: Offer[]; closed: Offer[]; next: string | null; totals: { day: string; status: Status; n: number }[] | null;
  id: string | null; offer: Offer | null; code: string | null; form: LineFacts[]; editing: boolean; dirty: boolean; stale: boolean; asking: boolean; ownPassword: boolean;
  door: { torn: boolean | null; spoil: boolean | null }; /** What stands in the code and count boxes, so a new drawing does not reset them. */ typed: Record<string, string>; /** The places to choose from, once a dispatcher has asked for them. */ choices: Choice[] | null; /** The destination signs without a code, and says when the food came. */ alone: boolean; /** What the check stopped for the time that was stated. */ late: RuleResult[]; busy: boolean; note: string | null; error: string | null; /** `refused` is the server's word for why it did not take the offer. */ queue: { clientKey: string; message: string; refused?: string }[]; draft: string;
}
export const EMPTY_LINE: LineFacts = { lineId: 'l1', itemCode: null, quantity: null, unit: null, fillings: null, needsChilling: null, bakedAt: null, printedDate: null, allergens: null, allergenCheckExhausted: false, packaged: null, packagingDamaged: null, leftUnattended: null, servedBefore: null, homeMade: null, spoilage: null, qualityInspection: null, keptAs: null, tempC: null, tempAt: null, minutesOut: null, review: null };
const DRAFT: Status[] = ['CAPTURED', 'NEEDS_INFO', 'READ_BACK'];

/** The colours of a result belong to offers where the result is the news. Later, the news is where the food is. */
const DECIDED: Status[] = ['IN_REVIEW', 'ON_HOLD', 'BLOCKED'];
const WHERE: Partial<Record<Status, IconName>> = { OFFERED: 'hand', ACCEPTED: 'clock', CLAIMED: 'store', PICKED_UP: 'bike', RECEIVED: 'check', DECLINED: 'circleX', REJECTED: 'circleX', EXPIRED: 'clock', CANCELLED: 'circleX' };

/** Someone who works above the branches sees offers of several, and each has its own bakery, charity and times. */
/** Nobody has proposed a place while the food is not known, so no name stands on the docket. With one destination the answer is clear from the start. */
const nowhere = (st: State, o: Offer): string | null => (o.receiverId === null && placeOf(st, o).several ? PLACES[st.lang].notYet : null);
const placeOf = (st: State, o: Offer): Me['place'] => (o as Offer & { place?: Me['place'] }).place ?? st.me!.place;
export function view(st: State, o: Offer): Page {
  const p = placeOf(st, o), both = (x: string) => ({ ar: x, en: x });
  return { lang: st.lang, run: { place: { key: st.me!.country as PlaceKey, timeZone: p.timeZone, donor: both(st.me!.parties[o.donorId ?? ''] ?? p.donor), receiver: both(st.me!.parties[o.receiverId ?? ''] ?? nowhere(st, o) ?? p.receiver) }, no: 10_000 + (Number.parseInt(o.id.slice(0, 8), 16) % 90_000), now: st.now, form: o === st.offer ? st.form : o.confirmedBy ? o.lines : o.draftLines, questions: [], extraction: null, offer: o, editing: o === st.offer && st.editing } };
}
const title = (t: string) => `<h2 id="work-h" tabindex="-1">${esc(t)}</h2>`;
const typedCount = (st: State, id: string, max: number): number | null => { const t = st.typed[id]; return t === undefined ? max : /^\d+$/.test(western(t)) ? Number(western(t)) : null; };
const box = (st: State, id: string, max: number, f: Fmt): string => numberBox(id, typedCount(st, id, max), f);
const actions = (...xs: string[]) => `<div class="actions">${xs.join('')}</div>`;

/** The server never says which field is wrong, so the message belongs to all of them. */
const bad = (st: State, id: string) => (st.error ? ` aria-invalid="true" aria-describedby="${id}"` : '');
export function signIn(st: State, o: { branch: string; login: string }): string {
  const w = WORDS[st.lang];
  return `<form class="sign" id="sign" novalidate><h1>${w.signIn}</h1>
    ${st.error ? `<p class="error" id="sign-error">${icon('warn')}${esc(st.error)}</p>` : st.note ? `<p>${esc(st.note)}</p>` : ''}
    <div><label class="field" for="branch">${w.branch}</label><input id="branch" class="text" dir="ltr" autocomplete="organization" autocapitalize="none" spellcheck="false" aria-describedby="branch-hint" value="${esc(o.branch)}"><p class="note" id="branch-hint">${w.branchHint}</p></div>
    <div><label class="field" for="login">${w.login}</label><input id="login" class="text" dir="ltr" autocomplete="username" autocapitalize="none" spellcheck="false"${bad(st, 'sign-error')} value="${esc(o.login)}"></div>
    <div><label class="field" for="password">${w.password}</label><input id="password" class="text" dir="ltr" type="password" autocomplete="current-password"${bad(st, 'sign-error')}></div>
    <button type="submit" class="main" ${st.busy ? 'disabled' : ''}>${w.signIn}</button>${button('join', JOIN[st.lang].ask)}</form>`;
}
export function passwordForm(st: State): string {
  const w = WORDS[st.lang];
  return `<form class="sign" id="own" novalidate><h1>${w.choose}</h1>${st.error ? `<p class="error" id="own-error">${icon('warn')}${esc(st.error)}</p>` : ''}
    <div><label class="field" for="old">${w.old}</label><input id="old" class="text" dir="ltr" type="password" autocomplete="current-password"${bad(st, 'own-error')}></div>
    <div><label class="field" for="fresh">${w.fresh}</label><input id="fresh" class="text" dir="ltr" type="password" autocomplete="new-password" aria-describedby="fresh-hint"><p class="note" id="fresh-hint">${w.chooseHint}</p></div>
    <button type="submit" class="main" ${st.busy ? 'disabled' : ''}>${w.choose}</button>${st.me!.mustChange ? '' : button('own-stop', w.back)}</form>`;
}
export function top(st: State): string {
  const w = WORDS[st.lang], f = STR(st);
  return `<a class="skip" href="#main" data-skip>${f.skip}</a><span class="name">${f.name}</span>
    ${st.me ? `<p class="me">${esc(st.me.noPlace ? f.who[st.me.role] : st.me.role === 'donor' ? st.me.place.donor : st.me.role === 'charity' ? st.me.place.receiver : f.who[st.me.role])}</p>${st.me.mustChange ? '' : inboxLink(st.lang, st.me, desk.tab === 'inbox')}` : ''}
    <div class="lang" role="group" aria-label="${f.language}"><button type="button" data-act="lang" data-arg="ar" lang="ar" aria-pressed="${st.lang === 'ar'}">العربية</button><button type="button" data-act="lang" data-arg="en" lang="en" aria-pressed="${st.lang === 'en'}">English</button></div>
    ${st.me || join.mine ? button('out', w.signOut) : ''}`;
}
const STR = (st: State) => new Fmt({ lang: st.lang, run: { place: { key: 'GB', timeZone: 'UTC' } } }).s;

export function home(st: State): string {
  const w = WORDS[st.lang], role = st.me!.role;
  if (st.load === 'loading') return `<section class="wait" aria-busy="true"><h1>${w.title[role]}</h1><p>${w.loading}</p><div class="ghosts" aria-hidden="true">${'<i></i>'.repeat(4)}</div></section>`;
  if (st.load === 'failed') return `<section class="wait"><h1>${w.failed}</h1><p>${w.failedHint}</p>${actions(button('retry', w.retry, 'main', 'restart'))}${st.trace ? `<p class="note">${w.trace} <bdi>${esc(st.trace.slice(0, 12))}</bdi></p>` : ''}</section>`;
  if (desk.tab === 'inbox') return inboxPage(tabs(st.lang, st.me!), st.lang, st.me!, st.now);
  if (isView(desk.tab)) return viewPage(desk.tab, tabs(st.lang, st.me!), st.lang, st.me!);
  if (role === 'admin' && desk.tab !== 'offers') return adminPage(st.lang, st.me!);
  return `<section class="app">${tabs(st.lang, st.me!)}<h1>${w.title[role]}</h1>${role === 'admin' ? `<p class="lead">${w.readOnly}</p>` : ''}<div class="split-view"><div class="lists">${st.me!.noPlace ? `<p class="hold">${PLACES[st.lang].noPlace}</p>` : role === 'donor' ? compose(st, w) : role === 'volunteer' ? trainingNote(st.lang) : ''}${lists(st, w)}</div>${detail(st, w)}</div>${st.totals ? totals(st, w) : ''}</section>`;
}
function compose(st: State, w: Words): string {
  return `<section class="compose"><label for="message"><strong>${w.ask}</strong><span class="note" id="ask-hint">${w.askHint}</span></label>
    <textarea id="message" rows="3" dir="auto" maxlength="2000" aria-describedby="ask-hint">${esc(st.draft)}</textarea>
    ${st.error && !st.offer ? `<p class="error">${icon('warn')}${esc(st.error)}</p>` : ''}
    ${st.queue.length > 0 ? `<p class="queued">${icon('clock')}${w.queued(new Intl.NumberFormat(st.lang === 'ar' ? 'ar-EG' : 'en').format(st.queue.length))}</p>` : ''}
    <button type="button" class="main" data-act="submit" ${st.busy ? 'disabled' : ''}>${icon('message')}${st.busy && !st.id ? w.sending : w.send}</button></section>`;
}
function row(st: State, o: Offer): string {
  const page = view(st, o), f = new Fmt(page), base = o.confirmedBy ? o.lines : o.draftLines, lines = o.charity ? base.filter((l) => o.charity!.quantities[l.lineId]) : base, d = o.ruleReport?.decision, words = SITE[st.lang].desk;
  return `<li><a class="slip" href="#${o.id}" ${o.id === st.id ? 'aria-current="true"' : ''}><span class="what">${lines.length === 0 ? f.s.notKnown : lines.map((l) => esc(f.item(l) + (l.quantity === null ? '' : f.sep + f.amount(f.moved(o, l))))).join('<br>')}</span>
    <time>${f.at(o.capturedAt, st.now)}</time><span class="state ${d && DECIDED.includes(o.status) ? d.toLowerCase() : ''}">${icon(d && DECIDED.includes(o.status) ? DECISION_ICON[d] : WHERE[o.status] ?? 'message')}${o.status === 'CLAIMED' && o.handover?.locked ? words.locked : words.status[o.status]}</span></a></li>`;
}
function lists(st: State, w: Words): string {
  const { role, id } = st.me!, mine = st.open.filter((o) => isMine(o, role, id)), others = st.open.filter((o) => !isMine(o, role, id)), n = new Intl.NumberFormat(st.lang === 'ar' ? 'ar-EG' : 'en');
  const group = (key: string, head: string, xs: Offer[], none: string) => `<section aria-labelledby="g-${key}"><h2 id="g-${key}" tabindex="-1">${head}${xs.length > 0 ? ` <span class="note">${n.format(xs.length)}</span>` : ''}</h2>${xs.length === 0 ? `<p class="none">${none}</p>` : `<ul>${xs.map((o) => row(st, o)).join('')}</ul>`}</section>`;
  return `${role === 'admin' ? '' : group('mine', w.groups[role].mine, mine, w.empty[role])}${group('others', w.groups[role].others, others, w.emptyOthers)}
    <details class="closed" ${st.closed.some((o) => o.id === st.id) ? 'open' : ''}><summary>${w.closed}${icon('chevron')}</summary>${st.closed.length === 0 ? `<p class="none">${w.emptyClosed}</p>` : `<ul>${st.closed.map((o) => row(st, o)).join('')}</ul>${st.next ? button('older', w.more) : ''}`}</details>`;
}
function detail(st: State, w: Words): string {
  const o = st.offer;
  if (!o) return `<section class="picked none-picked"><p class="none">${w.pick}</p></section>`;
  const page = view(st, o), f = new Fmt(page);
  return `<section class="picked" id="picked" aria-labelledby="work-h"><a class="link back" href="#" data-act="back">${w.back}</a>
    <div class="work" id="work">${st.stale ? `<p class="stale">${w.changed} ${button('fresh', w.show)}</p>` : ''}${st.error ? `<p class="error">${icon('warn')}${esc(st.error)}</p>` : st.note ? `<p class="ok">${icon('check')}${esc(st.note)}</p>` : ''}${body(st, o, page, f, w)}</div>
    <div class="paper"><div id="docket">${docket(page)}</div></div>
    ${o.events.length > 0 ? `<details class="log"><summary>${f.s.history}${icon('chevron')}</summary><ol>${o.events.map((e) => `<li><time>${f.at(e.at, st.now)}</time><span>${esc(f.s.events[e.type] ?? CLOSING[st.lang].events[e.type] ?? e.type)}</span><span class="note">${e.actor.kind === 'human' ? `${f.s.who[e.actor.role]}${st.me!.practice?.partners.includes(e.actor.userId) ? `${f.sep}${PRACTICE[st.lang].partner}` : ''}` : f.s.who[e.actor.kind]}</span></li>`).join('')}</ol></details>` : ''}</section>`;
}
/** In practice nobody stands at the door, so what the made-up partner says is written there. */
const told = (o: Offer, lang: Lang, who: 'source' | 'destination'): string => { const code = (o as Offer & { told?: string }).told; return code ? `<p class="hold">${esc(PRACTICE[lang].told[who](code))}</p>` : ''; };
const travelling = (o: Offer, f: Fmt) => { const ids = o.charity ? Object.keys(o.charity.quantities) : allowedLineIds(o); return o.lines.filter((l) => ids.includes(l.lineId)).map((l) => ({ l, max: o.charity?.quantities[l.lineId] ?? l.quantity!, text: `${f.item(l)}${f.sep}${f.amount({ ...l, quantity: o.charity?.quantities[l.lineId] ?? l.quantity })}` })); };
/** Where the food goes and why. Only where there is more than one place to choose from. */
function towards(st: State, o: Offer, f: Fmt): string {
  const w = PLACES[st.lang], p = placeOf(st, o), named = (id: string) => st.me!.parties[id] ?? '', said = (r: 'no' | 'no_answer') => (o.declined ?? []).filter((x) => x.reason === r).map((x) => named(x.destinationId)), far = (m: number) => formatDistance(m, st.me!.country, f.locale);
  if (!p.several) return '';
  const no = said('no'), quiet = said('no_answer');
  return `<div class="towards"><h3>${w.goesTo}</h3>${o.receiverId === null ? `<p>${w.notYet}</p>` : `<p><strong>${esc(p.receiver)}</strong><span class="note">${w.types[p.several.type]}${f.sep}${far(p.meters)}</span></p><p class="note">${o.pickedBy ? w.picked : w.proposed}</p>`}
    ${no.length > 0 ? `<p class="note">${esc(w.saidNo(f.list(no)))}</p>` : ''}${quiet.length > 0 ? `<p class="note">${esc(w.noAnswer(f.list(quiet)))}</p>` : ''}
    ${st.choices ? `<ul class="choices">${st.choices.map((c) => `<li><button type="button" data-act="send-to" data-arg="${esc(c.id)}" ${c.current ? 'aria-pressed="true"' : 'aria-pressed="false"'}><strong>${esc(c.name)}</strong><span class="note">${w.types[c.type]}${f.sep}${far(c.meters)}</span><span class="note">${c.current ? `${w.now}${f.sep}` : ''}${c.misfits.length > 0 ? c.misfits.map((x) => w.misfit[x]).join(f.sep) : w.fits}</span></button></li>`).join('')}</ul>${button('choices-stop', WORDS[st.lang].keep)}` : actions(button('choices', o.receiverId === null ? w.choose : w.another, 'quiet', 'hand'))}</div>`;
}
/** How many people the food reached: the destination writes it, the desk reads it. */
function served(st: State, o: Offer, f: Fmt): string {
  const w = PLACES[st.lang], n = (o as Offer & { served?: number }).served, is = n === undefined ? '' : `<p>${w.servedIs(f.n(n))}</p>`;
  if (o.status !== 'RECEIVED' || st.me!.role !== 'charity') return is;
  const t = st.typed['served'], value = t === undefined ? n ?? null : /^\d+$/.test(western(t)) ? Number(western(t)) : null;
  return `<div class="served">${is}<label class="field" for="served">${w.served}</label>${numberBox('served', value, f, 'aria-describedby="served-hint"').replace('maxlength="4"', 'maxlength="5"')}<p class="note" id="served-hint">${w.servedHint}</p>${actions(button('served', w.servedSave, 'quiet', 'check'))}</div>`;
}
const plan = (rows: [string, string][]) => `<dl class="plan">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;

function body(st: State, o: Offer, page: Page, f: Fmt, w: Words): string {
  const { role, id: me } = st.me!, { s } = f, desk = SITE[st.lang].desk, off = st.offline;
  const wait = (text: string, more = '') => `${title(desk.status[o.status])}<p>${text}</p>${more}`;
  const withdraw = role === 'donor' || role === 'dispatcher' ? (st.asking ? `<div class="sure"><p>${w.withdrawSure}</p>${button('withdraw', w.yes)}${button('keep', w.keep)}</div>` : `<p class="aside">${button('ask', w.withdraw)}</p>`) : '';
  if (CLOSED.includes(o.status)) return o.status === 'BLOCKED' ? ruling(o, f) : wait(o.closure ? CLOSING[st.lang].ended : s.done[o.status] ?? '', o.closure ? `<p class="note">${CLOSING[st.lang].reasons[o.closure.reason]}</p>` : arrivalNote(o, f, st.now) + served(st, o, f));
  if (st.editing) return facts(st, page, f, w);

  if (DRAFT.includes(o.status)) return role === 'dispatcher' ? wait(w.waits.donor, `${actions(button('edit', w.state, 'quiet', 'clipboard'))}<p class="note">${w.stateHint}</p>${withdraw}`) : wait(w.waits.donor);
  if (o.status === 'ON_HOLD' || o.status === 'IN_REVIEW') {
    const open = o.warnings.filter((x) => x.resolvedBy === null);
    if (role === 'admin') return ruling(o, f);
    if (role === 'donor') return `${ruling(o, f)}${o.status === 'IN_REVIEW' ? `<p>${w.waits.dispatcher}</p>` : ''}${actions(button('edit', s.changeFacts, o.status === 'ON_HOLD' ? 'main' : 'quiet', 'clipboard'))}${withdraw}`;
    const orders = ordersBox(o.orders ?? [], f);
    if (o.status === 'ON_HOLD') return `${ruling(o, f)}${orders}${towards(st, o, f)}<div class="settle"><h3>${s.whatNext}</h3>${open.map((x) => resolver(x, f)).join('')}${reviewBox(o, f)}${actions(button('edit', s.changeFacts, 'quiet', 'clipboard'))}</div>${withdraw}`;
    const p = placeOf(st, o);
    return `${ruling(o, f)}${orders}${plan([[s.travels, travelling(o, f).map((x) => esc(x.text)).join('<br>')], [s.dropoff, f.at(p.dropoffAt, st.now)], [s.closes, closes(st, o)]])}${towards(st, o, f)}
      ${needsColleague(o, me) ? `<p class="hold">${w.colleague}</p>` : `<p>${s.approveHint}</p>${actions(button('approve', s.approve, 'main', 'check'), button('edit', s.changeFacts))}`}${withdraw}`;
  }
  if (o.status === 'OFFERED') return role !== 'charity' ? wait(w.waits.charity, withdraw) : `${title(s.accepting)}${o.answerBy ? `<p class="hold">${PLACES[st.lang].answerBy(f.time(o.answerBy))}</p>` : ''}${plan([[s.travels, travelling(o, f).map((x) => esc(x.text)).join('<br>')], [s.docket.allergens, [...new Set(travelling(o, f).map((x) => esc(f.allergens(x.l))))].join('<br>')], [s.dropoff, f.at(placeOf(st, o).dropoffAt, st.now)]])}
    <div class="counts">${travelling(o, f).map((x) => `<div><label for="take-${x.l.lineId}">${esc(f.item(x.l))}</label>${stepper(`take-${x.l.lineId}`, typedCount(st, `take-${x.l.lineId}`, x.max), x.max, f)}</div>`).join('')}</div>${actions(takeButton(travelling(o, f).every((x) => typedCount(st, `take-${x.l.lineId}`, x.max) === x.max), f), button('decline', s.decline))}`;
  if (o.status === 'ACCEPTED') {
    const p = placeOf(st, o);
    return role !== 'volunteer' ? wait(w.waits.volunteer, withdraw) : `${title(s.claim)}<div class="route"><span>${icon('store')}<strong>${esc(p.donor)}</strong>${s.pickup} ${f.at(p.pickupAt, st.now)}</span><span class="way">${formatDistance(p.meters, st.me!.country, f.locale)}</span><span>${icon('hand')}<strong>${esc(p.receiver)}</strong>${s.dropoff} ${f.at(p.dropoffAt, st.now)}</span></div>
      ${plan([[s.travels, travelling(o, f).map((x) => esc(x.text)).join('<br>')], [s.closes, closes(st, o)]])}${actions(button('claim', s.claim, 'main', 'bike'))}`;
  }
  if (o.status === 'CLAIMED') {
    const h = o.handover!;
    if (role === 'donor') return h.locked ? wait(s.locked) : `${title(SITE[st.lang].codeWord)}<div class="phone"><output dir="ltr" aria-labelledby="work-h">${st.code ? pin(st.code, f) : ''}</output></div><p>${w.codeTell}</p>`;
    if (role === 'dispatcher') return wait(h.locked ? s.locked : w.settled, actions(button('reissue', s.reissue, h.locked ? 'main' : 'quiet', 'headset'), button('release', w.release)));
    if (role !== 'volunteer') return wait(w.settled);
    if (h.locked) return wait(s.locked);
    return `${title(s.handover)}${told(o, st.lang, 'source')}<div class="door-app"><div><label class="field" for="code">${s.code}</label><input id="code" class="code" inputmode="numeric" autocomplete="off" maxlength="4" dir="ltr" value="${esc(st.typed['code'] ?? '')}" ${h.attempts > 0 ? 'aria-describedby="left" aria-invalid="true"' : ''}>${h.attempts > 0 ? `<p id="left" class="bad">${s.wrong(f.n(MAX_CODE_ATTEMPTS - h.attempts))}</p>` : ''}</div>
      <div class="counts">${travelling(o, f).map((x) => `<div><label for="got-${x.l.lineId}">${esc(s.count(f.item(x.l)))}</label>${box(st, `got-${x.l.lineId}`, x.max, f)}</div>`).join('')}</div></div>
      <div class="asks">${yesNo('door.torn', s.torn, st.door.torn, f)}${yesNo('door.spoil', s.doorSpoil, st.door.spoil, f)}</div>${actions(button('handover', s.handover, 'main', 'check'), button('release', w.release))}`;
  }
  // Picked up. When the time to sign is over, a dispatcher can end the run, with a reason.
  const a = ARRIVAL[st.lang], second = o.arrivalCode, came = arrivalNote(o, f, st.now), again = role === 'dispatcher' && !o.arrival ? button('reissue-arrival', a.newCode, second?.locked ? 'main' : 'quiet', 'headset') : '';
  if (role === 'dispatcher' && o.receiptOverdue) {
    const c = CLOSING[st.lang];
    return wait(c.overdue, came + (st.asking ? `<div class="sure"><p>${c.sure}</p>${CLOSE_REASONS.map((x) => button('end-run', c.reasons[x], 'quiet', undefined, x)).join('')}${button('keep', c.keep)}</div>` : actions(button('ask', c.end, 'quiet'), again)));
  }
  if (role === 'volunteer' && second && !o.arrival) return second.locked ? wait(a.lockedVolunteer) : `${title(a.atDoor)}${told(o, st.lang, 'destination')}${arriveForm(o, f, st.typed['arrival-code'])}`;
  if (role !== 'charity') return o.arrival ? `${title(w.arrived)}${came}` : wait(role === 'dispatcher' && second?.locked ? a.lockedDesk : w.travelling, again && actions(again));
  // The code first. Whoever has no volunteer with a phone at the door signs alone and says when the food came.
  if (!o.arrival && second && !st.alone) return `${title(a.codeTitle)}${second.locked ? `<p>${f.s.locked}</p>` : `<div class="phone"><output dir="ltr" aria-labelledby="work-h">${st.code ? pin(st.code, f) : ''}</output></div><p>${a.codeTell}</p>`}<p class="aside">${button('alone', a.alone)}</p>`;
  const time = o.arrival ? `<p>${esc(a.at.code(f.at(o.arrival.at, st.now)))}</p>` : st.late.length > 0 ? `<p>${esc(a.at.stated(f.at(readWhen(o, o.timeZone, st.typed['arrived'] ?? '') ?? st.now, st.now)))}</p>${actions(button('change-time', a.changeTime))}` : whenBox(o, f, st.now, st.typed['arrived']);
  return `${title(s.receiptAsk)}${plan([[s.carried, travelling(o, f).map((x) => esc(`${f.item(x.l)}${f.sep}${f.amount({ ...x.l, quantity: o.handover!.counts![x.l.lineId]! })}`)).join('<br>')]])}${time}${receiptForm(o, f, o.arrival?.report.results ?? st.late, st.typed, st.asking)}${!o.arrival && second ? `<p class="aside">${button('alone-stop', a.back)}</p>` : ''}${off ? `<p class="note">${w.needsNet}</p>` : ''}`;
}
const closes = (st: State, o: Offer) => { const at = placeOf(st, o).closes, [h, m] = (at ?? '').split(':').map(Number); return at ? new Intl.DateTimeFormat(st.lang === 'ar' ? 'ar-EG' : st.me!.country === 'US' ? 'en-US' : 'en-GB', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).format(new Date(Date.UTC(2026, 0, 1, h, m))) : ''; };
function facts(st: State, page: Page, f: Fmt, w: Words): string {
  const o = st.offer!, unread = o.draftLines.length === 0 && !o.confirmedBy, open = o.warnings.filter((x) => x.resolvedBy === null);
  return `${title(unread ? w.byHand : f.s.readback)}<div id="said" aria-live="polite">${readBackText(page)}</div>
    ${open.length > 0 ? `<ul class="warnings">${open.map((x) => `<li>${icon('warn')}${esc(cap(describeWarning(x, st.lang)))}</li>`).join('')}</ul>` : ''}
    ${st.form.map((l, i) => lineForm(page, f, l, i)).join('')}${actions(button('confirm', f.s.confirm, 'main', 'check'), ...(o.confirmedBy || st.me!.role === 'dispatcher' ? [button('stop', w.keep)] : []))}
    ${!o.confirmedBy && st.me!.role === 'donor' ? (st.asking ? `<div class="sure"><p>${w.withdrawSure}</p>${button('withdraw', w.yes)}${button('keep', w.keep)}</div>` : `<p class="aside">${button('ask', w.withdraw)}</p>`) : ''}`;
}
function ruling(o: Offer, f: Fmt): string {
  const r = o.ruleReport!, nameOf = (id: string | null) => { const l = o.lines.length > 1 ? o.lines.find((x) => x.lineId === id) : undefined; return l ? `${f.sep}${f.item(l)}` : ''; };
  return `<div class="ruling ${r.decision.toLowerCase()}">${r.decision === 'ALLOW' ? crate() : icon(DECISION_ICON[r.decision])}${title(f.s.decided[r.decision])}</div>
    ${o.lines.length > 1 ? `<ul class="split">${r.lines.map((l) => `<li>${verdict(l.decision, f)} ${esc(f.item(o.lines.find((x) => x.lineId === l.lineId)!))}${f.sep}${f.s.lineOut[l.decision]}</li>`).join('')}</ul>` : ''}${ruleRows(r.results, f, nameOf, false)}`;
}
/** A table first. The bar only repeats, by length, what the numbers beside it say. */
function totals(st: State, w: Words): string {
  const n = new Intl.NumberFormat(st.lang === 'ar' ? 'ar-EG' : 'en'), days = [...new Set(st.totals!.map((t) => t.day))].sort().reverse();
  const sum = (day: string, ...ss: Status[]) => st.totals!.filter((t) => t.day === day && (ss.length === 0 || ss.includes(t.status))).reduce((a, t) => a + t.n, 0), most = Math.max(1, ...days.map((d) => sum(d)));
  return `<section class="totals"><header><h2>${w.totals}</h2>${button('csv', w.download)}</header><p class="note">${w.downloadHint}</p>
    <div class="scroll" tabindex="0" role="region" aria-label="${w.totals}"><table><thead><tr><th scope="col">${w.day}</th><th scope="col">${w.offers}</th><th scope="col">${w.received}</th><th scope="col">${w.stopped}</th><th scope="col">${w.turned}</th><th scope="col">${w.open}</th></tr></thead><tbody>${days.map((d) => { const all = sum(d), got = sum(d, 'RECEIVED'), no = sum(d, 'BLOCKED'), turned = sum(d, 'DECLINED', 'REJECTED', 'EXPIRED', 'CANCELLED');
    return `<tr><th scope="row">${esc(formatDate(d, st.lang))}</th><td><div class="bar-cell"><span class="count">${n.format(all)}</span><span class="load" aria-hidden="true"><i data-w="${(100 * all) / most}"><b data-w="${all ? (100 * got) / all : 0}"></b></i></span></div></td><td>${n.format(got)}</td><td>${n.format(no)}</td><td>${n.format(turned)}</td><td>${n.format(all - got - no - turned)}</td></tr>`; }).join('')}</tbody></table></div></section>`;
}
export function foot(st: State): string { const w = WORDS[st.lang]; return `<p>${w.staged}${st.me ? ` ${w.reader[st.me.reader]}` : ''}</p>${st.me && !st.me.mustChange ? button('own', w.changePassword) : ''}`; }
