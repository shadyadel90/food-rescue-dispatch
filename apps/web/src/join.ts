import { CARD_IDS, DESTINATION_TYPES, formatDate, SOURCE_TYPES, type CardId, type Lang, type PlaceType, type Training } from '@frd/domain';
import { button, esc, icon, options } from '@frd/ui';
import { api, ApiError, session, type Application, type Area, type Wants } from './api.ts';
import { JOIN } from './join-words.ts';
import { PLACES } from './place-words.ts';
import { PRACTICE } from './practice-words.ts';

/** Asking to join, and the training. An applicant has no part in the rest of the app, so what they see is kept here and not in the state of the app. */
interface Join { form: boolean; areas: Area[] | null; typed: Record<string, string>; error: string | null; mine: Application | null; step: 'none' | 'cards' | 'quiz'; training: Training | null; passed: boolean; answers: Partial<Record<CardId, number>>; wrong: CardId[]; busy: boolean; /** The applicant asked to join a practice area. */ practice: boolean }
const EMPTY = (): Join => ({ form: false, areas: null, typed: {}, error: null, mine: null, step: 'none', training: null, passed: false, answers: {}, wrong: [], busy: false, practice: false });
export const join: Join = EMPTY();
/** The area that stands in the form is a practice area. */
export const practiceChosen = (): boolean => (join.areas ?? []).find((a, i) => a.code === (join.typed['j-area'] ?? '') || (!join.typed['j-area'] && i === 0))?.practice === true;
export const resetJoin = (): void => { Object.assign(join, EMPTY()); };

const WANTS: readonly Wants[] = ['volunteer', 'source', 'destination'];
const wanted = (): Wants => (WANTS.includes(join.typed['j-wants'] as Wants) ? (join.typed['j-wants'] as Wants) : 'volunteer');
const typesFor = (w: Wants): readonly PlaceType[] => (w === 'source' ? SOURCE_TYPES : DESTINATION_TYPES);
const title = (t: string) => `<h1 id="work-h" tabindex="-1">${esc(t)}</h1>`;
const oops = (lang: Lang) => (join.error ? `<p class="error" id="join-error">${icon('warn')}${esc(JOIN[lang].errors[join.error] ?? JOIN[lang].errors['other']!)}</p>` : '');
const country = (cc: string, lang: Lang) => new Intl.DisplayNames([lang], { type: 'region' }).of(cc) ?? cc;
const radio = (name: string, value: string, on: boolean, text: string) => `<label class="tick"><input type="radio" id="${name}-${value}" name="${name}" value="${value}" ${on ? 'checked' : ''}><span>${esc(text)}</span></label>`;

export function joinForm(lang: Lang): string {
  const w = JOIN[lang], p = PLACES[lang], wants = wanted(), t = join.typed, back = button('join-stop', w.back);
  const field = (id: string, name: string, more: string, hint = '') => `<div><label class="field" for="${id}">${name}</label><input id="${id}" class="text" value="${esc(t[id] ?? '')}" ${more} ${hint ? `aria-describedby="${id}-hint"` : ''}>${hint ? `<p class="note" id="${id}-hint">${hint}</p>` : ''}</div>`;
  if (join.areas?.length === 0) return `<section class="sign">${title(w.title)}<p>${w.none}</p>${back}</section>`;
  if (!join.areas) return `<section class="sign">${title(w.title)}${oops(lang)}${join.error ? button('join', w.again) : ''}${back}</section>`;
  return `<form class="sign" id="join" novalidate>${title(w.title)}<p>${w.lead}</p>${oops(lang)}
    <fieldset class="takes"><legend>${w.wants}</legend>${WANTS.map((x) => radio('j-wants', x, x === wants, w.want[x])).join('')}</fieldset>
    <div><label class="field" for="j-area">${w.area}</label><select id="j-area" aria-describedby="j-area-hint">${options(join.areas.map((a) => [a.code, `${a.code} (${country(a.country, lang)}${a.practice ? `, ${PRACTICE[lang].area}` : ''})`] as const), t['j-area'] ?? join.areas[0]!.code)}</select><p class="note" id="j-area-hint">${w.areaHint}</p></div>
    ${wants === 'volunteer' ? '' : `<div><label class="field" for="j-type">${w.placeType}</label><select id="j-type">${options(typesFor(wants).map((x) => [x, p.types[x]] as const), t['j-type'] ?? '')}</select></div>${field('j-place', w.placeName, 'maxlength="120" autocomplete="organization"')}${field('j-where', w.where, 'maxlength="200" autocomplete="off"', w.whereHint)}`}
    ${field('j-name', w.name, 'maxlength="80" autocomplete="name"')}
    ${field('j-login', w.login, 'dir="ltr" maxlength="40" autocomplete="username" autocapitalize="none" spellcheck="false"', w.loginHint)}
    <div><label class="field" for="j-password">${w.password}</label><input id="j-password" class="text" dir="ltr" type="password" maxlength="200" autocomplete="new-password" aria-describedby="j-password-hint"><p class="note" id="j-password-hint">${w.passwordHint}</p></div>
    <p class="note">${w.noMail}</p><button type="submit" class="main" ${join.busy ? 'disabled' : ''}>${w.send}</button>${back}</form>`;
}
/** The applicant's own page. */
export function minePage(lang: Lang): string {
  if (join.step !== 'none') return trainingPage(lang);
  const w = JOIN[lang], a = join.mine!;
  return `<section class="sign mine">${title(w.mine)}<p>${esc(w.asked(w.want[a.wants], a.area, formatDate(a.at.slice(0, 10), lang)))}</p>${a.place ? `<p class="note">${esc(w.noted(PLACES[lang].types[a.place.type], a.place.name, a.place.where))}</p>` : ''}${oops(lang)}
    <p class="state">${icon(a.state === 'refused' ? 'circleX' : 'clock')}<strong>${w.state[a.state === 'refused' ? 'refused' : 'waiting']}</strong></p>
    ${a.state === 'refused' ? `<p>${w.reason[a.reason ?? 'other']}</p><p class="note">${w.refusedHint}</p>` : `${a.wants !== 'volunteer' ? '' : join.passed ? `<p class="ok">${icon('check')}${w.trained}</p>` : `<p>${w.next}</p>${button('join-cards', w.read, 'main')}`}<p class="note">${w.noMail}</p>${button('join-look', w.again)}`}</section>`;
}
/** Shown to a volunteer from before, above their runs. It goes away with a pass, and holds up nothing. */
export const trainingNote = (lang: Lang): string => (join.training && !join.passed ? `<section class="compose"><p><strong>${JOIN[lang].training}</strong><span class="note"> ${JOIN[lang].trainingHint}</span></p>${button('join-cards', JOIN[lang].read)}</section>` : '');
export function trainingPage(lang: Lang): string {
  const w = JOIN[lang], t = join.training!, stop = button('join-close', join.mine ? w.mine : w.toRuns), notice = `<p class="hold">${t.notice[lang]}</p>`;
  if (join.passed) return `<section class="sign learn">${title(w.training)}<p class="ok">${icon('check')}${w.passed}</p>${notice}${stop}</section>`;
  if (join.step === 'cards') return `<section class="sign learn">${title(w.training)}${oops(lang)}${notice}<ol class="cards">${t.cards.map((c) => `<li><h2>${esc(c.title[lang])}</h2><p>${esc(c.text[lang])}</p></li>`).join('')}</ol>${button('join-quiz', w.toQuestions, 'main')}${stop}</section>`;
  return `<form class="sign learn" id="quiz" novalidate>${title(w.questions)}${oops(lang)}${t.cards.map((c) => {
    const again = join.wrong.includes(c.id);
    return `<fieldset class="takes"${again ? ` aria-describedby="again-${c.id}"` : ''}><legend>${esc(c.question[lang])}</legend>${again ? `<div class="again" id="again-${c.id}"><p class="error">${icon('warn')}${w.repeat}</p><p><strong>${esc(c.title[lang])}</strong> ${esc(c.text[lang])}</p></div>` : ''}${c.options.map((o, i) => radio(`q-${c.id}`, String(i), join.answers[c.id] === i, o[lang])).join('')}</fieldset>`; }).join('')}
    <button type="submit" class="main" ${join.busy ? 'disabled' : ''}>${w.check}</button>${button('join-cards', w.toCards)}${stop}</form>`;
}

/** Runs one request. A session that ended is for the caller to handle. */
async function attempt(work: () => Promise<void>): Promise<void> {
  join.error = null; join.busy = true;
  try { await work(); } catch (e) { if (!(e instanceof ApiError) || (e.status === 401 && session.get())) throw e; join.error = e.code; } finally { join.busy = false; }
}
export const loadTraining = async (): Promise<void> => { const t = await api.training(); join.training = t.training; join.passed = t.passed; };
/** What an applicant sees after signing in. */
export async function openMine(): Promise<void> { join.form = false; join.mine = await api.application(); if (join.mine.wants === 'volunteer') await loadTraining(); }
export const JOIN_ACTS: Record<string, () => Promise<void> | void> = {
  join: () => attempt(async () => { join.form = true; join.areas = await api.areas(); }), 'join-stop': resetJoin, 'join-look': () => attempt(openMine),
  'join-cards': () => { Object.assign(join, { step: 'cards', error: null }); }, 'join-quiz': () => { Object.assign(join, { step: 'quiz', error: null }); }, 'join-close': () => { Object.assign(join, { step: 'none', error: null, wrong: [] }); },
};
/** Keeps what somebody types, so that the other language or an error loses nothing. The password is not kept. True when the form has to be drawn again. */
export function typedInJoin(el: HTMLInputElement): boolean {
  if (el.name.startsWith('q-')) { join.answers[el.name.slice(2) as CardId] = Number(el.value); return false; }
  if (el.name === 'j-wants') { join.typed['j-wants'] = el.value; delete join.typed['j-type']; return true; }
  if (el.id.startsWith('j-') && el.type !== 'password') join.typed[el.id] = el.value;
  return el.id === 'j-area' && (join.areas ?? []).some((a) => a.practice); // the line above the page may change
}
/** Sends the form and signs the person in with what they chose. */
export async function sendJoin(password: string): Promise<boolean> {
  const t = join.typed, wants = wanted(), area = t['j-area'] ?? join.areas![0]!.code, login = (t['j-login'] ?? '').trim();
  if (password.length < 12) { join.error = 'password_too_short'; return false; }
  await attempt(async () => {
    await api.join({ area, wants, name: t['j-name'] ?? '', login, password, ...(wants === 'volunteer' ? {} : { place: { type: (t['j-type'] ?? typesFor(wants)[0]!) as PlaceType, name: t['j-place'] ?? '', where: t['j-where'] ?? '' } }) });
    session.set((await api.signIn(area, login, password)).token);
  });
  return join.error === null;
}
export async function sendQuiz(): Promise<void> {
  await attempt(async () => { const r = await api.answer(join.training!.version, join.answers); join.wrong = r.wrong; join.passed = r.passed; for (const id of CARD_IDS) if (r.wrong.includes(id)) delete join.answers[id]; });
  if (join.error === 'training_changed') { join.step = 'cards'; join.answers = {}; await loadTraining(); }
}
