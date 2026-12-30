import { AnimatePresence, motion } from 'motion/react';
import { BellRing, CalendarClock, CircleAlert, MonitorSmartphone, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { PushDevice } from '../../shared/types';
import { api, attempt, go, saveSettings, toast, useApp } from '../lib/store';
import { Btn, ease, IconBtn, Switch } from './base';
import { Group, Line } from './Settings';

interface Info { key: string; devices: PushDevice[]; secure: string | null }
const apple = /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installed = matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true;
const able = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const deviceName = () => {
  const u = navigator.userAgent, b = /Edg\//.test(u) ? 'Edge' : /Firefox\//.test(u) ? 'Firefox' : /Chrome\//.test(u) ? 'Chrome' : /Safari\//.test(u) ? 'Safari' : 'Browser', o = /Android/.test(u) ? 'Android' : apple ? 'iPhone or iPad' : /Windows/.test(u) ? 'Windows' : /Mac/.test(u) ? 'Mac' : /Linux/.test(u) ? 'Linux' : '';
  return o ? `${b} on ${o}` : b;
};
const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** A click on a notification brings the open window to the right place. */
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', (e) => { if (typeof e.data?.go === 'string' && e.data.go.startsWith('/')) go(e.data.go); });

export function useDevice() {
  const [info, setInfo] = useState<Info | null>(null), [mine, setMine] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const load = async () => {
    const i = await attempt(() => api<Info>('/push')), sub = able() ? await navigator.serviceWorker.getRegistration('/sw.js').then((r) => r?.pushManager.getSubscription()).catch(() => null) : null;
    if (i) { setInfo(i); setMine(sub && i.devices.some((d) => d.endpoint === sub.endpoint) ? sub.endpoint : null); }
  };
  useEffect(() => { void load(); }, []);
  const turnOn = async () => {
    setBusy(true);
    try {
      if ((await Notification.requestPermission()) !== 'granted') throw new Error('The browser does not allow notifications for this page. Allow them in its site settings, then try again.');
      const reg = await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
      const key = bytes(info!.key), old = await reg.pushManager.getSubscription();
      if (old) await old.unsubscribe();
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      const devices = await api<PushDevice[]>('/push', 'POST', { name: deviceName(), subscription: sub.toJSON() });
      setInfo({ ...info!, devices }); setMine(sub.endpoint);
      await api('/push/test', 'POST', { endpoint: sub.endpoint });
      toast('Notifications are on. A test is on its way');
    } catch (e) { toast((e as Error).name === 'AbortError' ? 'The browser could not reach its notification service. Check the connection, or its privacy settings (Brave: “Use Google services for push messaging”), then try again.' : (e as Error).message, { tone: 'bad' }); }
    setBusy(false);
  };
  const remove = async (id: string) => {
    if (id === mine) await navigator.serviceWorker.getRegistration('/sw.js').then((r) => r?.pushManager.getSubscription()).then((s) => s?.unsubscribe()).catch(() => {});
    const devices = await attempt(() => api<PushDevice[]>('/push/remove', 'POST', { id }));
    if (devices) { setInfo((i) => i && { ...i, devices }); if (id === mine) setMine(null); }
  };
  return { info, mine, busy, turnOn, remove };
}
type Device = ReturnType<typeof useDevice>;

/** What stands between this device and its first notification, in one sentence and one button. */
function Here({ d }: { d: Device }) {
  if (d.mine) return <Btn onClick={() => void attempt(() => api('/push/test', 'POST', { endpoint: d.mine })).then((ok) => ok && toast('A test is on its way'))}>Send a test</Btn>;
  if (!isSecureContext) return d.info?.secure ? <a className="btn main" href={`${d.info.secure}/settings/notifications`}>Open the secure address</a> : null;
  if (!able() || Notification.permission === 'denied') return null;
  return <Btn kind="main" disabled={d.busy || !d.info} onClick={() => void d.turnOn()}>{d.busy ? 'Turning on' : 'Turn on'}</Btn>;
}
const hereNote = (d: Device) => (d.mine ? 'On. Also when AI Chat is closed.' : !isSecureContext ? (d.info?.secure ? 'Browsers send notifications only from an https address. Yours has one, with the same chats.' : 'Browsers send notifications only from an https address. Set one up with Tailscale Serve.') : apple && !installed ? 'First add AI Chat to the Home Screen: Share, then Add to Home Screen. Open it from there and come back here.' : !able() ? 'This browser cannot show notifications.' : Notification.permission === 'denied' ? 'Blocked in this browser. Allow notifications for this page in its site settings.' : 'Get told when a task is done, also when AI Chat is closed.');

/** A quiet line for the Scheduled page. It leaves once this device is set up. */
export function NotifyHint() {
  const d = useDevice(), [off, setOff] = useState(localStorage.aichatNotifyHint === '0');
  if (!d.info || d.mine || off) return null;
  return <div className="sc-hint"><BellRing /><span>{hereNote(d)}</span><Here d={d} /><IconBtn label="Hide" onClick={() => { localStorage.aichatNotifyHint = '0'; setOff(true); }}><X /></IconBtn></div>;
}
export function NotifySettings() {
  const d = useDevice(), on = useApp((s) => s.settings.notifyAnswers), others = (d.info?.devices ?? []).filter((x) => x.endpoint !== d.mine), me = d.info?.devices.find((x) => x.endpoint === d.mine);
  return <><Group title="This device" note="Every device decides for itself."><div className="set-line"><div><b>{me?.name ?? deviceName()}</b><small>{hereNote(d)}</small></div><Here d={d} />{me && <Btn onClick={() => void d.remove(d.mine!)}>Turn off</Btn>}</div></Group>
    <Group title="What you hear about"><Line label="Scheduled tasks and reminders" note="Each task decides: always, only when there is news, or never"><Btn onClick={() => go('/schedule')}>Open Scheduled</Btn></Line><Line label="Long answers" note="When an answer took over 20 seconds and AI Chat is not on any screen"><Switch label="Long answers" on={on} onChange={(notifyAnswers) => saveSettings({ notifyAnswers })} /></Line></Group>
    {others.length > 0 && <Group title="Other devices">{others.map((x) => <div className="service" key={x.id}><span className="mark"><MonitorSmartphone /></span><div><b>{x.name}</b><small>Since {new Date(x.created).toLocaleDateString('en', { day: 'numeric', month: 'long' })}</small></div><IconBtn label="Remove" onClick={() => void d.remove(x.id)}><Trash2 /></IconBtn></div>)}</Group>}
    <p className="set-foot">The text is encrypted for your device. The company behind your browser delivers it, but cannot read it.</p></>;
}

/** What happened while nobody was looking. Stays until it is opened or closed. */
export function Notices() {
  const list = useApp((s) => s.notices), path = useApp((s) => s.path), shown = list.filter((n) => n.path !== path || n.path === '/schedule').slice(0, 3), seen = (b: object) => void api('/seen', 'POST', b).catch(() => {});
  useEffect(() => { if (path.startsWith('/c/') && list.some((n) => n.path === path) && document.visibilityState === 'visible') seen({ path }); }, [path, list]);
  return <div className="notices" role="status"><AnimatePresence>{shown.map((n) => <motion.div layout key={n.id} className={`notice glass${n.bad ? ' is-bad' : ''}`} initial={{ opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 40, transition: { duration: 0.2 } }} transition={{ duration: 0.45, ease }}>
    <button type="button" className="nt-open" onClick={() => { seen({ id: n.id }); go(n.path); }}>{n.bad ? <CircleAlert /> : <CalendarClock />}<span dir="auto"><b dir="auto">{n.title}</b>{n.body && <small dir="auto">{n.body}</small>}</span></button><button type="button" className="nt-close" aria-label="Close" onClick={() => seen({ id: n.id })}><X /></button></motion.div>)}</AnimatePresence>
    {list.length > 3 && <button type="button" className="nt-all glass" onClick={() => seen({ all: true })}>Close all {list.length}</button>}</div>;
}
