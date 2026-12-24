import { COUNTRY_PROFILES, type Lang } from '@frd/domain';
import { Gateway, MemoryQuotaStore, MockProvider, type MockFault, type Provider } from '@frd/ai';
import saved from '../../../evals/results/stub.json' with { type: 'json' };
import { runEvals, type Report } from '../../../evals/suite.ts';
import { DemoRun, PLACES, SCENARIOS, staged, type AttackId, type PlaceKey, type SavedRun } from './engine.ts';
import { deskPage } from './desk.ts';
import { Fmt, SITE, button, docket, edit, esc, readBackText, type ViewId, western } from '@frd/ui';
import type { Bread, Ui } from './ui.ts';
import { homePage } from './home.ts';
import { compareRows, outcome, resultsPage, rulesPage } from './pages.ts';
import { trace } from './trace.ts';
import { rail, workspace } from './workspace.ts';

const VIEWS: ViewId[] = ['home', 'run', 'dashboard', 'rules', 'results'];
const $ = <T extends HTMLElement = HTMLInputElement>(id: string) => document.getElementById(id) as T | null;
/** Every offer in this page: the staged ones, and the ones a visitor reads. */
let board: DemoRun[] = await staged();
let city: PlaceKey | 'all' = 'all';
/** The website's example. It is its own run, so nothing a visitor does can change it. */
const example = (await staged()).find((r) => r.place.key === 'EG' && r.code !== null)!;
const fresh = (place: PlaceKey, sample = 'good'): DemoRun => { const r = new DemoRun(place, 0, Math.max(...board.map((x) => x.no)) + 1); r.load(SCENARIOS[place].find((s) => s.id === sample) ?? SCENARIOS[place][0]!); return r; };
const viewFromHash = (): ViewId => VIEWS.find((v) => v === location.hash.slice(1)) ?? 'home';

let ui: Ui = { view: viewFromHash(), lang: navigator.language.startsWith('ar') ? 'ar' : 'en', run: fresh('EG'), sample: 'good', busy: false, error: null, tried: [], bread: { date: 'best_before', hours: 9, filling: 'plain', nonprofit: 'yes' } };
/** The run open in the walkthrough, kept apart while the dashboard has another one selected. */
let walking = ui.run;
/** Folds a visitor has opened. The page is drawn again after each step, and they stay open. */
const folds = new Set<string>();
let report = saved as unknown as Report, ran: number | null = null;

function render(focus?: string): void {
  if (ui.view === 'dashboard' && ui.run.offer?.status === 'IN_REVIEW') ui.run.sent = true; // on the dispatcher's own screen it has already been sent to them
  const f = new Fmt(ui), { s } = f, root = document.documentElement;
  root.lang = ui.lang; root.dir = ui.lang === 'ar' ? 'rtl' : 'ltr';
  $('top')!.innerHTML = `<a class="skip" href="#main" data-skip="main">${s.skip}</a><a class="name" href="#home">${s.name}</a>
    <nav aria-label="${s.name}">${VIEWS.map((v) => `<a href="#${v}" ${v === ui.view ? 'aria-current="page"' : ''}>${s.views[v]}</a>`).join('')}</nav>
    <div class="lang" role="group" aria-label="${s.language}"><button type="button" data-act="lang" data-arg="ar" lang="ar" aria-pressed="${ui.lang === 'ar'}">العربية</button><button type="button" data-act="lang" data-arg="en" lang="en" aria-pressed="${ui.lang === 'en'}">English</button></div>`;
  $('main')!.innerHTML = ({ home: () => homePage(ui, example, report), run: () => runPage(f), dashboard: () => deskPage(ui, board, city, report), rules: () => rulesPage(ui), results: () => resultsPage(ui, report, ran) })[ui.view]();
  for (const d of document.querySelectorAll<HTMLDetailsElement>('details[data-fold]')) if (folds.has(d.dataset['fold']!)) d.open = true;
  document.body.dataset['view'] = ui.view;
  $('live')!.textContent = ui.error ?? '';
  $('foot')!.innerHTML = `<p>${s.disclaimer}</p><p>${s.about.credits}</p>`;
  if (focus) { const el = $(focus) ?? $('g-needs'); el?.focus({ preventScroll: true }); const top = $('work')?.getBoundingClientRect().top ?? 0; if (top < 0 || top > innerHeight * 0.6) $('work')?.scrollIntoView({ block: 'start' }); }
  (window as { claude?: { hot?: { snapshot?: (fn: () => unknown) => void } } }).claude?.hot?.snapshot?.(snapshot);
}
function runPage(f: Fmt): string {
  const { s } = f;
  // The paper record and the trace have nothing to say before a message is read, so they wait.
  const paper = ui.run.offer ? `<aside><div id="docket">${docket(ui)}</div>
      <ul class="legend"><li class="pencil">${s.legend.pencil}</li><li class="ink">${s.legend.ink}</li></ul></aside>` : '';
  return `<header class="intro"><h1>${s.tagline}</h1>${ui.run.offer && !ui.run.editing ? button('new', SITE[ui.lang].desk.add) : ''}
      <div class="cities" role="group" aria-label="${s.place}">${(Object.keys(PLACES) as PlaceKey[]).map((k) => `<button type="button" data-act="place" data-arg="${k}" aria-pressed="${k === ui.run.place.key}"><strong>${esc(PLACES[k].city[ui.lang])}</strong></button>`).join('')}</div></header>
    ${rail(ui)}<div class="desk ${paper ? '' : 'solo'}">${workspace(ui)}${paper}</div><p class="note">${s.mode}</p>${ui.run.trace ? trace(ui) : ''}`;
}

const act = (r: { ok: boolean; error?: { code: string } }, special?: string) => { const { s } = new Fmt(ui); ui.error = r.ok ? null : (r.error!.code === 'wrong_code' || r.error!.code === 'handover_locked') ? null : r.error!.code === 'rules_not_allow' && special ? special : s.errors[r.error!.code] ?? r.error!.code; };
const counts = (prefix: string) => Object.fromEntries([...document.querySelectorAll<HTMLInputElement>(`[id^="${prefix}-"]`)].map((e) => [e.id.slice(prefix.length + 1), e.value.trim() === '' ? NaN : Number(western(e.value))]));
const restart = (place = ui.run.place.key, sample = ui.sample) => { ui = { ...ui, run: fresh(place, sample), sample: SCENARIOS[place].some((x) => x.id === sample) ? sample : 'good', error: null }; walking = ui.run; };
/** Leaves the dashboard with its selected offer open in the walkthrough. */
const toWalk = () => { walking = ui.run; location.hash = 'run'; };

const ACTIONS: Record<string, (arg: string) => void | Promise<void>> = {
  lang: (a) => { ui.lang = a as Lang; ui.error = null; },
  place: (a) => { ui.lang = COUNTRY_PROFILES[a]!.dir === 'rtl' ? 'ar' : 'en'; restart(a as PlaceKey, 'good'); },
  view: (a) => { location.hash = a; },
  city: (a) => { city = a as typeof city; },
  pick: (a) => { ui = { ...ui, run: board.find((r) => r.no === Number(a))!, error: null }; },
  walk: toWalk,
  new: () => { restart(); location.hash = 'run'; },
  again: () => { restart(); if (ui.view === 'dashboard') location.hash = 'run'; },
  read: async () => { ui.busy = true; await ui.run.read(); ui.busy = false; if (ui.run.offer && !board.includes(ui.run)) board.push(ui.run); ui.error = null; },
  fill: () => ui.run.fillTruthfully(),
  confirm: () => { act(ui.run.confirm()); ui.run.editing = false; ui.run.sent = false; },
  edit: () => { ui.run.form = structuredClone(ui.run.offer!.lines); ui.run.editing = true; ui.error = null; if (ui.view === 'dashboard') toWalk(); },
  send: () => { ui.run.sent = true; ui.error = null; },
  resolve: (a) => { const [id, finding] = a.split(':'); act(ui.run.act({ type: 'resolveWarning', warningId: id!, finding: finding as 'confirmed' }, 'dispatcher')); },
  quality: (a) => act(ui.run.qualityCheck(a === 'yes')),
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
  receive: (a) => act(ui.run.act({ type: 'receive', result: a as 'received' }, 'charity')),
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
  else render('work-h');
});
document.addEventListener('input', (e) => {
  const el = e.target as HTMLInputElement | HTMLSelectElement, key = el.dataset['f'] ?? (/^l\d+\./.test(el.name) ? el.name : null);
  if (el.name === 'door.torn') ui.run.door.torn = el.value === 'true';
  else if (el.name === 'door.spoil') ui.run.door.spoil = el.value === 'true';
  else if (el.id.startsWith('got-')) ui.run.door.counts[el.id.slice(4)] = Number(western(el.value));
  else if (key) {
    edit(ui, key, el);
    const line = key.split('.')[0]!;
    if (key.endsWith('.exhausted') && (el as HTMLInputElement).checked) document.querySelectorAll<HTMLInputElement>(`[data-f="${line}.allergen"]`).forEach((x) => { x.checked = false; });
    if (key.endsWith('.allergen')) $(`${line}-a-none`)!.checked = false;
    $('said')!.innerHTML = readBackText(ui); $('docket')!.innerHTML = docket(ui);
  } else if (el.id === 'message') ui.run.message = el.value;
  else if (el.id === 'fault') ui.run.fault = el.value === 'none' ? null : (el.value as MockFault);
  else if (el.name === 'sample') { restart(ui.run.place.key, el.value); render(); $(`sample-${el.value}`)?.focus({ preventScroll: true }); }
  else if (el.id.startsWith('b-')) {
    const k = el.id.slice(2) as keyof Bread; Object.assign(ui.bread, { [k]: k === 'hours' ? Number(el.value) : el.value });
    const f = new Fmt(ui); $('b-hours-out')!.textContent = f.s.rules.hours(f.n(ui.bread.hours)); $('compare')!.innerHTML = compareRows(ui);
  }
});
document.addEventListener('toggle', (e) => { const d = e.target as HTMLDetailsElement, id = d.dataset?.['fold']; if (id) folds[d.open ? 'add' : 'delete'](id); }, true);
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.target as Element).id === 'code') document.querySelector<HTMLElement>('[data-act="handover"]')?.click(); });
document.addEventListener('submit', (e) => e.preventDefault());
function enter(view: ViewId): void {
  if (view === ui.view) return;
  if (ui.view === 'dashboard') ui.run = walking;
  else walking = ui.run;
  if (view === 'dashboard') { if (!ui.run.offer) ui.run = board.find((r) => r.offer!.status === 'IN_REVIEW') ?? board[0]!; ui.run.editing = false; }
  if (view === 'run') ui.sample = ui.run.scenario?.id ?? 'good';
  ui.view = view; ui.error = null;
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
