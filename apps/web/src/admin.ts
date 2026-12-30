import { DESTINATION_TYPES, FOOD_KINDS, formatDate, localParts, SOURCE_TYPES, type FoodKind, type Lang, type PlaceType, type Role } from '@frd/domain';
import { button, esc, Fmt, icon, options, SITE, STRINGS } from '@frd/ui';
import { ADMIN, type AdminWords, type Tab } from './admin-words.ts';
import { JOIN } from './join-words.ts';
import { OVERVIEW } from './overview-words.ts';
import { isView, viewsOf, type ViewTab } from './overview.ts';
import { PLACES } from './place-words.ts';
import { WORDS } from './words.ts';
import { api, ApiError, type Account, type AdminApplication, type AdminEntry, type AdminPlace, type Branch, type Me, type PlaceBody, type Refusal } from './api.ts';

export const TABS: readonly Tab[] = ['offers', 'joining', 'people', 'places', 'branches', 'changes'];
const ROLES: readonly Role[] = ['donor', 'dispatcher', 'charity', 'volunteer', 'admin'];
/** `secret` is a password that was just made. It is shown until the admin moves on, and is kept nowhere. */
export interface Desk { tab: Tab | ViewTab | 'inbox'; people: Account[]; places: AdminPlace[]; branches: Branch[]; applications: AdminApplication[]; log: AdminEntry[]; at: string | null; secret: { login: string; password: string } | null; error: string | null; note: string | null; sure: boolean; typed: Record<string, string> }
export const desk: Desk = { tab: 'offers', people: [], places: [], branches: [], applications: [], log: [], at: null, secret: null, error: null, note: null, sure: false, typed: {} };


/** The pages of this person. Somebody with nothing but the offers sees no row of links. */
export const pagesOf = (me: Me): readonly (Tab | ViewTab)[] => ['offers', ...viewsOf(me), ...(me.role === 'admin' ? TABS.slice(1) : [])];
export function tabs(lang: Lang, me: Me): string {
  const pages = pagesOf(me), admin = me.role === 'admin'; if (pages.length === 1) return '';
  return `<nav class="${admin ? 'tabs' : 'pages'}" aria-label="${admin ? STRINGS[lang].who.admin : OVERVIEW[lang].pages}">${pages.map((t) => `<a href="#${t === 'offers' ? '' : t}" ${t === desk.tab ? 'aria-current="page"' : ''}>${isView(t) ? OVERVIEW[lang].tabs[t] : ADMIN[lang].tabs[t]}</a>`).join('')}</nav>`;
}
export async function load(tab: Tab): Promise<void> {
  Object.assign(desk, { tab, at: null, secret: null, error: null, note: null, sure: false, typed: {} });
  if (tab === 'offers') return;
  [desk.people, desk.places, desk.branches, desk.applications, desk.log] = await Promise.all([api.people(), api.places(), api.branches(), api.applications(), tab === 'changes' ? api.changes() : desk.log]);
}
const label = (path: string, w: AdminWords): string => desk.branches.find((b) => b.path === path)?.code ?? w.area;
const field = (id: string, name: string, value: string, more = '', hint = ''): string => `<div><label class="field" for="${id}">${name}</label><input id="${id}" class="text" autocomplete="off" value="${esc(desk.typed[id] ?? value)}" ${more} ${hint ? `aria-describedby="${id}-hint"` : ''}>${hint ? `<p class="note" id="${id}-hint">${hint}</p>` : ''}</div>`;
const select = (id: string, name: string, xs: readonly (readonly [string, string])[], value: string): string => `<div><label class="field" for="${id}">${name}</label><select id="${id}">${options(xs, desk.typed[id] ?? value)}</select></div>`;
const head = (t: string): string => `<h2 id="work-h" tabindex="-1">${esc(t)}</h2>`;

export function page(lang: Lang, me: Me): string {
  const w = ADMIN[lang], t = desk.tab as Exclude<Tab, 'offers'>, f = new Fmt({ lang, run: { place: { key: me.country as 'GB', timeZone: me.place.timeZone } } });
  const top = `${tabs(lang, me)}<h1>${w.title[t]}</h1><p class="lead">${w.lead[t]}</p>`;
  if (t === 'changes') return `<section class="app">${top}${changes(w, f)}</section>`;
  if (t === 'joining') return `<section class="app manage">${top}<div class="split-view"><div class="lists">${desk.applications.length > 0 ? `<ul>${desk.applications.map((a) => requestRow(a, f)).join('')}</ul>` : `<p class="none">${JOIN[lang].empty}</p>`}${openAreas(f)}</div>${requestPanel(w, f)}</div></section>`;
  return `<section class="app manage">${top}<div class="split-view"><div class="lists">${button('admin-new', t === 'people' ? w.addPerson : t === 'places' ? PLACES[lang].add : w.addBranch, 'main')}<ul>${t === 'people' ? desk.people.map((p) => personRow(p, w, f)).join('') : t === 'places' ? desk.places.map((p) => placeRow(p, w, f)).join('') : desk.branches.map((b) => `<li><a class="slip" href="#branches/${esc(b.path)}" ${b.path === desk.at ? 'aria-current="true"' : ''}><span class="what"><bdi>${esc(b.code ?? b.path)}</bdi></span><span class="note">${w.people(f.n(b.people))}</span><span class="state">${esc(b.donor?.name ?? '')}${f.sep}${esc(b.receiver?.name ?? '')}</span></a></li>`).join('')}</ul></div>${t === 'people' ? personPanel(me, w, f) : t === 'places' ? placePanel(w, f) : branchPanel(w, f)}</div></section>`;
}
const personRow = (p: Account, w: AdminWords, f: Fmt): string => `<li><a class="slip ${p.closed ? 'shut' : ''}" href="#people/${p.id}" ${p.id === desk.at ? 'aria-current="true"' : ''}><span class="what">${esc(p.name)}${p.you ? ` <span class="note">(${w.you})</span>` : ''}</span><span class="note">${esc(label(p.branch, w))}</span><span class="state">${f.s.who[p.role]}${p.closed ? `${f.sep}${w.closed}` : p.mustChange ? `${f.sep}${w.waiting}` : ''}</span></a></li>`;
const placeRow = (p: AdminPlace, w: AdminWords, f: Fmt): string => `<li><a class="slip ${p.closed ? 'shut' : ''}" href="#places/${p.id}" ${p.id === desk.at ? 'aria-current="true"' : ''}><span class="what">${esc(p.name)}</span><span class="note">${esc(label(p.branch, w))}</span><span class="state">${icon(p.kind === 'donor' ? 'store' : 'hand')}${PLACES[f.lang].types[p.type]}${f.sep}${p.closed ? PLACES[f.lang].closed : w.people(f.n(p.people))}</span></a></li>`;
const messages = (w: AdminWords): string => `${desk.error ? `<p class="error">${icon('warn')}${esc(desk.error)}</p>` : desk.note ? `<p class="ok">${icon('check')}${esc(desk.note)}</p>` : ''}${desk.secret ? `<div class="phone secret"><p>${esc(w.secret(desk.secret.login))}</p><output dir="ltr">${esc(desk.secret.password)}</output><p class="note">${w.secretHint}</p></div>` : ''}`;
const panel = (inner: string, f: Fmt): string => `<section class="picked one" id="picked"><a class="link back" href="#${desk.tab}">${WORDS[f.lang].back}</a><div class="work" id="work">${inner}</div></section>`;
function personPanel(me: Me, w: AdminWords, f: Fmt): string {
  const branches = (role: Role | '') => [...(role === 'admin' ? [[me.branch, w.area] as const] : []), ...desk.branches.map((b) => [b.path, b.code ?? b.path] as const)], roles = ROLES.map((r) => [r, f.s.who[r]] as const);
  if (desk.at === 'new') return panel(`${head(w.addPerson)}${messages(w)}<form id="person" class="stack" novalidate>${field('p-name', w.name, '', 'maxlength="80"')}${field('p-login', w.login, '', 'dir="ltr" maxlength="40" autocapitalize="none" spellcheck="false"', w.loginHint)}${select('p-role', w.role, roles, 'volunteer')}${select('p-branch', w.branch, [...branches(''), [me.branch, w.area]], desk.branches[0]?.path ?? me.branch)}${belongs('', f)}<button type="submit" class="main">${w.addPerson}</button></form>`, f);
  const p = desk.people.find((x) => x.id === desk.at);
  if (!p) return `<section class="picked none-picked"><p class="none">${desk.error ? esc(desk.error) : w.pick}</p></section>`;
  if (p.you) return panel(`${head(p.name)}${messages(w)}<p>${w.ownAccount}</p>`, f);
  const own = branches(p.role); if (!own.some(([x]) => x === p.branch)) own.unshift([p.branch, w.area]);
  return panel(`${head(p.name)}<p class="note"><bdi>${esc(p.login ?? '')}</bdi></p>${messages(w)}<form id="person" class="stack" novalidate>${field('p-name', w.name, p.name, 'maxlength="80"')}${select('p-role', w.role, roles, p.role)}${select('p-branch', w.branch, p.role === 'admin' ? own : [...own, [me.branch, w.area]], p.branch)}${belongs(p.place ?? '', f)}<button type="submit" class="main">${w.save}</button></form>
    <div class="aside-acts">${button('admin-password', w.newPassword)}${p.overview === undefined || (p.closed && !p.overview) ? '' : button(p.overview ? 'overview-take' : 'overview-give', p.overview ? w.takeOverview : w.giveOverview)}${p.closed ? button('admin-open', w.open) : desk.sure ? '' : button('admin-ask', w.close)}</div>${desk.sure ? `<div class="sure"><p>${w.closeSure}</p>${button('admin-close', w.close)}${button('admin-keep', w.keep)}</div>` : ''}`, f);
}
const requestRow = (a: AdminApplication, f: Fmt): string => { const w = JOIN[f.lang]; return `<li><a class="slip" href="#joining/${a.id}" ${a.id === desk.at ? 'aria-current="true"' : ''}><span class="what">${esc(a.name)}</span><span class="note"><bdi>${esc(a.area)}</bdi></span><span class="state">${icon(a.state === 'waiting' ? 'clock' : a.state === 'approved' ? 'check' : 'circleX')}${w.want[a.wants]}</span></a></li>`; };
/** A branch that is closed here is not in the public list, and nobody can ask to join it. */
const openAreas = (f: Fmt): string => { const w = JOIN[f.lang]; return `<section class="joining"><h2>${w.openAreas}</h2><p class="note">${w.openHint}</p><ul>${desk.branches.filter((b) => b.code).map((b) => `<li><span><bdi>${esc(b.code!)}</bdi><span class="note"> ${b.openToJoin ? w.isOpen : w.isShut}</span></span><button type="button" class="quiet" data-act="${b.openToJoin ? 'area-close' : 'area-open'}" data-arg="${esc(b.path)}" aria-label="${esc(`${b.openToJoin ? w.shut : w.open} ${b.code!}`)}">${b.openToJoin ? w.shut : w.open}</button></li>`).join('')}</ul></section>`; };
function requestPanel(w: AdminWords, f: Fmt): string {
  const j = JOIN[f.lang], a = desk.applications.find((x) => x.id === desk.at);
  if (!a) return `<section class="picked none-picked"><p class="none">${desk.error ? esc(desk.error) : desk.applications.length > 0 ? j.pick : ''}</p></section>`;
  const x = PLACES[f.lang], kind = a.wants === 'source' ? 'donor' : 'receiver', there = desk.places.filter((p) => p.kind === kind && p.branch === a.branch && !p.closed), chosen = desk.typed['a-place'] ?? '', day = (iso: string) => formatDate(localParts(iso, f.zone).date, f.lang);
  return panel(`${head(a.name)}<p class="note"><bdi>${esc(a.login ?? '')}</bdi>${f.sep}${esc(j.applied)} ${day(a.at)}</p>${messages(w)}<p>${esc(j.want[a.wants])}</p>${a.place ? `<p>${esc(j.noted(x.types[a.place.type], a.place.name, a.place.where))}</p>` : ''}
    ${a.state !== 'waiting' ? `<p>${j.decided[a.state]}</p>${a.reason ? `<p class="note">${j.reason[a.reason]}</p>` : ''}` : `${a.wants === 'volunteer' ? `<p class="${a.trained ? 'ok' : 'hold'}">${a.trained ? `${icon('check')}${j.didTrain}` : j.notTrained}</p>` : ''}
    ${a.wants === 'volunteer' && !a.trained ? '' : `<form id="request" class="stack" novalidate>${a.wants === 'volunteer' ? '' : `${select('a-place', j.onMap, [['', j.makeNew], ...there.map((p) => [p.id, p.name] as const)], '')}${chosen ? '' : placeFields(kind, { type: a.place!.type, name: a.place!.name }, w, f)}`}<button type="submit" class="main">${j.approve}</button></form>`}
    ${desk.sure ? `<div class="sure">${select('a-reason', j.why, (Object.keys(j.reason) as Refusal[]).map((r) => [r, j.reason[r]] as const), 'not_needed')}${button('request-refuse', j.refuse)}${button('admin-keep', j.keep)}</div>` : `<div class="aside-acts">${button('admin-ask', j.refuse)}</div>`}`}`, f);
}
/** Where a donor or charity person belongs. The server ignores it for the other roles, and refuses a place of another branch or side. */
const belongs = (value: string, f: Fmt): string => { const w = PLACES[f.lang]; return `<div><label class="field" for="p-place">${w.belongs}</label><select id="p-place" aria-describedby="p-place-hint">${options([['', w.onlyOne], ...desk.places.filter((p) => !p.closed || p.id === value).map((p) => [p.id, `${p.name} (${w.types[p.type]}${desk.branches.length > 1 ? `${f.sep}${label(p.branch, ADMIN[f.lang])}` : ''})`] as const)], desk.typed['p-place'] ?? value)}</select><p class="note" id="p-place-hint">${w.belongsHint}</p></div>`; };
/** What is asked about a place, here and when somebody asks to join with one. */
function placeFields(kind: AdminPlace['kind'], p: Partial<AdminPlace> | undefined, w: AdminWords, f: Fmt): string {
  const x = PLACES[f.lang], num = 'dir="ltr" inputmode="decimal" maxlength="12"', n = p?.nonprofit, types: readonly PlaceType[] = kind === 'donor' ? SOURCE_TYPES : DESTINATION_TYPES, takes = desk.typed['x-accepts']?.split(' ') ?? p?.accepts ?? [];
  const hour = (id: string, name: string, value: string, hint = '') => `<div><label class="field" for="${id}">${name}</label><input id="${id}" class="text" type="time" value="${esc(desk.typed[id] ?? value)}" ${hint ? `aria-describedby="${id}-hint"` : ''}>${hint ? `<p class="note" id="${id}-hint">${hint}</p>` : ''}</div>`;
  return `${field('x-name', w.name, p?.name ?? '', 'maxlength="120"')}${select('x-type', x.type, types.map((t) => [t, x.types[t]] as const), p?.type ?? types[0]!)}
    <div class="two-up">${field('x-lat', w.lat, String(p?.lat ?? ''), num)}${field('x-lng', w.lng, String(p?.lng ?? ''), num)}</div><p class="note">${w.mapHint}</p>
    ${kind === 'receiver' ? `<fieldset class="takes"><legend>${x.accepts}</legend><p class="note">${x.acceptsHint}</p>${FOOD_KINDS.map((k) => `<label class="tick"><input type="checkbox" name="x-accepts" value="${k}" ${takes.includes(k) ? 'checked' : ''}><span>${SITE[f.lang].kind[k]}</span></label>`).join('')}</fieldset>
      <div class="two-up">${hour('x-opens', x.opens, p?.opens ?? '', x.opensHint)}${hour('x-closes', w.closes, p?.closes ?? '20:00')}</div>${select('x-nonprofit', w.nonprofit, [['', w.unknown], ['true', f.s.yes], ['false', f.s.no]], n === null || n === undefined ? '' : String(n))}` : ''}`;
}
function placePanel(w: AdminWords, f: Fmt): string {
  const x = PLACES[f.lang], fresh = desk.at === 'new', p = desk.places.find((y) => y.id === desk.at);
  if (!fresh && !p) return `<section class="picked none-picked"><p class="none">${w.pick}</p></section>`;
  const kind = p?.kind ?? (desk.typed['x-kind'] === 'receiver' ? 'receiver' : 'donor');
  return panel(`${head(fresh ? x.add : p!.name)}${p ? `<p class="note">${esc(label(p.branch, w))}${f.sep}${x.sides[p.kind]}</p>` : ''}${messages(w)}<form id="place" class="stack" novalidate>
    ${fresh ? `${select('x-kind', x.side, [['donor', x.sides.donor], ['receiver', x.sides.receiver]], kind)}${select('x-branch', w.branch, desk.branches.map((b) => [b.path, b.code ?? b.path] as const), desk.branches[0]?.path ?? '')}` : ''}
    ${placeFields(kind, p, w, f)}
    <button type="submit" class="main">${fresh ? x.add : w.save}</button></form>
    ${p ? `<div class="aside-acts">${p.closed ? button('place-open', x.open) : desk.sure ? '' : button('admin-ask', x.close)}</div>${desk.sure ? `<div class="sure"><p>${x.closeSure}</p>${button('place-close', x.close)}${button('admin-keep', x.keep)}</div>` : ''}` : ''}`, f);
}
function branchPanel(w: AdminWords, f: Fmt): string {
  const fresh = desk.at === 'new', b = desk.branches.find((x) => x.path === desk.at);
  if (!fresh && !b) return `<section class="picked none-picked"><p class="none">${w.pick}</p></section>`;
  const num = 'dir="ltr" inputmode="decimal" maxlength="12"', d = b?.donor, r = b?.receiver, n = r?.nonprofit;
  return panel(`${head(fresh ? w.addBranch : b!.code ?? b!.path)}${messages(w)}<form id="branch" class="stack" novalidate>${fresh ? field('b-code', w.code, '', 'dir="ltr" maxlength="40" autocapitalize="none" spellcheck="false"', w.codeHint) : ''}
    <fieldset><legend>${w.bakery}</legend>${field('d-name', w.name, d?.name ?? '', 'maxlength="120"')}<div class="two-up">${field('d-lat', w.lat, String(d?.lat ?? ''), num)}${field('d-lng', w.lng, String(d?.lng ?? ''), num)}</div></fieldset>
    <fieldset><legend>${w.charity}</legend>${field('r-name', w.name, r?.name ?? '', 'maxlength="120"')}<div class="two-up">${field('r-lat', w.lat, String(r?.lat ?? ''), num)}${field('r-lng', w.lng, String(r?.lng ?? ''), num)}</div><p class="note">${w.mapHint}</p>
      <div class="two-up"><div><label class="field" for="r-closes">${w.closes}</label><input id="r-closes" class="text" type="time" value="${esc(desk.typed['r-closes'] ?? r?.closes ?? '20:00')}"></div>${select('r-nonprofit', w.nonprofit, [['', w.unknown], ['true', f.s.yes], ['false', f.s.no]], n === null || n === undefined ? '' : String(n))}</div></fieldset>
    <button type="submit" class="main">${fresh ? w.addBranch : w.save}</button></form>`, f);
}
function changes(w: AdminWords, f: Fmt): string {
  if (desk.log.length === 0) return `<p class="none">${w.emptyLog}</p>`;
  const name = (id: unknown) => (desk.people.find((p) => p.id === id) ?? desk.applications.find((a) => a.id === id))?.name, say = (k: string, v: unknown) => (k === 'role' ? (v === 'applicant' ? JOIN[f.lang].applicant : f.s.who[v as Role]) ?? String(v) : k === 'org_path' ? label(String(v), w) : k === 'place_id' ? desk.places.find((p) => p.id === v)?.name ?? w.unknown : k === 'place_type' ? PLACES[f.lang].types[v as PlaceType] ?? w.unknown : k === 'closed_at' ? (v ? PLACES[f.lang].closed : PLACES[f.lang].isOpen) : String(v ?? '').slice(0, 5));
  return `<div class="scroll" tabindex="0" role="region" aria-label="${w.title.changes}"><table class="log-table"><thead><tr><th scope="col">${w.when}</th><th scope="col">${w.who}</th><th scope="col">${w.what}</th><th scope="col">${w.whom}</th></tr></thead><tbody>${desk.log.map((e) => {
    const d = e.delta, moved = Object.entries((d['changed'] ?? {}) as Record<string, [unknown, unknown]>).map(([k, [a, b]]) => w.fromTo(say(k, a), say(k, b)));
    return `<tr><td><time>${esc(formatDate(localParts(e.at, f.zone).date, f.lang))}${f.sep}${f.time(e.at)}</time></td><td>${esc(name(e.actorId) ?? '')}</td><td>${w.actions[e.action] ?? esc(e.action)}</td><td>${esc(d['person'] ? name(d['person']) ?? '' : label(String(d['branch'] ?? ''), w))}${moved.length > 0 ? `<span class="note">${esc(moved.join(f.sep))}</span>` : ''}</td></tr>`; }).join('')}</tbody></table></div>`;
}

const val = (id: string) => (document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null)?.value ?? '';
/** What stands in the form now, so that a new drawing keeps it. */
const typedNow = (): Record<string, string> => ({ ...Object.fromEntries([...document.querySelectorAll<HTMLInputElement>('.stack :is(input:not([type="checkbox"]), select)')].map((x) => [x.id, x.value])), ...(document.querySelector('[name="x-accepts"]') ? { 'x-accepts': [...document.querySelectorAll<HTMLInputElement>('[name="x-accepts"]:checked')].map((x) => x.value).join(' ') } : {}) });
/** The two sides are asked different things, so the form is drawn again when the side changes. */
export const reshapesAdmin = (id: string): boolean => { if (id !== 'x-kind' && id !== 'a-place') return false; const kept = id === 'a-place' ? desk.typed : {}; desk.typed = { ...kept, ...typedNow() }; if (id === 'x-kind') delete desk.typed['x-type']; return true; };
/** Runs one change, reads the lists again, and says what happened. */
async function change(lang: Lang, work: () => Promise<void>): Promise<void> {
  const w = ADMIN[lang]; Object.assign(desk, { error: null, note: null, secret: null, sure: false, typed: {} });
  const typed = typedNow();
  try { await work(); [desk.people, desk.places, desk.branches, desk.applications] = await Promise.all([api.people(), api.places(), api.branches(), api.applications()]); }
  catch (e) { if (!(e instanceof ApiError) || e.status === 401) throw e; desk.error = w.errors[e.code] ?? w.errors['other']!; desk.typed = typed; }
}
export const ADMIN_ACTS: Record<string, (lang: Lang, arg: string) => Promise<void> | void> = {
  'admin-new': () => { Object.assign(desk, { at: 'new', secret: null, error: null, note: null, sure: false, typed: {} }); },
  'admin-ask': () => { desk.typed = typedNow(); desk.sure = true; }, 'admin-keep': () => { desk.typed = typedNow(); desk.sure = false; },
  'admin-close': (l) => change(l, async () => { await api.changePerson(desk.at!, { closed: true }); }), 'admin-open': (l) => change(l, async () => { await api.changePerson(desk.at!, { closed: false }); }),
  'overview-give': (l) => change(l, () => api.setOverview(desk.at!, true).then(() => {})), 'overview-take': (l) => change(l, () => api.setOverview(desk.at!, false).then(() => {})),
  'area-open': (l, path) => change(l, () => api.setJoining(path, true).then(() => {})), 'area-close': (l, path) => change(l, () => api.setJoining(path, false).then(() => {})),
  'request-refuse': (l) => { const reason = val('a-reason') as Refusal; return change(l, () => api.decide(desk.at!, { decision: 'refuse', reason }).then(() => {})); },
  'place-close': (l) => change(l, () => shut(true)), 'place-open': (l) => change(l, () => shut(false)),
  'admin-password': (l) => change(l, async () => { const p = desk.people.find((x) => x.id === desk.at)!; desk.secret = { login: p.login ?? '', password: await api.newPassword(p.id) }; }),
};
const shut = async (closed: boolean): Promise<void> => { const { id, people: _a, kind: _b, branch: _c, ...p } = desk.places.find((x) => x.id === desk.at)!; await api.changePlace(id, { ...p, closed }); };
/** The place that stands in the form. */
function placeNow(takes: boolean): PlaceBody {
  const n = val('x-nonprofit'), num = (id: string) => (val(id).trim() === '' ? NaN : Number(val(id)));
  return { type: val('x-type') as PlaceType, name: val('x-name'), lat: num('x-lat'), lng: num('x-lng'), accepts: [...document.querySelectorAll<HTMLInputElement>('[name="x-accepts"]:checked')].map((x) => x.value as FoodKind), opens: takes ? val('x-opens').slice(0, 5) || null : null, closes: takes ? val('x-closes').slice(0, 5) || null : null, nonprofit: takes && n !== '' ? n === 'true' : null };
}
export async function submitted(form: string, lang: Lang): Promise<void> {
  const w = ADMIN[lang];
  if (form === 'person') return change(lang, async () => {
    const p = { name: val('p-name'), role: val('p-role') as Role, branch: val('p-branch'), ...(val('p-place') ? { place: val('p-place') } : {}) };
    if (desk.at === 'new') { const login = val('p-login').trim().toLowerCase(), made = await api.addPerson({ ...p, login }); desk.at = made.id; desk.secret = { login, password: made.password }; }
    else { await api.changePerson(desk.at!, p); desk.note = w.saved; }
  });
  if (form === 'request') return change(lang, async () => {
    const a = desk.applications.find((x) => x.id === desk.at)!, placeId = val('a-place');
    await api.decide(a.id, { decision: 'approve', ...(a.wants === 'volunteer' ? {} : placeId ? { placeId } : { place: placeNow(a.wants === 'destination') }) });
  });
  if (form === 'place') return change(lang, async () => {
    const old = desk.places.find((x) => x.id === desk.at), kind = old?.kind ?? (val('x-kind') as AdminPlace['kind']), p = placeNow(kind === 'receiver');
    if (old) await api.changePlace(old.id, { ...p, closed: old.closed }); else desk.at = await api.addPlace({ ...p, kind, branch: val('x-branch') });
    desk.note = w.saved;
  });
  const side = (x: 'd' | 'r') => ({ name: val(`${x}-name`), lat: val(`${x}-lat`).trim() === '' ? NaN : Number(val(`${x}-lat`)), lng: val(`${x}-lng`).trim() === '' ? NaN : Number(val(`${x}-lng`)) }), n = val('r-nonprofit');
  return change(lang, async () => {
    const b = { donor: side('d'), receiver: { ...side('r'), closes: val('r-closes').slice(0, 5), nonprofit: n === '' ? null : n === 'true' } };
    if (desk.at === 'new') desk.at = await api.addBranch({ ...b, code: val('b-code').trim().toLowerCase() }); else await api.changeBranch(desk.at!, b);
    desk.note = w.saved;
  });
}
