import type { Lang } from '@frd/domain';
import { button } from '@frd/ui';
import { api, type Me } from './api.ts';
import { PUSH } from './push-words.ts';

/** Who said yes in this browser. Somebody else who signs in here does not take it over by accident. */
const OWNER = 'frd.push';
let sub: PushSubscription | null = null, said: 'failed' | 'off' | null = null;
const can = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const iphone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const save = (s: PushSubscription, lang: Lang) => { const j = s.toJSON(); return api.saveDevice({ endpoint: s.endpoint, keys: { p256dh: j.keys!['p256dh']!, auth: j.keys!['auth']! }, lang }); };

/** At sign-in. It asks nobody anything: it only tells the server again about a yes from before, or ends one that another person gave here. */
export async function openPush(me: Me, lang: Lang): Promise<void> {
  said = null; if (!me.push || !can()) return;
  try {
    const found = (await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription()) ?? null;
    if (!found) { sub = null; return; }
    if (localStorage.getItem(OWNER) !== me.id) { sub = null; await found.unsubscribe(); return; }
    await save(found, lang); sub = found;
  } catch { /* the inbox is there without it */ }
}
/** Before the session is forgotten. The browser gives up the address too, so the push service refuses it even if the server never hears. */
export function signOutPush(): void { const s = sub; sub = null; said = null; if (!s) return; localStorage.removeItem(OWNER); void api.removeDevice(s.endpoint).catch(() => {}); void s.unsubscribe().catch(() => {}); }

export const PUSH_ACTS = {
  /** Only ever after a tap. */
  async on(me: Me, lang: Lang): Promise<void> {
    said = null;
    try {
      if ((await Notification.requestPermission()) !== 'granted') return;
      await navigator.serviceWorker.register('/sw.js'); const m = (await navigator.serviceWorker.ready).pushManager;
      await (await m.getSubscription())?.unsubscribe(); // it may hang on an older key
      const s = await m.subscribe({ userVisibleOnly: true, applicationServerKey: me.push! });
      try { await save(s, lang); } catch (e) { await s.unsubscribe(); throw e; }
      localStorage.setItem(OWNER, me.id); sub = s;
    } catch { said = 'failed'; }
  },
  async off(): Promise<void> {
    const s = sub; if (!s) return; said = null;
    // Either of the two is enough to end it.
    const done = await Promise.allSettled([api.removeDevice(s.endpoint), s.unsubscribe()]);
    if (done.every((d) => d.status === 'rejected')) { said = 'failed'; return; }
    sub = null; said = 'off'; localStorage.removeItem(OWNER);
  },
};
/** Below the notes. Nothing at all while push is off on the server. */
export function pushPart(lang: Lang, me: Me): string {
  if (!me.push) return '';
  const w = PUSH[lang], [text, act] = !can() ? [iphone() ? w.iphone : w.cannot, ''] : Notification.permission === 'denied' ? [w.blocked, ''] : sub ? [w.on, button('push-off', w.no)] : [w.ask, button('push-on', w.yes)];
  return `<section class="push"><h2 id="push-h" tabindex="-1">${w.title}</h2><p>${text}</p>${said ? `<p role="status">${w[said]}</p>` : ''}${act}</section>`;
}
