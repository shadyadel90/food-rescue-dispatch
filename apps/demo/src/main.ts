import { COUNTRY_PROFILES, type Lang } from '@frd/domain';
import { Gateway, MemoryQuotaStore, MockProvider, type MockFault, type Provider } from '@frd/ai';
import saved from '../../../evals/results/stub.json' with { type: 'json' };
import { runEvals, type Report } from '../../../evals/suite.ts';
import { DemoRun, PLACES, SCENARIOS, staged, type AttackId, type PlaceKey, type SavedRun } from './engine.ts';
import { deskPage } from './desk.ts';
import { answer, asking, button, Fmt, langButton, SITE, docket, edit, readBackText, type ViewId, western } from '@frd/ui';
import type { Sample4, Ui } from './ui.ts';
import { homePage } from './home.ts';
import { compareRows, outcome, resultsPage, rulesPage, sampleCard } from './pages.ts';
import { trace } from './trace.ts';
import { confirmPart, workspace } from './workspace.ts';

const VIEWS: ViewId[] = ['home', 'run', 'dashboard', 'rules', 'results'];
/** The test results have no place in the menu. The home page and the rules lead to them. */
const MENU = VIEWS.slice(0, 4);
const $ = <T extends HTMLElement = HTMLInputElement>(id: string) => document.getElementById(id) as T | null;
/** Every offer in this page: the staged ones, and the ones a visitor reads. */
let board: DemoRun[] = await staged();
let city: PlaceKey | 'all' = 'all';
/** The website's example. It is its own run, so nothing a visitor does can change it. */
const example = (await staged()).find((r) => r.place.key === 'EG' && r.code !== null)!;
const fresh = (place: PlaceKey, sample = 'good'): DemoRun => { const r = new DemoRun(place, 0, Math.max(...board.map((x) => x.no)) + 1); r.load(SCENARIOS[place].find((s) => s.id === sample) ?? SCENARIOS[place][0]!); return r; };
const viewFromHash = (): ViewId => VIEWS.find((v) => v === location.hash.slice(1)) ?? 'home';

let ui: Ui = { view: viewFromHash(), lang: navigator.language.startsWith('ar') ? 'ar' : 'en', run: fresh('EG'), sample: 'good', busy: false, error: null, tried: [], sample4: { food: 'tinned_food', date: 'best_before', hours: 9, filling: 'plain', kept: 'fridge', degrees: 4, nonprofit: 'yes' } };
/** The run open in the walkthrough, kept apart while the dashboard has another one selected. */
let walking = ui.run;
/** Folds a visitor has opened. The page is drawn again after each step, and they stay open. */
const folds = new Set<string>();
/** The list of pages on a phone. */
let menu = false;
let report = saved as unknown as Report, ran: number | null = null;

function render(focus?: string): void {
  for (const d of document.querySelectorAll<HTMLDetailsElement>('details[data-fold][open]')) folds.add(d.dataset['fold']!); // the event for a fold that was just opened may not have come yet
  if (ui.view === 'dashboard' && ui.run.offer?.status === 'IN_REVIEW') ui.run.sent = true; // on the dispatcher's own screen it has already been sent to them
  const f = new Fmt(ui), { s } = f, root = document.documentElement;
  root.lang = ui.lang; root.dir = ui.lang === 'ar' ? 'rtl' : 'ltr';
  $('top')!.innerHTML = `<a class="skip" href="#main" data-skip="main">${s.skip}</a><a class="name" href="#home">${s.name}</a>
    <button type="button" class="menu" data-act="menu" aria-expanded="${menu}" aria-controls="nav">${s.menu}</button><nav id="nav" class="${menu ? 'open' : ''}" aria-label="${s.name}">${MENU.map((v) => `<a href="#${v}" ${v === ui.view ? 'aria-current="page"' : ''}>${s.views[v]}</a>`).join('')}</nav>
    ${langButton(ui.lang)}`;
  $('main')!.innerHTML = ({ home: () => homePage(ui, example, report), run: runPage, dashboard: () => deskPage(ui, board, city, report), rules: () => rulesPage(ui), results: () => resultsPage(ui, report, ran) })[ui.view]();
  for (const d of document.querySelectorAll<HTMLDetailsElement>('details[data-fold]')) if (folds.has(d.dataset['fold']!)) d.open = true;
  document.body.dataset['view'] = ui.view;
  $('live')!.textContent = ui.error ?? '';
  $('foot')!.innerHTML = `<p>${s.mode}. ${s.disclaimer}</p><p>${s.about.credits}</p>`;
  if (focus) { const el = $(focus) ?? $('work-h') ?? $('g-needs'); el?.focus({ preventScroll: true }); const top = $('work')?.getBoundingClientRect().top ?? 0; if (top < 0 || top > innerHeight * 0.6) $('work')?.scrollIntoView({ block: 'start' }); }
  (window as { claude?: { hot?: { snapshot?: (fn: () => unknown) => void } } }).claude?.hot?.snapshot?.(snapshot);
}
function runPage(): string {
  // The card and the trace have nothing to say before a message is read, so they wait.
  return `<div class="desk">${workspace(ui)}${ui.run.offer ? `<aside><div id="docket">${docket(ui)}</div>${ui.run.editing ? '' : `<p class="walk">${button('new', SITE[ui.lang].desk.add)}</p>`}</aside>` : ''}</div>${ui.run.trace ? trace(ui) : ''}`;
}
/** Draws one part again and keeps its folds as they are. */
function redraw(id: string, html: string): void { const el = $(id)!; el.innerHTML = html; for (const d of el.querySelectorAll<HTMLDetailsElement>('details[data-fold]')) if (folds.has(d.dataset['fold']!)) d.open = true; }

const act = (r: { ok: boolean; error?: { code: string } }, special?: string) => { const { s } = new Fmt(ui); ui.error = r.ok ? null : (r.error!.code === 'wrong_code' || r.error!.code === 'handover_locked') ? null : r.error!.code === 'rules_not_allow' && special ? special : s.errors[r.error!.code] ?? r.error!.code; };
const counts = (prefix: string) => Object.fromEntries([...document.querySelectorAll<HTMLInputElement>(`[id^="${prefix}-"]`)].map((e) => [e.id.slice(prefix.length + 1), e.value.trim() === '' ? NaN : Number(western(e.value))]));
const restart = (place = ui.run.place.key, sample = ui.sample) => { ui = { ...ui, run: fresh(place, sample), sample: SCENARIOS[place].some((x) => x.id === sample) ? sample : 'good', error: null }; walking = ui.run; };
/** Leaves the dashboard with its selected offer open in the walkthrough. */
const toWalk = () => { walking = ui.run; location.hash = 'run'; };

const ACTIONS: Record<string, (arg: string) => void | Promise<void>> = {
  lang: (a) => { ui.lang = a as Lang; ui.error = null; },
  menu: () => { menu = !menu; },
  place: (a) => { ui.lang = COUNTRY_PROFILES[a]!.dir === 'rtl' ? 'ar' : 'en'; restart(a as PlaceKey, 'good'); },
  view: (a) => { location.hash = a; },
  city: (a) => { city = a as typeof city; },
  pick: (a) => { ui = { ...ui, run: board.find((r) => r.no === Number(a))!, error: null }; },
  walk: toWalk,
  new: () => { restart(); location.hash = 'run'; },
  again: () => { restart(); if (ui.view === 'dashboard') location.hash = 'run'; },
  read: async () => { ui.busy = true; await ui.run.read(); ui.busy = false; if (ui.run.offer && !board.includes(ui.run)) board.push(ui.run); ui.error = null; },
  fill: () => ui.run.fillTruthfully(),
  answer: (a) => { answer(ui, a); if (a.endsWith('|some')) folds.add('correct'); ui.error = null; },
  confirm: () => { act(ui.run.confirm()); ui.run.editing = false; ui.run.sent = false; },
  edit: () => { ui.run.form = structuredClone(ui.run.offer!.lines); ui.run.editing = true; ui.run.skipped = []; folds.add('correct'); ui.error = null; if (ui.view === 'dashboard') toWalk(); },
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
  if (['lang', 'menu', 'place', 'evals', 'view', 'city'].includes(name)) { render(); document.querySelector<HTMLElement>(`[data-act="${name}"]${arg && name !== 'lang' ? `[data-arg="${arg}"]` : ''}`)?.focus({ preventScroll: true }); }
  else if (name === 'handover' && ui.run.offer!.status === 'CLAIMED' && !ui.run.offer!.handover!.locked && !ui.error) render('code');
  else render(name === 'answer' ? 'ask' : 'work-h');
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
    // The question that is being answered stays as it is. A fact put right further down can settle it.
    $('said')!.innerHTML = readBackText(ui); redraw('docket', docket(ui)); if (el.closest('.correct')) $('ask')!.innerHTML = asking(ui, confirmPart(new Fmt(ui)));
  } else if (el.id === 'message') ui.run.message = el.value;
  else if (el.id === 'fault') ui.run.fault = el.value === 'none' ? null : (el.value as MockFault);
  else if (el.name === 'sample') { restart(ui.run.place.key, el.value); render(); $(`sample-${el.value}`)?.focus({ preventScroll: true }); }
  else if (el.id.startsWith('b-')) {
    const k = el.id.slice(2) as keyof Sample4, b = ui.sample4, f = new Fmt(ui); Object.assign(b, { [k]: k === 'hours' || k === 'degrees' ? Number(el.value) : el.value });
    if (k === 'food') b.kept = el.value === 'cooked_meal' ? 'hot' : 'fridge';
    if (k === 'food' || k === 'kept') { b.degrees = b.kept === 'hot' ? 61 : 4; render(el.id); return; } // each kind of food has its own questions
    const out = $(`${el.id}-out`); if (out) out.textContent = k === 'hours' ? f.s.rules.hours(f.n(b.hours)) : `${f.n(b.degrees)}°C`;
    $('compare')!.innerHTML = compareRows(ui); $('food-now')!.innerHTML = sampleCard(ui);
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
  ui.view = view; ui.error = null; menu = false;
}
addEventListener('hashchange', () => { enter(viewFromHash()); render(); scrollTo(0, 0); const h = document.querySelector<HTMLElement>('main h1'); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); } });

/** The page host can put a run back after the page is updated. */
const snapshot = () => ({ v: 4, lang: ui.lang, board: board.map((r) => r.save()), at: board.indexOf(ui.run), run: ui.run.save(), city, sample: ui.sample, tried: ui.tried, sample4: ui.sample4 });
const begin = { board, ui };
function draw(): void { const v = ui.view; walking = ui.run; if (v !== 'home') { ui.view = 'home'; enter(v); } render(); }
function start(d?: Partial<ReturnType<typeof snapshot>>): void {
  if (d?.v === 4) try { board = d.board!.map((r) => DemoRun.restore(r as SavedRun)); city = d.city!; ui = { ...ui, lang: d.lang!, run: board[d.at!] ?? DemoRun.restore(d.run as SavedRun), sample: d.sample!, tried: d.tried!, sample4: d.sample4! }; draw(); return; } catch { board = begin.board; ui = begin.ui; } // not a snapshot this version can read
  draw();
}
const hot = (window as { claude?: { hot?: { ready?: (f: typeof start) => void; data?: object } } }).claude?.hot;
if (hot?.ready) hot.ready(start); else start(hot?.data);
