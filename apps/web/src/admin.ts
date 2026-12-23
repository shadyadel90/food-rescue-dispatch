import { formatDate, localParts, type Lang, type Role } from '@frd/domain';
import { button, esc, Fmt, icon, options, STRINGS } from '@frd/ui';
import { WORDS } from './words.ts';
import { api, ApiError, type Account, type AdminEntry, type Branch, type Me } from './api.ts';

export type Tab = 'offers' | 'people' | 'branches' | 'changes';
export const TABS: readonly Tab[] = ['offers', 'people', 'branches', 'changes'];
const ROLES: readonly Role[] = ['donor', 'dispatcher', 'charity', 'volunteer', 'admin'];
/** `secret` is a password that was just made. It is shown until the admin moves on, and is kept nowhere. */
export interface Desk { tab: Tab; people: Account[]; branches: Branch[]; log: AdminEntry[]; at: string | null; secret: { login: string; password: string } | null; error: string | null; note: string | null; sure: boolean; typed: Record<string, string> }
export const desk: Desk = { tab: 'offers', people: [], branches: [], log: [], at: null, secret: null, error: null, note: null, sure: false, typed: {} };

interface AdminWords {
  tabs: Record<Tab, string>; title: Record<'people' | 'branches' | 'changes', string>; lead: Record<'people' | 'branches' | 'changes', string>; addPerson: string; addBranch: string; none: string; pick: string;
  name: string; login: string; loginHint: string; role: string; branch: string; area: string; save: string; saved: string; closed: string; you: string; ownAccount: string;
  newPassword: string; close: string; open: string; closeSure: string; keep: string; secret: (login: string) => string; secretHint: string; waiting: string;
  code: string; codeHint: string; bakery: string; charity: string; lat: string; lng: string; mapHint: string; closes: string; nonprofit: string; unknown: string; people: (n: string) => string;
  when: string; who: string; what: string; whom: string; actions: Record<string, string>; fromTo: (a: string, b: string) => string; emptyLog: string; errors: Record<string, string>;
}
const en: AdminWords = {
  tabs: { offers: 'Offers', people: 'People', branches: 'Branches', changes: 'Changes' }, title: { people: 'People', branches: 'Branches', changes: 'Changes by admins' },
  lead: { people: 'Everyone who can sign in to the branches you manage.', branches: 'Each branch has one bakery and one charity.', changes: 'The last 50, newest first. Nobody can edit this list.' }, addPerson: 'Add a person', addBranch: 'Add a branch', none: 'Nothing here yet.', pick: 'Choose one from the list, or add a new one.',
  name: 'Name', login: 'Login', loginHint: 'Letters, digits, dots and dashes. It cannot be changed here later.', role: 'Role', branch: 'Branch', area: 'All branches of this area', save: 'Save', saved: 'Saved.', closed: 'closed', you: 'you', ownAccount: 'This is your own account. Another admin has to change its role or close it.',
  newPassword: 'Make a new password', close: 'Close the account', open: 'Open the account again', closeSure: 'Close it? The person is signed out at once and cannot sign in.', keep: 'Leave it open', secret: (l) => `Password for ${l}`, secretHint: 'It is shown only now. Give it to the person yourself. They choose their own when they sign in.', waiting: 'has not chosen a password yet',
  code: 'Short name', codeHint: 'People type it to sign in. Small letters, digits and dashes, such as east-end.', bakery: 'Bakery', charity: 'Charity', lat: 'Latitude', lng: 'Longitude', mapHint: 'Copy both numbers from a map. They set the distance and the arrival time.', closes: 'Closes at', nonprofit: 'Registered as a nonprofit', unknown: 'Not known', people: (n) => `People: ${n}`,
  when: 'When', who: 'Admin', what: 'What', whom: 'About', actions: { person_added: 'Added a person', person_changed: 'Changed a person', password_set: 'Set a password', account_closed: 'Closed an account', account_opened: 'Opened an account', person_removed: 'Removed personal details', branch_added: 'Added a branch', party_added: 'Added a bakery or charity', party_changed: 'Changed a bakery or charity' }, fromTo: (a, b) => `${a} to ${b}`, emptyLog: 'No admin has changed anything yet.',
  errors: { login_taken: 'Someone already has this login. Choose another.', branch_taken: 'A branch already has this short name. Choose another.', outside_your_area: 'That is outside the area you manage.', own_account: 'You cannot change your own role or close your own account.', last_admin: 'This is the last admin here. Make someone else an admin first.', not_valid: 'Something is missing or not in the right form. Check each box.', not_found: 'This is no longer in your list.', offline: 'This needs a connection.', other: 'That did not work. Nothing was changed.' },
};
const ar: AdminWords = {
  tabs: { offers: 'العروض', people: 'الأشخاص', branches: 'الفروع', changes: 'التغييرات' }, title: { people: 'الأشخاص', branches: 'الفروع', changes: 'ما غيّره المشرفون' },
  lead: { people: 'كل من يستطيع الدخول إلى الفروع التي تديرها.', branches: 'لكل فرع فرن واحد وجمعية واحدة.', changes: 'آخر ٥٠ تغييرًا، والأحدث أولًا. لا يستطيع أحد تعديل هذه القائمة.' }, addPerson: 'أضف شخصًا', addBranch: 'أضف فرعًا', none: 'لا شيء هنا بعد.', pick: 'اختر من القائمة أو أضف جديدًا.',
  name: 'الاسم', login: 'اسم الدخول', loginHint: 'حروف إنجليزية وأرقام ونقاط وشرطات. لا يمكن تغييره هنا بعد ذلك.', role: 'الدور', branch: 'الفرع', area: 'كل فروع هذه المنطقة', save: 'احفظ', saved: 'تم الحفظ.', closed: 'مغلق', you: 'أنت', ownAccount: 'هذا حسابك. يغيّر دوره أو يغلقه مشرف آخر.',
  newPassword: 'أنشئ كلمة مرور جديدة', close: 'أغلق الحساب', open: 'افتح الحساب من جديد', closeSure: 'هل تغلقه؟ يخرج الشخص فورًا ولا يستطيع الدخول.', keep: 'اتركه مفتوحًا', secret: (l) => `كلمة المرور لحساب ${l}`, secretHint: 'تظهر الآن فقط. سلّمها للشخص بنفسك، ويختار هو كلمة مرور خاصة به عند الدخول.', waiting: 'لم يختر كلمة مرور بعد',
  code: 'الاسم المختصر', codeHint: 'يكتبه الناس عند الدخول. حروف إنجليزية صغيرة وأرقام وشرطات، مثل east-end.', bakery: 'الفرن', charity: 'الجمعية', lat: 'خط العرض', lng: 'خط الطول', mapHint: 'انسخ الرقمين من الخريطة. منهما تُحسب المسافة ووقت الوصول.', closes: 'تغلق الساعة', nonprofit: 'مسجلة كجهة غير ربحية', unknown: 'غير معروف', people: (n) => `الأشخاص: ${n}`,
  when: 'الوقت', who: 'المشرف', what: 'التغيير', whom: 'يخص', actions: { person_added: 'أضاف شخصًا', person_changed: 'غيّر بيانات شخص', password_set: 'وضع كلمة مرور', account_closed: 'أغلق حسابًا', account_opened: 'فتح حسابًا', person_removed: 'أزال البيانات الشخصية', branch_added: 'أضاف فرعًا', party_added: 'أضاف فرنًا أو جمعية', party_changed: 'غيّر بيانات فرن أو جمعية' }, fromTo: (a, b) => `من ${a} إلى ${b}`, emptyLog: 'لم يغيّر أي مشرف شيئًا بعد.',
  errors: { login_taken: 'اسم الدخول هذا مستخدم. اختر غيره.', branch_taken: 'هذا الاسم المختصر مستخدم لفرع آخر. اختر غيره.', outside_your_area: 'هذا خارج المنطقة التي تديرها.', own_account: 'لا يمكنك تغيير دورك ولا إغلاق حسابك.', last_admin: 'هذا آخر مشرف هنا. اجعل شخصًا آخر مشرفًا أولًا.', not_valid: 'هناك خانة ناقصة أو غير صحيحة. راجع كل خانة.', not_found: 'هذا لم يعد في قائمتك.', offline: 'هذه الخطوة تحتاج إلى اتصال.', other: 'لم ينجح ذلك، ولم يتغير شيء.' },
};
export const ADMIN: Record<Lang, AdminWords> = { en, ar };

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
