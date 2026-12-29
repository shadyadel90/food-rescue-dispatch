import type { Lang } from '@frd/domain';
import { button, Fmt, icon } from '@frd/ui';
import { api, type Inbox, type Me } from './api.ts';
import { INBOX } from './inbox-words.ts';
import { pushPart } from './push.ts';

export const inbox: Inbox = { unread: 0, notes: [] };
export const setInbox = (x: Inbox = { unread: 0, notes: [] }): void => { Object.assign(inbox, x); };
/** Opening what a note is about reads it. Without an id, every note on the page. A lost answer only leaves the note unread. */
export async function readNotes(about?: string | null): Promise<void> {
  if (about === null) return;
  const ids = inbox.notes.filter((n) => !n.read && (about === undefined || n.offer === about || n.request === about)).map((n) => n.id);
  if (ids.length === 0) return;
  const was = inbox.notes, x = await api.readNotes(ids).catch(() => null);
  if (x && inbox.notes === was) setInbox(x); // signing out or a newer list has gone first
}
const format = (lang: Lang, me: Me) => new Fmt({ lang, run: { place: { key: me.country as 'GB', timeZone: me.place.timeZone } } });
/** The way in from every page, with the number of new notes. */
export function inboxLink(lang: Lang, me: Me, here: boolean): string {
  const w = INBOX[lang];
  return `<a class="turn" href="#inbox" ${here ? 'aria-current="page"' : ''}>${w.title}${inbox.unread > 0 ? ` <span class="late">${w.count(format(lang, me).n(inbox.unread))}</span>` : ''}</a>`;
}
export function inboxPage(nav: string, lang: Lang, me: Me, now: string): string {
  const w = INBOX[lang], f = format(lang, me);
  return `<section class="app inbox">${nav}<h1 id="work-h" tabindex="-1">${w.title}</h1><p class="lead">${w.lead}</p>${inbox.notes.length === 0 ? `<p class="none">${w.none}</p>` : `<ul>${inbox.notes.map((n) => `<li><a class="slip" href="#${n.offer ?? `joining/${n.request}`}"><span class="what">${w.kinds[n.kind]}</span><time>${f.at(n.at, now)}</time>${n.read ? '' : `<span class="state">${icon('clock')}${w.fresh}</span>`}</a></li>`).join('')}</ul>${inbox.unread > 0 ? button('notes-read', w.all) : ''}`}${pushPart(lang, me)}</section>`;
}
