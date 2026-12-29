import { COUNTRY_PROFILES, type CloseReason, type Command, type Lang, type LineFacts, type Offer } from '@frd/domain';
import { ARRIVAL, docket, edit, Fmt, listenToReceipt, listenToSteps, readBackText, readReceipt, readWhen, reshapes, reviewed, STRINGS, western } from '@frd/ui';
import { ADMIN, type Tab } from './admin-words.ts';
import { ADMIN_ACTS, desk, load, pagesOf, reshapesAdmin, submitted } from './admin.ts';
import { choseDays, isView, loadView, resetViews, type ViewTab } from './overview.ts';
import { api, ApiError, session, type Me } from './api.ts';
import { inbox, readNotes, setInbox } from './inbox.ts';
import { join, JOIN_ACTS, joinForm, loadTraining, minePage, openMine, resetJoin, sendJoin, practiceChosen, sendQuiz, trainingPage, typedInJoin } from './join.ts';
import { PRACTICE } from './practice-words.ts';
import { openPush, PUSH_ACTS, signOutPush } from './push.ts';
import { EMPTY_LINE, foot, home, passwordForm, signIn, top, view, type State } from './screens.ts';
import { WORDS } from './words.ts';

// Android asks for slightly taller buttons than iPhone. The styles hold both sizes.
if (/Android/.test(navigator.userAgent)) document.documentElement.dataset['system'] = 'android';
const $ = <T extends HTMLElement = HTMLInputElement>(id: string) => document.getElementById(id) as T | null;
const params = new URLSearchParams(location.search), asked = { branch: params.get('branch') ?? '', login: params.get('login') ?? '' };
const savedLang = localStorage.getItem('frd.lang');
const st: State = {
  lang: savedLang === 'ar' || savedLang === 'en' ? savedLang : navigator.language.startsWith('ar') ? 'ar' : 'en', me: null, now: new Date().toISOString(), load: 'loading', trace: null, offline: !navigator.onLine, seenAt: '',
  open: [], closed: [], next: null, totals: null, id: null, offer: null, code: null, form: [], editing: false, dirty: false, stale: false, asking: false, ownPassword: false, door: { torn: null, spoil: null }, typed: {}, choices: null, alone: false, late: [], busy: false, note: null, error: null, queue: [], draft: '',
};
let turn = 0; // goes up with each sign-in and sign-out, so an answer to the last person never reaches the next one
let seen = 0; // the version of the facts that is drawn, which can be older than the one in st.offer
let skew = 0; // the server's clock is the one that counts
const queueKey = (me: Me) => `frd.outbox.${me.id}`;
const words = () => WORDS[st.lang];

function render(focus?: string): void {
  const root = document.documentElement; root.lang = st.lang; root.dir = st.lang === 'ar' ? 'rtl' : 'ltr';
  st.now = new Date(Date.now() + skew).toISOString();
  $('top')!.innerHTML = top(st);
  $('main')!.innerHTML = st.me ? (st.me.mustChange || st.ownPassword ? passwordForm(st) : join.step !== 'none' ? trainingPage(st.lang) : home(st)) : join.mine ? minePage(st.lang) : session.get() ? '' : join.form ? joinForm(st.lang) : signIn(st, asked);
  $('foot')!.innerHTML = foot(st);
  document.body.dataset['picked'] = String(desk.tab === 'offers' ? st.offer !== null : desk.at !== null);
  for (const el of document.querySelectorAll<HTMLElement>('[data-w]')) el.style.width = `${el.dataset['w']}%`;
  const practice = $('practice')!, asks = !st.me && !join.mine; practice.hidden = !(st.me?.practice || (join.mine && join.practice) || (asks && join.form && practiceChosen()));
  practice.textContent = practice.hidden ? '' : PRACTICE[st.lang][asks ? 'joining' : 'here'];
  const net = $('net')!, w = words(); net.hidden = !st.offline || !st.me;
  if (!net.hidden) net.textContent = `${w.offline(st.seenAt ? new Fmt(view(st, st.open[0] ?? st.closed[0] ?? BLANK())).time(st.seenAt) : '')}${st.me?.role === 'donor' ? ` ${w.offlineNew}` : ''}`;
  if (st.offline) for (const b of document.querySelectorAll<HTMLButtonElement>('#picked button')) b.disabled = true;
  $('live')!.textContent = (desk.tab === 'offers' ? st.error ?? st.note : desk.error ?? desk.note) ?? '';
  document.title = [(document.querySelector('#work-h') ?? document.querySelector('#main h1'))?.textContent, STRINGS[st.lang].name].filter(Boolean).join(', '); // what a screen reader and the tab say first
  seen = st.offer?.factsVersion ?? 0;
  if (focus) $(focus)?.focus({ preventScroll: focus !== 'work-h' });
}
const BLANK = () => ({ id: '0000', confirmedBy: null, draftLines: [], lines: [] }) as unknown as Offer;

function say(e: unknown): void {
  const s = STRINGS[st.lang], w = words();
  st.note = null;
  if (!(e instanceof ApiError)) { st.error = w.failed; throw e; }
  if (e.status === 401 && st.me) return leave(w.ended);
  if (e.code === 'offline') { st.offline = true; st.error = w.needsNet; return; }
  // A wrong code is shown beside the box it belongs to.
  st.error = e.code === 'wrong_code' || e.code === 'handover_locked' ? null : e.code === 'rules_not_allow' && st.me?.role === 'dispatcher' ? s.errors['stale']! : e.code === 'rules_not_allow' && st.me?.role === 'volunteer' ? s.errors['door']! : s.errors[e.code] ?? `${s.errors['other']}.${e.trace ? ` ${w.trace} ${e.trace.slice(0, 12)}` : ''}`;
}
function leave(note: string | null): void {
  turn++; session.set(null); resetJoin(); resetViews(); setInbox(); Object.assign(st, { me: null, open: [], closed: [], totals: null, id: null, offer: null, form: [], editing: false, dirty: false, queue: [], draft: '', note, error: null, busy: false, load: 'loading', ownPassword: false }); Object.assign(desk, { tab: 'offers', people: [], places: [], branches: [], applications: [], log: [], at: null, secret: null, error: null, note: null });
  history.replaceState(null, '', location.pathname + location.search);
}
/** Puts an offer on the desk, with the form ready when the facts are still to be stated. */
function show(o: Offer | null): void {
  Object.assign(st, { offer: o, id: o?.id ?? null, dirty: false, stale: false, asking: false, code: null, door: { torn: null, spoil: null }, typed: {}, choices: null, alone: false, late: [] });
  const from = o ? (o.confirmedBy ? o.lines : o.draftLines) : [];
  st.form = structuredClone(from.length > 0 ? from : [EMPTY_LINE]) as LineFacts[];
  st.editing = !!o && st.me!.role === 'donor' && ['CAPTURED', 'NEEDS_INFO', 'READ_BACK'].includes(o.status);
}
/** The address says what is open: an offer by its id, or a page of the admin and what is chosen on it. */
async function route(): Promise<void> {
  const [first = '', at = null] = location.hash.slice(1).split('/'), tab = pagesOf(st.me!).includes(first as Tab) ? (first as Tab | ViewTab) : 'offers';
  if (first === 'inbox') { show(null); await load('offers'); desk.tab = 'inbox'; return; }
  if (tab === 'offers') { if (desk.tab !== tab) await load(tab); await pick(first || null); return readNotes(st.id); }
  if (isView(tab)) { show(null); await load('offers'); desk.tab = tab; render(); await loadView(tab); return; }
  if (tab !== desk.tab) { show(null); await load(tab); }
  Object.assign(desk, { at, secret: null, error: null, note: null, sure: false, typed: {} });
  if (tab === 'joining') await readNotes(at);
}
async function pick(id: string | null): Promise<void> {
  st.error = st.note = null;
  if (!id) return show(null);
  const mine = turn;
  try { const o = await api.one(id); if (mine !== turn) return; show(o); await code(); } catch (e) { if (mine !== turn) return; show(null); if (e instanceof ApiError && e.status === 404) st.error = words().notHere; else say(e); }
}
/** What moved on in an offer that is open on the screen. */
const moved = (o: Offer): string => JSON.stringify([o.status, o.factsVersion, o.handover?.attempts, o.arrivalCode?.attempts, o.arrivalCode?.locked, o.arrival?.at]);
async function code(): Promise<void> {
  if (st.me?.role === 'charity' && st.offer?.status === 'PICKED_UP' && st.offer.arrivalCode && !st.offer.arrival && !st.offer.arrivalCode.locked) st.code = await api.arrivalCode(st.offer.id).catch(() => null);
  if (st.me?.role === 'donor' && st.offer?.status === 'CLAIMED' && !st.offer.handover?.locked) st.code = await api.code(st.offer.id).catch(() => null);
}

/** Reads the lists again. A form that someone is filling in is left alone, and says so if the offer has moved on. */
async function refresh(): Promise<boolean> {
  const before = JSON.stringify([st.open, st.closed.slice(0, 50), st.totals, st.offline, st.queue.length, inbox]);
  const mine = turn, manages = st.me!.role === 'dispatcher' || st.me!.role === 'admin';
  const [a, b, t, notes] = await Promise.all([api.list('open'), api.list('closed'), manages ? api.totals() : null, api.inbox()]);
  if (mine !== turn) return false;
  setInbox(notes); if (st.id) await readNotes(st.id); if (mine !== turn) return false;
  const older = st.closed.filter((o) => !b.offers.some((x) => x.id === o.id) && b.offers.length > 0 && o.capturedAt < b.offers.at(-1)!.capturedAt);
  Object.assign(st, { open: a.offers, closed: [...b.offers, ...older], totals: t, offline: false, seenAt: a.now, load: 'ready', trace: null });
  if (older.length === 0) st.next = b.next;
  skew = Date.parse(a.now) - Date.now();
  const now = [...st.open, ...st.closed].find((o) => o.id === st.id);
  if (st.offer && now && moved(now) !== moved(st.offer)) { if (st.dirty) st.stale = true; else { const o = await api.one(now.id).catch(() => null); if (o && mine === turn) { show(o); await code(); } } return true; }
  return before !== JSON.stringify([st.open, st.closed.slice(0, 50), st.totals, st.offline, st.queue.length, inbox]);
}
/** One at a time. Two at once would each think they had sent the first, and the second offer would be dropped unsent. */
let flushing: Promise<void> | null = null;
const flush = (): Promise<void> => (flushing ??= sendQueue().finally(() => { flushing = null; }));
async function sendQueue(): Promise<void> {
  const mine = turn;
  for (let first; mine === turn && (first = st.queue.find((x) => !x.refused));) {
    let refused: string | null = null;
    try { await api.submit(first.clientKey, first.message); } catch (e) { if (!(e instanceof ApiError) || e.code === 'offline' || e.status >= 500 || e.status === 401) throw e; if (e.status === 429) return; refused = e.code; }
    if (mine !== turn) return;
    if (refused) first.refused = refused; else st.queue = st.queue.filter((x) => x !== first); // the same key twice is one offer, so a lost answer does no harm
    keep();
  }
}
/** Puts a refused offer back in the box with the reason, once the box is free. Until then it stays on the device. */
function giveBack(): boolean {
  const x = st.queue.find((q) => q.refused); if (!x || st.busy || st.offer || st.draft.trim() || st.me!.noPlace || typing()) return false;
  st.queue = st.queue.filter((q) => q !== x); st.draft = x.message; keep(); say(new ApiError(x.refused!)); return true;
}
const keep = () => localStorage.setItem(queueKey(st.me!), JSON.stringify(st.queue));

async function start(): Promise<void> {
  const mine = ++turn;
  if (!session.get()) { if (location.hash === '#join' && !st.error && !st.note) { history.replaceState(null, '', location.pathname + location.search); await JOIN_ACTS['join']!(); } return render(st.error ? 'branch' : undefined); }
  try {
    const me = await api.me(); if (mine !== turn) return;
    if (me.role === 'applicant') { await openMine(); join.practice = !!me.practice; if (mine === turn) render('work-h'); return; }
    st.me = me; skew = Date.parse(st.me.now) - Date.now();
    if (!savedLang && !localStorage.getItem('frd.lang')) st.lang = COUNTRY_PROFILES[st.me.country]?.dir === 'rtl' ? 'ar' : 'en';
    st.queue = JSON.parse(localStorage.getItem(queueKey(st.me)) ?? '[]') as State['queue']; st.note = st.error = null;
    render(); if (st.me.mustChange) return;
    if (st.me.role === 'volunteer') await loadTraining().catch(() => {}); // only a reminder, so the runs do not wait for it
    void openPush(st.me, st.lang).then(() => { if (mine === turn && desk.tab === 'inbox') render(); });
    await flush(); await refresh(); if (mine !== turn) return; await route(); if (mine === turn) giveBack();
  } catch (e) { if (mine !== turn) return; if (e instanceof ApiError && e.status === 401) leave(words().ended); else { st.load = 'failed'; st.trace = e instanceof ApiError ? e.trace : null; st.offline = e instanceof ApiError && e.code === 'offline'; if (!st.me) return failedEarly(); } }
  render();
}
/** Nothing is known yet, not even who this is, so only the message and the button can be drawn. */
function failedEarly(): void { const w = words(); render(); $('main')!.innerHTML = `<section class="wait"><h1>${w.failed}</h1><p>${w.failedHint}</p><div class="actions"><button type="button" class="main" data-act="retry">${w.retry}</button></div></section>`; }

const send = async (c: Command | { type: 'claim' | 'reissueCode' | 'reissueArrivalCode' }): Promise<string | null> => {
  let no: string | null = null; st.busy = true; st.error = st.note = null; st.asking = false;
  try { const o = await api.command(st.offer!.id, c, seen); show(o); await code(); } catch (e) { no = e instanceof ApiError ? e.code : 'other'; if (e instanceof ApiError && e.offer) { const { door, typed, alone, late } = st; show({ ...e.offer }); if (e.code !== 'facts_changed') Object.assign(st, { door, typed: { ...typed, code: '', 'arrival-code': '' }, alone, late: c.type === 'receive' && e.detail['results'] ? e.detail['results'] : late }); } say(e); }
  st.busy = false;
  if (st.me && !st.offline) await refresh().catch(say);
  return no;
};
const counts = (prefix: string) => Object.fromEntries([...document.querySelectorAll<HTMLInputElement>(`[id^="${prefix}-"]`)].map((e) => [e.id.slice(prefix.length + 1), /^\d+$/.test(western(e.value)) ? Number(western(e.value)) : -1]));

const ACTS: Record<string, (arg: string) => unknown> = {
  'view-again': async () => { try { if (isView(desk.tab)) await loadView(desk.tab); } catch (e) { say(e); } },
  own: () => { st.ownPassword = true; st.error = null; }, 'own-stop': () => { st.ownPassword = false; st.error = null; },
  lang: (a) => { st.lang = a as Lang; localStorage.setItem('frd.lang', a); if (st.me && !st.me.mustChange) void openPush(st.me, st.lang); },
  'notes-read': () => readNotes(),
  'push-on': () => PUSH_ACTS.on(st.me!, st.lang), 'push-off': () => PUSH_ACTS.off(),
  out: () => { signOutPush(); leave(null); }, retry: async () => { st.load = 'loading'; await start(); }, back: () => { location.hash = ''; }, fresh: () => pick(st.id),
  older: async () => { try { const r = await api.list('closed', st.next!); st.closed.push(...r.offers); st.next = r.next; } catch (e) { say(e); } },
  submit: async () => {
    const message = st.draft.trim(); if (!message) { $('message')!.focus(); return; }
    st.busy = true; st.error = st.note = null; st.queue.push({ clientKey: crypto.randomUUID(), message }); st.draft = ''; keep(); show(null); render();
    const mine = st.queue.at(-1)!;
    try {
      await flushing; // whatever is on its way goes first
      for (const x of st.queue.filter((q) => q !== mine && !q.refused)) { await api.submit(x.clientKey, x.message); st.queue = st.queue.filter((q) => q !== x); keep(); }
      const { offer } = await api.submit(mine.clientKey, mine.message); st.queue = st.queue.filter((x) => x.clientKey !== mine.clientKey); keep();
      if (offer) { show(offer); st.note = offer.draftLines.length > 0 ? words().sent : null; history.replaceState(null, '', `#${offer.id}`); } else st.error = words().notOffer;
      await refresh();
    } catch (e) { if (!st.queue.includes(mine)) st.queue.push(mine); if (e instanceof ApiError && e.code !== 'offline' && e.status < 500) { st.queue = st.queue.filter((x) => x !== mine); st.draft = message; } keep(); say(e); if (st.offline) st.error = null; }
    st.busy = false;
  },
  edit: () => { st.editing = true; st.error = st.note = null; }, stop: () => { show(st.offer); st.editing = false; },
  // A review belongs to the facts it was made on, so changed facts need a new one.
  confirm: async () => { st.dirty = false; const by = st.form.map((l) => ({ ...l, qualityInspection: null, review: null })); const no = await send({ type: 'confirmFacts', lines: by }); if (no && no !== 'facts_changed' && st.offer) { st.form = by; st.editing = true; } },
  resolve: (a) => { const [id, finding] = a.split(':'); return send({ type: 'resolveWarning', warningId: id!, finding: finding as 'confirmed' }); },
  review: (a) => { const lines = reviewed(st.offer!, a, (ok) => ({ ok }) as NonNullable<LineFacts['qualityInspection']>); if (!lines) { st.error = STRINGS[st.lang].reviewAll; return; } return send({ type: 'confirmFacts', lines }); }, // the server adds the name and the time
  approve: () => send({ type: 'approve' }), accept: () => send({ type: 'charityRespond', answer: 'accept_all' }), 'accept-part': () => send({ type: 'charityRespond', answer: 'accept_part', quantities: counts('take') }), decline: () => send({ type: 'charityRespond', answer: 'decline' }),
  choices: async () => { st.error = st.note = null; try { st.choices = await api.destinations(st.offer!.id); } catch (e) { say(e); } }, 'choices-stop': () => { st.choices = null; },
  'send-to': (a) => send({ type: 'setDestination', destinationId: a }),
  served: async () => { const n = western($('served')!.value); if (!/^\d+$/.test(n)) { st.error = STRINGS[st.lang].errors['not_valid']!; return; } st.busy = true; try { show(await api.served(st.offer!.id, Number(n))); st.error = null; st.note = ADMIN[st.lang].saved; } catch (e) { say(e); } st.busy = false; },
  claim: () => send({ type: 'claim' }), release: () => send({ type: 'releaseClaim' }), reissue: () => send({ type: 'reissueCode' }),
  handover: () => { const { torn, spoil } = st.door; if (torn === null || spoil === null) { st.error = STRINGS[st.lang].answerBoth; return; } return send({ type: 'handover', code: western($('code')!.value), counts: counts('got'), spoilage: spoil ? ['damage'] : [], packagingDamaged: torn }); },
  arrive: () => send({ type: 'arrive', code: western($('arrival-code')!.value) }), 'reissue-arrival': () => send({ type: 'reissueArrivalCode' }),
  alone: () => { st.alone = true; st.error = null; }, 'alone-stop': () => { st.alone = false; st.late = []; st.error = null; }, 'change-time': () => { st.late = []; st.error = null; }, refuse: () => { st.asking = true; st.error = null; },
  receive: (a) => {
    const o = st.offer!, w = ARRIVAL[st.lang], got = readReceipt(o, o.arrival?.report.results ?? st.late, a); if (!got) { st.error = w.whyFirst; return; }
    if (o.arrival) return send({ type: 'receive', ...got });
    const arrivedAt = readWhen(o, o.timeZone, st.typed['arrived'] ?? ''); if (!arrivedAt) { st.asking = false; st.error = w.whenFirst; return; }
    return send({ type: 'receive', ...got, arrivedAt });
  }, ask: () => { st.asking = true; }, keep: () => { st.asking = false; }, withdraw: () => send({ type: 'cancel' }), 'end-run': (a) => send({ type: 'closeUnconfirmed', reason: a as CloseReason }),
  csv: async () => { try { const url = URL.createObjectURL(await api.csv()), a = document.createElement('a'); a.href = url; a.download = `offers-${st.now.slice(0, 10)}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 60_000); } catch (e) { say(e); } },
};
document.addEventListener('click', async (e) => {
  const el = (e.target as Element).closest<HTMLElement>('[data-act],[data-skip]'); if (!el) return;
  if (el.dataset['skip'] !== undefined) { e.preventDefault(); $('main')!.focus(); return; }
  if (st.busy) return;
  if (ADMIN_ACTS[el.dataset['act']!]) { try { await ADMIN_ACTS[el.dataset['act']!]!(st.lang, el.dataset['arg'] ?? ''); } catch { leave(words().ended); } render('work-h'); return; }
  if (JOIN_ACTS[el.dataset['act']!]) { try { await JOIN_ACTS[el.dataset['act']!]!(); } catch { leave(words().ended); } render(session.get() || join.form ? 'work-h' : 'branch'); return; }
  const name = el.dataset['act']!, arg = el.dataset['arg'] ?? '', before = st.offer?.status; if (name === 'back') e.preventDefault();
  await ACTS[name]!(arg);
  if (name === 'back') return;
  if (name === 'arrive' && st.offer && !st.offer.arrival && !st.offer.arrivalCode?.locked) return render('arrival-code');
  const still = name === 'handover' && before === 'CLAIMED' && st.offer?.status === 'CLAIMED' && !st.offer.handover?.locked;
  render(still ? (st.error ? undefined : 'code') : ['lang', 'csv', 'older', 'push-on', 'push-off'].includes(name) ? (name.startsWith('push') ? 'push-h' : undefined) : st.me ? (st.offer ? 'work-h' : 'g-mine') : 'branch');
  if (['lang', 'csv', 'older'].includes(name)) document.querySelector<HTMLElement>(`[data-act="${name}"]${arg ? `[data-arg="${arg}"]` : ''}`)?.focus({ preventScroll: true });
});
document.addEventListener('input', (e) => {
  if ((e.target as Element).closest('#join, #quiz')) { const x = e.target as HTMLInputElement; if (typedInJoin(x)) render(x.id); return; }
  if ((e.target as Element).id === 'ov-days') { if (choseDays((e.target as HTMLSelectElement).value)) void loadView('overview').then(() => render('ov-days'), (x: unknown) => { say(x); render(); }); return; }
  if (reshapesAdmin((e.target as Element).id)) { render((e.target as Element).id); return; }
  const el = e.target as HTMLInputElement | HTMLSelectElement, key = el.dataset['f'] ?? (/^l\d+\./.test(el.name) ? el.name : null);
  if (el.id === 'branch') asked.branch = el.value; else if (el.id === 'login') asked.login = el.value; else if (el.id === 'message') st.draft = el.value;
  else if (el.name === 'door.torn') { st.door.torn = el.value === 'true'; st.dirty = true; } else if (el.name === 'door.spoil') { st.door.spoil = el.value === 'true'; st.dirty = true; }
  else if (/^(code|served|take-|got-|rec-|why-|arrived|arrival-code)/.test(el.id)) { st.typed[el.id] = el.value; st.dirty = true; }
  else if (key && st.offer) {
    st.dirty = true; const page = view(st, st.offer); edit(page, key, el);
    if (reshapes(key)) { render(); $(el.id)?.focus({ preventScroll: true }); return; }
    $('said')!.innerHTML = readBackText(page); $('docket')!.innerHTML = docket(page);
  }
});
listenToReceipt(); listenToSteps(() => (s) => new Fmt({ lang: st.lang, run: { place: { key: 'GB', timeZone: 'UTC' } } }).digits(s));
document.addEventListener('submit', async (e) => {
  e.preventDefault(); const form = (e.target as Element).id; if (st.busy) return;
  if (form === 'own') return void own();
  if (form === 'join' || form === 'quiz') {
    const on = document.querySelector<HTMLButtonElement>(`#${form} [type="submit"]`)!, password = $('j-password')?.value ?? ''; if (join.busy) return; on.disabled = true;
    try { if (form === 'quiz') await sendQuiz(); else if (await sendJoin(password)) return void start(); } catch { leave(words().ended); }
    return render('work-h');
  }
  if (form !== 'sign') { st.busy = true; try { await submitted(form, st.lang); } catch { leave(words().ended); } st.busy = false; if (desk.at) history.replaceState(null, '', `#${desk.tab}/${desk.at}`); render(desk.error ? undefined : 'work-h'); return; }
  const password = $('password')!.value; st.busy = true; st.error = null;
  try { session.set((await api.signIn(asked.branch, asked.login, password)).token); st.busy = false; await start(); }
  catch (x) { st.busy = false; const errs = words().signInErrors; st.error = x instanceof ApiError ? errs[x.code] ?? errs['other']! : errs['other']!; render('password'); }
});
async function own(): Promise<void> {
  const errs = words().passwordErrors; st.busy = true; st.error = null;
  try { await api.ownPassword($('old')!.value, $('fresh')!.value); leave(words().chosen); } catch (e) { st.busy = false; st.error = e instanceof ApiError ? errs[e.code] ?? errs['other']! : errs['other']!; }
  render(st.me ? 'old' : 'branch');
}
document.addEventListener('keydown', (e) => { const act = ({ code: 'handover', 'arrival-code': 'arrive' } as Record<string, string>)[(e.target as Element).id]; if (e.key === 'Enter' && act) document.querySelector<HTMLElement>(`[data-act="${act}"]`)?.click(); });
addEventListener('hashchange', async () => { if (!st.me || (desk.tab === 'offers' && location.hash.length > 1 && location.hash.slice(1) === st.id)) return; const was = desk.tab; try { await route(); } catch (e) { say(e); } render(st.offer || desk.at ? 'work-h' : was === desk.tab ? 'g-mine' : 'main'); });

/** The list keeps itself current. Nothing is drawn unless something changed, so a reader's place and focus stay. */
async function tick(): Promise<void> {
  if (!st.me || st.me.mustChange || st.busy || document.hidden) return;
  try { await flush(); const changed = desk.tab === 'operations' && (await loadView('operations')), fresh = (await refresh()) || changed; if ((giveBack() || fresh) && !typing()) render(); } catch (e) { if (e instanceof ApiError && e.code === 'offline') { if (!st.offline) { st.offline = true; if (!typing()) render(); } } else if (e instanceof ApiError && e.status === 401) { leave(words().ended); render(); } }
}
const typing = () => st.dirty || !['offers', 'operations', 'inbox'].includes(desk.tab) || st.ownPassword || !!st.me?.mustChange || document.activeElement?.id === 'message';
// A push was tapped while the app was open.
navigator.serviceWorker?.addEventListener('message', (e) => { if (e.data === 'inbox') location.hash = '#inbox'; });
setInterval(tick, 10_000); addEventListener('online', () => { st.offline = false; void tick().then(() => render()); }); addEventListener('offline', () => { st.offline = true; render(); });
document.addEventListener('visibilitychange', () => { void tick(); });
render(); void start();
