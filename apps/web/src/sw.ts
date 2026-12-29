import type { Lang } from '@frd/domain';
import type { NoteKind } from './api.ts';
import { INBOX } from './inbox-words.ts';

/** Shows a push and opens the inbox. It keeps no files and never stands between the page and the server. */
interface Page { focus(): Promise<unknown>; postMessage(x: string): void }
interface Event_ { waitUntil(p: Promise<unknown>): void }
interface Worker_ {
  addEventListener(type: 'push', f: (e: Event_ & { data: { json(): unknown } | null }) => void): void;
  addEventListener(type: 'notificationclick', f: (e: Event_ & { notification: { close(): void } }) => void): void;
  registration: { showNotification(title: string, o: NotificationOptions): Promise<void> }; clients: { matchAll(o: object): Promise<Page[]>; openWindow(url: string): Promise<unknown> };
}
const worker = self as unknown as Worker_;
worker.addEventListener('push', (e) => {
  let x: { kind?: NoteKind; lang?: Lang } = {}; try { x = (e.data?.json() ?? {}) as typeof x; } catch { /* a browser takes the right away from a push that shows nothing */ }
  const lang = x.lang === 'ar' ? 'ar' : 'en', w = INBOX[lang], kind = x.kind && Object.hasOwn(w.kinds, x.kind) ? x.kind : null;
  // One of each kind at a time, so ten offers do not fill the screen.
  e.waitUntil(worker.registration.showNotification(kind ? w.kinds[kind] : w.title, { tag: kind ?? 'turn', lang, dir: lang === 'ar' ? 'rtl' : 'ltr' }));
});
worker.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(worker.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async ([page]) => { if (page) { await page.focus(); page.postMessage('inbox'); } else await worker.clients.openWindow('/#inbox'); }));
});
