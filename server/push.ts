import * as webpush from 'web-push';
import type { AppEvent, PushDevice } from '../shared/types';
import { kvGet, kvSet, newId, notices } from './db';

/**
 * Notifications. Each one is kept in the app until the user has seen it, and also goes to the browsers and
 * phones they switched on. The text is encrypted for that device, so the push service of its maker cannot read it.
 */
interface Device extends PushDevice { keys: { p256dh: string; auth: string } }
let emit: (e: AppEvent) => void = () => {};
export const onNotice = (f: typeof emit) => { emit = f; };

const devices = (): Device[] => kvGet('push') ?? [];
export const listDevices = (): PushDevice[] => devices().map(({ keys: _k, ...d }) => d);
function vapid(): { publicKey: string; privateKey: string } {
  let v = kvGet('vapid');
  if (!v) kvSet('vapid', (v = webpush.generateVAPIDKeys()));
  return v;
}
export const publicKey = () => vapid().publicKey;

/** Only the push services of browser makers: the app must not be talked into calling other addresses. */
const SERVICES = /(^|\.)(googleapis\.com|mozilla\.com|mozaws\.net|windows\.com|push\.apple\.com)$/;
export const goodEndpoint = (v: unknown) => { try { const u = new URL(String(v)); return (u.protocol === 'https:' && SERVICES.test(u.hostname)) || (process.env.AICHAT_PUSH_TEST === '1' && u.hostname === '127.0.0.1'); } catch { return false; } };
export function addDevice(b: any): PushDevice[] | null {
  const s = b?.subscription;
  if (!goodEndpoint(s?.endpoint) || typeof s?.keys?.p256dh !== 'string' || typeof s.keys.auth !== 'string') return null;
  const old = devices(), had = old.find((d) => d.endpoint === s.endpoint);
  kvSet('push', [...old.filter((d) => d !== had).slice(-19), { id: had?.id ?? newId(), name: String(b.name ?? 'Browser').slice(0, 60), created: had?.created ?? Date.now(), endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } }]);
  return listDevices();
}
export function removeDevice(idOrEndpoint: string) { kvSet('push', devices().filter((d) => d.id !== idOrEndpoint && d.endpoint !== idOrEndpoint)); return listDevices(); }

export interface Note { title: string; body: string; path: string; bad?: boolean }
const clip = (s: string, n: number) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
/** Sends to every device, or to one. Devices that no longer exist are forgotten. */
export async function push(n: Note, only?: string): Promise<{ sent: number; error?: string }> {
  const { publicKey, privateKey } = vapid(), gone: string[] = [];
  let sent = 0, error: string | undefined;
  await Promise.all(devices().filter((d) => !only || d.id === only || d.endpoint === only).map(async (d) => {
    try {
      await webpush.sendNotification({ endpoint: d.endpoint, keys: d.keys }, JSON.stringify({ title: clip(n.title, 90), body: clip(n.body, 220), path: n.path }), { TTL: 86_400, urgency: 'high', timeout: 15_000, vapidDetails: { subject: 'mailto:push@example.com', publicKey, privateKey } });
      sent++;
    } catch (e: any) {
      if (e?.statusCode === 404 || e?.statusCode === 410) gone.push(d.id);
      else { error = e?.statusCode ? `The push service answered ${e.statusCode}.` : 'The push service could not be reached.'; console.error('[push]', error, String(e?.body ?? e?.message ?? '').slice(0, 200)); }
    }
  }));
  if (gone.length) { kvSet('push', devices().filter((d) => !gone.includes(d.id))); error ??= 'That device no longer accepts notifications.'; }
  return { sent, ...(error && { error }) };
}

export const tellNotices = () => { const list = notices.list(); emit({ type: 'notices', notices: list }); return list; };
/** Keeps it in the app and sends it to the devices. */
export function notify(n: Note) {
  notices.add({ title: clip(n.title, 120), body: clip(n.body, 400), path: n.path, bad: !!n.bad });
  tellNotices();
  void push(n);
}

/* ---------- is anyone looking? ---------- */
const windows = new Map<string, boolean>();
export const windowOpen = (id: string) => { windows.set(id, windows.get(id) ?? true); return () => { windows.delete(id); }; };
export const windowSeen = (id: string, on: boolean) => { if (windows.has(id)) windows.set(id, on); };
export const watched = () => [...windows.values()].some(Boolean);
