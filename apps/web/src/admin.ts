import { formatDate, localParts, type Lang, type Role } from '@frd/domain';
import { button, esc, Fmt, icon, options, STRINGS } from '@frd/ui';
import { ADMIN, type AdminWords, type Tab } from './admin-words.ts';
import { WORDS } from './words.ts';
import { api, ApiError, type Account, type AdminEntry, type Branch, type Me } from './api.ts';

export const TABS: readonly Tab[] = ['offers', 'people', 'branches', 'changes'];
const ROLES: readonly Role[] = ['donor', 'dispatcher', 'charity', 'volunteer', 'admin'];
/** `secret` is a password that was just made. It is shown until the admin moves on, and is kept nowhere. */
export interface Desk { tab: Tab; people: Account[]; branches: Branch[]; log: AdminEntry[]; at: string | null; secret: { login: string; password: string } | null; error: string | null; note: string | null; sure: boolean; typed: Record<string, string> }
export const desk: Desk = { tab: 'offers', people: [], branches: [], log: [], at: null, secret: null, error: null, note: null, sure: false, typed: {} };


export const tabs = (lang: Lang): string => `<nav class="tabs" aria-label="${STRINGS[lang].who.admin}">${TABS.map((t) => `<a href="#${t === 'offers' ? '' : t}" ${t === desk.tab ? 'aria-current="page"' : ''}>${ADMIN[lang].tabs[t]}</a>`).join('')}</nav>`;
export async function load(tab: Tab): Promise<void> {
  Object.assign(desk, { tab, at: null, secret: null, error: null, note: null, sure: false, typed: {} });
  if (tab === 'offers') return;
  [desk.people, desk.branches, desk.log] = await Promise.all([api.people(), api.branches(), tab === 'changes' ? api.changes() : desk.log]);
}
const label = (path: string, w: AdminWords): string => desk.branches.find((b) => b.path === path)?.code ?? w.area;
const field = (id: string, name: string, value: string, more = '', hint = ''): string => `<div><label class="field" for="${id}">${name}</label><input id="${id}" class="text" autocomplete="off" value="${esc(desk.typed[id] ?? value)}" ${more} ${hint ? `aria-describedby="${id}-hint"` : ''}>${hint ? `<p class="note" id="${id}-hint">${hint}</p>` : ''}</div>`;
const select = (id: string, name: string, xs: readonly (readonly [string, string])[], value: string): string => `<div><label class="field" for="${id}">${name}</label><select id="${id}">${options(xs, desk.typed[id] ?? value)}</select></div>`;
const head = (t: string): string => `<h2 id="work-h" tabindex="-1">${esc(t)}</h2>`;

export function page(lang: Lang, me: Me): string {
  const w = ADMIN[lang], t = desk.tab as 'people' | 'branches' | 'changes', f = new Fmt({ lang, run: { place: { key: me.country as 'GB', timeZone: me.place.timeZone } } });
  const top = `${tabs(lang)}<h1>${w.title[t]}</h1><p class="lead">${w.lead[t]}</p>`;
  if (t === 'changes') return `<section class="app">${top}${changes(w, f)}</section>`;
  return `<section class="app manage">${top}<div class="split-view"><div class="lists">${button('admin-new', t === 'people' ? w.addPerson : w.addBranch, 'main')}<ul>${t === 'people' ? desk.people.map((p) => personRow(p, w, f)).join('') : desk.branches.map((b) => `<li><a class="slip" href="#branches/${esc(b.path)}" ${b.path === desk.at ? 'aria-current="true"' : ''}><span class="what"><bdi>${esc(b.code ?? b.path)}</bdi></span><span class="note">${w.people(f.n(b.people))}</span><span class="state">${esc(b.donor?.name ?? '')}${f.sep}${esc(b.receiver?.name ?? '')}</span></a></li>`).join('')}</ul></div>${t === 'people' ? personPanel(me, w, f) : branchPanel(w, f)}</div></section>`;
}
const personRow = (p: Account, w: AdminWords, f: Fmt): string => `<li><a class="slip ${p.closed ? 'shut' : ''}" href="#people/${p.id}" ${p.id === desk.at ? 'aria-current="true"' : ''}><span class="what">${esc(p.name)}${p.you ? ` <span class="note">(${w.you})</span>` : ''}</span><span class="note">${esc(label(p.branch, w))}</span><span class="state">${f.s.who[p.role]}${p.closed ? `${f.sep}${w.closed}` : p.mustChange ? `${f.sep}${w.waiting}` : ''}</span></a></li>`;
const messages = (w: AdminWords): string => `${desk.error ? `<p class="error">${icon('warn')}${esc(desk.error)}</p>` : desk.note ? `<p class="ok">${icon('check')}${esc(desk.note)}</p>` : ''}${desk.secret ? `<div class="phone secret"><p>${esc(w.secret(desk.secret.login))}</p><output dir="ltr">${esc(desk.secret.password)}</output><p class="note">${w.secretHint}</p></div>` : ''}`;
const panel = (inner: string, f: Fmt): string => `<section class="picked one" id="picked"><a class="link back" href="#${desk.tab}">${WORDS[f.lang].back}</a><div class="work" id="work">${inner}</div></section>`;
function personPanel(me: Me, w: AdminWords, f: Fmt): string {
  const branches = (role: Role | '') => [...(role === 'admin' ? [[me.branch, w.area] as const] : []), ...desk.branches.map((b) => [b.path, b.code ?? b.path] as const)], roles = ROLES.map((r) => [r, f.s.who[r]] as const);
  if (desk.at === 'new') return panel(`${head(w.addPerson)}${messages(w)}<form id="person" class="stack" novalidate>${field('p-name', w.name, '', 'maxlength="80"')}${field('p-login', w.login, '', 'dir="ltr" maxlength="40" autocapitalize="none" spellcheck="false"', w.loginHint)}${select('p-role', w.role, roles, 'volunteer')}${select('p-branch', w.branch, [...branches(''), [me.branch, w.area]], desk.branches[0]?.path ?? me.branch)}<button type="submit" class="main">${w.addPerson}</button></form>`, f);
  const p = desk.people.find((x) => x.id === desk.at);
  if (!p) return `<section class="picked none-picked"><p class="none">${desk.error ? esc(desk.error) : w.pick}</p></section>`;
  if (p.you) return panel(`${head(p.name)}${messages(w)}<p>${w.ownAccount}</p>`, f);
  const own = branches(p.role); if (!own.some(([x]) => x === p.branch)) own.unshift([p.branch, w.area]);
  return panel(`${head(p.name)}<p class="note"><bdi>${esc(p.login ?? '')}</bdi></p>${messages(w)}<form id="person" class="stack" novalidate>${field('p-name', w.name, p.name, 'maxlength="80"')}${select('p-role', w.role, roles, p.role)}${select('p-branch', w.branch, p.role === 'admin' ? own : [...own, [me.branch, w.area]], p.branch)}<button type="submit" class="main">${w.save}</button></form>
    <div class="aside-acts">${button('admin-password', w.newPassword)}${p.closed ? button('admin-open', w.open) : desk.sure ? '' : button('admin-ask', w.close)}</div>${desk.sure ? `<div class="sure"><p>${w.closeSure}</p>${button('admin-close', w.close)}${button('admin-keep', w.keep)}</div>` : ''}`, f);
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
  const name = (id: unknown) => desk.people.find((p) => p.id === id)?.name, say = (k: string, v: unknown) => (k === 'role' ? f.s.who[v as Role] ?? String(v) : k === 'org_path' ? label(String(v), w) : String(v ?? '').slice(0, 5));
  return `<div class="scroll" tabindex="0" role="region" aria-label="${w.title.changes}"><table class="log-table"><thead><tr><th scope="col">${w.when}</th><th scope="col">${w.who}</th><th scope="col">${w.what}</th><th scope="col">${w.whom}</th></tr></thead><tbody>${desk.log.map((e) => {
    const d = e.delta, moved = Object.entries((d['changed'] ?? {}) as Record<string, [unknown, unknown]>).map(([k, [a, b]]) => w.fromTo(say(k, a), say(k, b)));
    return `<tr><td><time>${esc(formatDate(localParts(e.at, f.zone).date, f.lang))}${f.sep}${f.time(e.at)}</time></td><td>${esc(name(e.actorId) ?? '')}</td><td>${w.actions[e.action] ?? esc(e.action)}</td><td>${esc(d['person'] ? name(d['person']) ?? '' : label(String(d['branch'] ?? ''), w))}${moved.length > 0 ? `<span class="note">${esc(moved.join(f.sep))}</span>` : ''}</td></tr>`; }).join('')}</tbody></table></div>`;
}

const val = (id: string) => (document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null)?.value ?? '';
/** Runs one change, reads the lists again, and says what happened. */
async function change(lang: Lang, work: () => Promise<void>): Promise<void> {
  const w = ADMIN[lang]; Object.assign(desk, { error: null, note: null, secret: null, sure: false, typed: {} });
  const typed = Object.fromEntries([...document.querySelectorAll<HTMLInputElement>('.stack :is(input, select)')].map((x) => [x.id, x.value]));
  try { await work(); [desk.people, desk.branches] = await Promise.all([api.people(), api.branches()]); }
  catch (e) { if (!(e instanceof ApiError) || e.status === 401) throw e; desk.error = w.errors[e.code] ?? w.errors['other']!; desk.typed = typed; }
}
export const ADMIN_ACTS: Record<string, (lang: Lang) => Promise<void> | void> = {
  'admin-new': () => { Object.assign(desk, { at: 'new', secret: null, error: null, note: null, sure: false, typed: {} }); },
  'admin-ask': () => { desk.sure = true; }, 'admin-keep': () => { desk.sure = false; },
  'admin-close': (l) => change(l, async () => { await api.changePerson(desk.at!, { closed: true }); }), 'admin-open': (l) => change(l, async () => { await api.changePerson(desk.at!, { closed: false }); }),
  'admin-password': (l) => change(l, async () => { const p = desk.people.find((x) => x.id === desk.at)!; desk.secret = { login: p.login ?? '', password: await api.newPassword(p.id) }; }),
};
export async function submitted(form: string, lang: Lang): Promise<void> {
  const w = ADMIN[lang];
  if (form === 'person') return change(lang, async () => {
    const p = { name: val('p-name'), role: val('p-role') as Role, branch: val('p-branch') };
    if (desk.at === 'new') { const login = val('p-login').trim().toLowerCase(), made = await api.addPerson({ ...p, login }); desk.at = made.id; desk.secret = { login, password: made.password }; }
    else { await api.changePerson(desk.at!, p); desk.note = w.saved; }
  });
  const side = (x: 'd' | 'r') => ({ name: val(`${x}-name`), lat: val(`${x}-lat`).trim() === '' ? NaN : Number(val(`${x}-lat`)), lng: val(`${x}-lng`).trim() === '' ? NaN : Number(val(`${x}-lng`)) }), n = val('r-nonprofit');
  return change(lang, async () => {
    const b = { donor: side('d'), receiver: { ...side('r'), closes: val('r-closes').slice(0, 5), nonprofit: n === '' ? null : n === 'true' } };
    if (desk.at === 'new') desk.at = await api.addBranch({ ...b, code: val('b-code').trim().toLowerCase() }); else await api.changeBranch(desk.at!, b);
    desk.note = w.saved;
  });
}
