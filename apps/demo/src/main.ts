import { FOOD_KINDS, type FoodKind, type Lang } from '@frd/domain';
import { Gateway, MemoryQuotaStore, MockProvider, type MockFault, type Provider } from '@frd/ai';
import saved from '../../../evals/results/stub.json' with { type: 'json' };
import { runEvals, type Report } from '../../../evals/suite.ts';
import { DemoRun, PLACES, scenario, staged, type AttackId, type PlaceKey, type SavedRun } from './engine.ts';
import { deskPage } from './desk.ts';
import { Fmt, SITE, button, docket, edit, esc, icon, listenToReceipt, listenToSteps, noDate, readBackText, readReceipt, ARRIVAL, reshapes, reviewed, type IconName, type ViewId, western } from '@frd/ui';
import type { Ask, Bread, Ui } from './ui.ts';
import { homePage } from './home.ts';
import { compareRows, outcome, resultsPage, rulesPage } from './pages.ts';
import { trace } from './trace.ts';
import { rail, workspace } from './workspace.ts';

const VIEWS: ViewId[] = ['home', 'run', 'dashboard', 'rules', 'results'];
/** The bar holds what a person does. How it was tested is linked from the foot of the page. */
const BAR: ViewId[] = ['home', 'run', 'dashboard'], FOOT: ViewId[] = ['rules', 'results'];
const freshAsk = (): Ask => ({ open: null, at: 0, all: false });
/** The folds a person opened stay open when the page is drawn again. */
const folds = new Set<string>();
// Android asks for slightly taller buttons than iPhone. The styles hold both sizes.
if (/Android/.test(navigator.userAgent)) document.documentElement.dataset['system'] = 'android';
const $ = <T extends HTMLElement = HTMLInputElement>(id: string) => document.getElementById(id) as T | null;
/** Every offer in this page: the staged ones, and the ones a visitor reads. */
let board: DemoRun[] = await staged();
let city: PlaceKey | 'all' = 'all';
/** The website's example. It is its own run, so nothing a visitor does can change it. */
const example = (await staged()).find((r) => r.scenario!.id === 'prepared' && r.code !== null)!;
const fresh = (place: PlaceKey, sample = 'good'): DemoRun => { const r = new DemoRun(place, 0, Math.max(...board.map((x) => x.no)) + 1); r.load(scenario(place, sample)); return r; };
const viewFromHash = (): ViewId => VIEWS.find((v) => v === location.hash.slice(1)) ?? 'home';

/** The city a visitor starts in, so that the first message is in the language they read. */
const HOME: Record<Lang, PlaceKey> = { ar: 'EG', en: 'GB' };
const firstLang: Lang = navigator.language.startsWith('ar') ? 'ar' : 'en';
/** True once somebody picked a city. From then on the city is theirs, whatever language they read. */
let picked = false;
let ui: Ui = { view: viewFromHash(), lang: firstLang, run: fresh(HOME[firstLang]), sample: 'good', busy: false, error: null, tried: [], bread: { date: 'best_before', hours: 9, filling: 'plain', nonprofit: 'yes' }, kind: 'dry_bakery', ask: freshAsk() };
/** The run open in the walkthrough, kept apart while the dashboard has another one selected. */
let walking = ui.run;
let report = saved as unknown as Report, ran: number | null = null;

function render(focus?: string): void {
  if (ui.view === 'dashboard' && ui.run.offer?.status === 'IN_REVIEW') ui.run.sent = true; // on the dispatcher's own screen it has already been sent to them
  const f = new Fmt(ui), { s } = f, root = document.documentElement;
  root.lang = ui.lang; root.dir = ui.lang === 'ar' ? 'rtl' : 'ltr';
  $('top')!.innerHTML = `<a class="skip" href="#main" data-skip="main">${s.skip}</a><a class="name" href="#home">${s.name}</a>
    <nav aria-label="${s.name}">${links(BAR, s.views)}</nav>
    <div class="lang" role="group" aria-label="${s.language}"><button type="button" data-act="lang" data-arg="ar" lang="ar" aria-pressed="${ui.lang === 'ar'}">العربية</button><button type="button" data-act="lang" data-arg="en" lang="en" aria-pressed="${ui.lang === 'en'}">English</button></div>`;
  $('main')!.innerHTML = ({ home: () => homePage(ui, example, report), run: () => runPage(f), dashboard: () => deskPage(ui, board, city, report), rules: () => rulesPage(ui), results: () => resultsPage(ui, report, ran) })[ui.view]();
  document.body.dataset['view'] = ui.view;
  $('live')!.textContent = ui.error ?? '';
  $('foot')!.innerHTML = `<nav aria-label="${s.views.rules}">${links(FOOT, s.views)}</nav><p>${s.disclaimer}</p><p>${s.about.credits}</p>`;
  for (const id of folds) { const el = $<HTMLDetailsElement>(id); if (el) el.open = true; }
  oneQuestion();
  if (focus) { const el = $(focus) ?? $('g-needs'); el?.focus({ preventScroll: true }); const top = $('work')?.getBoundingClientRect().top ?? 0; if (top < 0 || top > innerHeight * 0.6) $('work')?.scrollIntoView({ block: 'start' }); }
  (window as { claude?: { hot?: { snapshot?: (fn: () => unknown) => void } } }).claude?.hot?.snapshot?.(snapshot);
}
const NAV_ICON: Partial<Record<ViewId, IconName>> = { home: 'store', run: 'hand', dashboard: 'clipboard' };
const links = (views: ViewId[], names: Record<ViewId, string>) => views.map((v) => `<a href="#${v}" ${v === ui.view ? 'aria-current="page"' : ''}>${NAV_ICON[v] ? icon(NAV_ICON[v]!) : ''}${names[v]}</a>`).join('');
const PARTS = '.facts > div, .allergens, .yn';
const blank = (el: Element) => (el.matches('.yn, .allergens') ? !el.querySelector('input:checked') : [...el.querySelectorAll<HTMLInputElement | HTMLSelectElement>('select, input:not([hidden])')].some((x) => x.value === ''));
/** Shows the first thing nobody has answered and hides the rest of the form. The full form is one tap away, and the rules see the same facts either way. */
function oneQuestion(): void {
  const box = $('ask');
  if (!box) return;
  const parts = [...box.querySelectorAll<HTMLElement>(PARTS)], a = ui.ask, f = new Fmt(ui);
  // An answer can change what is asked. What was shown stays, and the rest is counted again.
  const keys = parts.map((el) => { const x = el.querySelector<HTMLInputElement>('[data-f], [name]'); return x?.dataset['f'] ?? x?.name ?? ''; });
  const shown = (a.open ?? []).slice(0, a.at + 1).filter((k) => keys.includes(k));
  if (a.open) a.at -= a.open.slice(0, a.at).filter((k) => !keys.includes(k)).length;
  a.open = [...shown, ...keys.filter((k, i) => k && !shown.includes(k) && blank(parts[i]!))];
  const now = a.all ? -1 : keys.indexOf(a.open[a.at] ?? '-'), asking = now >= 0;
  parts.forEach((el, i) => { el.hidden = !a.all && i !== now; });
  if (asking && parts[now]!.matches('.allergens')) (parts[now] as HTMLDetailsElement).open = true;
  box.querySelectorAll<HTMLElement>('.line').forEach((l) => { l.hidden = [...l.querySelectorAll<HTMLElement>(PARTS)].every((x) => x.hidden); });
  $('ask-no')!.textContent = asking ? SITE[ui.lang].askNo(f.n(a.at + 1), f.n(a.open.length)) : '';
  document.querySelector<HTMLElement>('.rail .now')?.style.setProperty('--part', String(asking ? (a.at + 1) / (a.open.length + 1) : 1));
  const show = (act: string, on: boolean) => { document.querySelector<HTMLElement>(`#work [data-act="${act}"]`)!.hidden = !on; };
  show('next', asking); show('confirm', !asking); show('previous', !a.all && a.at > 0); show('all', !a.all);
}
function runPage(f: Fmt): string {
  const { s } = f;
  const begun = !!ui.run.offer && !ui.run.editing;
  return `<h1 class="sr">${s.tagline}</h1>${rail(ui)}<div class="desk">${workspace(ui)}
      ${ui.run.offer ? '' : `<div class="cities" role="group" aria-label="${s.place}">${(Object.keys(PLACES) as PlaceKey[]).map((k) => `<button type="button" data-act="place" data-arg="${k}" aria-pressed="${k === ui.run.place.key}"><strong>${esc(PLACES[k].city[ui.lang])}</strong>${esc(PLACES[k].country[ui.lang])}</button>`).join('')}</div>`}
      <details class="fold" id="paper"><summary>${s.docket.title}${icon('chevron')}</summary><div id="docket">${docket(ui)}</div>
      <ul class="legend"><li class="pencil">${s.legend.pencil}</li><li class="ink">${s.legend.ink}</li><li>${s.legend.stamp}</li></ul></details>
      <details class="fold" id="inside"><summary>${SITE[ui.lang].backstage}${icon('chevron')}</summary>${trace(ui)}</details>${begun ? `<p class="new">${button('new', SITE[ui.lang].desk.add)}</p>` : ''}<p class="note">${s.mode}</p></div>`;
}

const act = (r: { ok: boolean; error?: { code: string } }, special?: string) => { const { s } = new Fmt(ui); ui.error = r.ok ? null : (r.error!.code === 'wrong_code' || r.error!.code === 'handover_locked') ? null : r.error!.code === 'rules_not_allow' && special ? special : s.errors[r.error!.code] ?? r.error!.code; };
const counts = (prefix: string) => Object.fromEntries([...document.querySelectorAll<HTMLInputElement>(`[id^="${prefix}-"]`)].map((e) => [e.id.slice(prefix.length + 1), e.value.trim() === '' ? NaN : Number(western(e.value))]));
const restart = (place = ui.run.place.key, sample = ui.sample) => { ui = { ...ui, run: fresh(place, sample), sample: scenario(place, sample).id, error: null, ask: freshAsk() }; walking = ui.run; };
const sampleOf = () => (ui.kind === 'dry_bakery' ? 'good' : ui.kind);
/** An example that nobody has touched follows the language of the page. */
const followLang = () => { const r = ui.run; if (!picked && ui.view !== 'dashboard' && !r.offer && r.place.key !== HOME[ui.lang] && r.message === r.scenario?.message) restart(HOME[ui.lang], sampleOf()); };
/** Leaves the dashboard with its selected offer open in the walkthrough. */
const toWalk = () => { walking = ui.run; location.hash = 'run'; };

const ACTIONS: Record<string, (arg: string) => void | Promise<void>> = {
  lang: (a) => { ui.lang = a as Lang; ui.error = null; followLang(); },
  place: (a) => { picked = true; restart(a as PlaceKey, sampleOf()); },
  view: (a) => { location.hash = a; },
  city: (a) => { city = a as typeof city; },
  pick: (a) => { ui = { ...ui, run: board.find((r) => r.no === Number(a))!, error: null }; },
  walk: toWalk,
  new: () => { restart(); location.hash = 'run'; },
  again: () => { restart(); if (ui.view === 'dashboard') location.hash = 'run'; },
  read: async () => { ui.busy = true; await ui.run.read(); ui.busy = false; if (ui.run.offer && !board.includes(ui.run)) board.push(ui.run); ui.error = null; ui.ask = freshAsk(); },
  fill: () => { ui.run.fillTruthfully(); ui.run.form.forEach(noDate); ui.ask = freshAsk(); },
  next: () => { ui.ask.at++; },
  previous: () => { ui.ask.at--; },
  all: () => { ui.ask.all = true; },
  confirm: () => { act(ui.run.confirm()); ui.run.editing = false; ui.run.sent = false; },
  edit: () => { ui.run.form = structuredClone(ui.run.offer!.lines); ui.run.editing = true; ui.error = null; ui.ask = { ...freshAsk(), all: true }; if (ui.view === 'dashboard') toWalk(); },
  send: () => { ui.run.sent = true; ui.error = null; },
  resolve: (a) => { const [id, finding] = a.split(':'); act(ui.run.act({ type: 'resolveWarning', warningId: id!, finding: finding as 'confirmed' }, 'dispatcher')); },
  review: (a) => { const lines = reviewed(ui.run.offer!, a, ui.run.sign); if (lines) act(ui.run.review(lines)); else ui.error = new Fmt(ui).s.reviewAll; },
  approve: () => act(ui.run.act({ type: 'approve' }, 'dispatcher'), new Fmt(ui).s.errors['stale']),
  wait: () => { ui.run.waitHours(6); },
  accept: () => act(ui.run.act({ type: 'charityRespond', answer: 'accept_all' }, 'charity')),
  'accept-part': () => act(ui.run.act({ type: 'charityRespond', answer: 'accept_part', quantities: counts('take') }, 'charity')),
  decline: () => act(ui.run.act({ type: 'charityRespond', answer: 'decline' }, 'charity')),
  claim: () => act(ui.run.claim()),
  reissue: () => act(ui.run.reissue()),
  handover: () => {
    const { torn, spoil } = ui.run.door;
    if (torn === null || spoil === null) { ui.error = new Fmt(ui).s.answerBoth; return; }
    act(ui.run.handover(western($('code')!.value), counts('got'), spoil ? ['damage'] : [], torn), new Fmt(ui).s.errors['door']);
  },
  arrive: () => act(ui.run.arrive(western($('arrival-code')!.value))),
  'reissue-arrival': () => act(ui.run.reissueArrival()),
  longer: () => { ui.run.waitHours(4); ui.error = null; },
  refuse: () => { ui.run.door.refusing = true; ui.error = null; },
  keep: () => { ui.run.door.refusing = false; },
  receive: (a) => { const o = ui.run.offer!, got = readReceipt(o, o.arrival?.report.results ?? [], a); if (!got) { ui.error = ARRIVAL[ui.lang].whyFirst; return; } act(ui.run.act({ type: 'receive', ...got }, 'charity')); },
  evals: async () => {
    if (ui.busy) return;
    ui.busy = true; render();
    const make = (p: Provider) => new Gateway({ providers: [p], cache: null, quota: new MemoryQuotaStore({ maxCallsPerDay: 1000, maxMicroUsdPerDay: 10_000_000 }) }), t = performance.now();
    report = await runEvals(make(new MockProvider()), new Date().toISOString(), make); ran = Math.round(performance.now() - t); ui.busy = false;
  },
};
document.addEventListener('click', async (e) => {
  const el = (e.target as Element).closest<HTMLElement>('[data-act],[data-skip]');
  if (!el) return;
  if (el.dataset['skip'] !== undefined) { e.preventDefault(); const to = $(el.dataset['skip'] || 'work-h') ?? document.querySelector<HTMLElement>('main h1')!; to.tabIndex = -1; to.focus(); return; }
  const name = el.dataset['act']!, arg = el.dataset['arg'] ?? '';
  if (name === 'attack') { ui.tried.push(arg); const box = el.parentElement!; box.innerHTML = outcome(arg as AttackId, new Fmt(ui)); (box.firstElementChild as HTMLElement).focus(); return; }
  const from = ui.view;
  await ACTIONS[name]!(arg);
  if (from === 'dashboard' && ['walk', 'edit', 'new', 'again'].includes(name)) return; // the change of view draws the page
  if (['lang', 'place', 'evals', 'view', 'city'].includes(name)) { render(); document.querySelector<HTMLElement>(`[data-act="${name}"]${arg ? `[data-arg="${arg}"]` : ''}`)?.focus({ preventScroll: true }); }
  else if (name === 'handover' && ui.run.offer!.status === 'CLAIMED' && !ui.run.offer!.handover!.locked && !ui.error) render('code');
  else if (name === 'arrive' && !ui.run.offer!.arrival && !ui.run.offer!.arrivalCode?.locked) render('arrival-code');
  else render('work-h');
  if (name === 'next' || name === 'previous') [...document.querySelectorAll<HTMLElement>('#ask :is(select, input)')].find((x) => x.offsetParent)?.focus({ preventScroll: true });
});
document.addEventListener('toggle', (e) => { const d = e.target as HTMLDetailsElement; if (d.id) { if (d.open) folds.add(d.id); else folds.delete(d.id); } }, true);
document.addEventListener('input', (e) => {
  const el = e.target as HTMLInputElement | HTMLSelectElement, key = el.dataset['f'] ?? (/^l\d+\./.test(el.name) ? el.name : null);
  if (el.name === 'door.torn') ui.run.door.torn = el.value === 'true';
  else if (el.name === 'door.spoil') ui.run.door.spoil = el.value === 'true';
  else if (el.id.startsWith('got-')) ui.run.door.counts[el.id.slice(4)] = Number(western(el.value));
  else if (/^(rec|why)-/.test(el.id)) (ui.run.door.typed ??= {})[el.id] = el.value;
  else if (key) {
    edit(ui, key, el);
    if (reshapes(key)) { render(); $(el.id)?.focus({ preventScroll: true }); return; }
    $('said')!.innerHTML = readBackText(ui); $('docket')!.innerHTML = docket(ui);
  } else if (el.id === 'message') ui.run.message = el.value;
  else if (el.id === 'fault') ui.run.fault = el.value === 'none' ? null : (el.value as MockFault);
  else if (el.name === 'kind') { ui.kind = el.value as FoodKind; restart(ui.run.place.key, ui.kind === 'dry_bakery' ? 'good' : ui.kind); render(); $(`kind-${el.value}`)?.focus({ preventScroll: true }); }
  else if (el.name === 'sample') { restart(ui.run.place.key, el.value); render(); $(`sample-${el.value}`)?.focus({ preventScroll: true }); }
  else if (el.id.startsWith('b-')) {
    const k = el.id.slice(2) as keyof Bread; Object.assign(ui.bread, { [k]: k === 'hours' ? Number(el.value) : el.value });
    const f = new Fmt(ui); $('b-hours-out')!.textContent = f.s.rules.hours(f.n(ui.bread.hours)); $('compare')!.innerHTML = compareRows(ui);
  }
});
document.addEventListener('keydown', (e) => { const act = ({ code: 'handover', 'arrival-code': 'arrive' } as Record<string, string>)[(e.target as Element).id]; if (e.key === 'Enter' && act) document.querySelector<HTMLElement>(`[data-act="${act}"]`)?.click(); });
document.addEventListener('submit', (e) => e.preventDefault());
listenToReceipt(); listenToSteps(() => (s) => new Fmt(ui).digits(s));
function enter(view: ViewId): void {
  if (view === ui.view) return;
  if (ui.view === 'dashboard') ui.run = walking;
  else walking = ui.run;
  if (view === 'dashboard') { if (!ui.run.offer) ui.run = board.find((r) => r.offer!.status === 'IN_REVIEW') ?? board[0]!; ui.run.editing = false; }
  if (view === 'run') { ui.sample = ui.run.scenario?.id ?? 'good'; ui.kind = FOOD_KINDS.find((k) => k === ui.sample) ?? 'dry_bakery'; ui.ask = freshAsk(); }
  ui.view = view; ui.error = null; followLang();
}
addEventListener('hashchange', () => { enter(viewFromHash()); render(); scrollTo(0, 0); const h = document.querySelector<HTMLElement>('main h1'); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); } });

/** The page host can put a run back after the page is updated. */
const snapshot = () => ({ v: 3, lang: ui.lang, board: board.map((r) => r.save()), at: board.indexOf(ui.run), run: ui.run.save(), city, sample: ui.sample, tried: ui.tried, bread: ui.bread });
const begin = { board, ui };
function draw(): void { const v = ui.view; walking = ui.run; if (v !== 'home') { ui.view = 'home'; enter(v); } render(); }
function start(d?: Partial<ReturnType<typeof snapshot>>): void {
  if (d?.v === 3) try { board = d.board!.map((r) => DemoRun.restore(r as SavedRun)); city = d.city!; ui = { ...ui, lang: d.lang!, run: board[d.at!] ?? DemoRun.restore(d.run as SavedRun), sample: d.sample!, tried: d.tried!, bread: d.bread! }; draw(); return; } catch { board = begin.board; ui = begin.ui; } // not a snapshot this version can read
  draw();
}
const hot = (window as { claude?: { hot?: { ready?: (f: typeof start) => void; data?: object } } }).claude?.hot;
if (hot?.ready) hot.ready(start); else start(hot?.data);
