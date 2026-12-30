import { Check, Mic } from 'lucide-react';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState, useSyncExternalStore } from 'react';
import { get, saveSettings, set, toast, useApp } from '../lib/store';
import { IconBtn } from '../ui/base';
import { arrival, arrivalTurn, onArrival } from './arrivals';
import { canHear, Ears, micAllowed, packReady } from './engine';
import { loadVoiceState } from './Live';

/** The first time, the speech files travel to this browser. That takes a moment, so it says how far it is. */
function Coming() {
  useSyncExternalStore(onArrival, arrivalTurn);
  const p = useApp((s) => s.voice?.packs.find((x) => x.id === 'stt')), a = arrival(p ? [p] : []);
  return a.coming ? <span className="dictate-got" role="status">Downloading, {Math.floor(a.share * 100)}%</span> : null;
}

export interface DictateHandle { finish(): Promise<void>; cancel(): boolean }
/** Speaking instead of typing: the words appear in the message while they are spoken, ready to change and send. */
export const Dictate = forwardRef<DictateHandle, { onWords: (t: string | null, final?: boolean) => void }>(function Dictate({ onWords }, ref) {
  const [on, setOn] = useState<'' | 'loading' | 'hearing' | 'ending'>(''), ears = useRef<Ears | null>(null), now = useRef(on), bar = useRef<HTMLSpanElement>(null), lang = useApp((s) => s.settings.dictateLang);
  now.current = on;
  const words = useRef(onWords);
  words.current = onWords;
  useEffect(() => () => ears.current?.close(), []);
  useEffect(() => { if (on !== 'hearing') return; let f = 0, v = 0; const draw = () => { v += (Math.min(1, (ears.current?.level ?? 0) * 9) - v) * 0.3; bar.current?.style.setProperty('--v', v.toFixed(3)); f = requestAnimationFrame(draw); }; draw(); return () => cancelAnimationFrame(f); }, [on]);
  const begin = async (l = get().settings.dictateLang) => {
    if (!get().voice) await loadVoiceState();
    // The window that prepares Live also explains what is missing here.
    if (!micAllowed() || !packReady('stt')) { set({ talk: { setup: 'dictate' } }); return; }
    if (ears.current?.lang !== l) { ears.current?.close(); ears.current = new Ears(l, { text: (t) => now.current === 'hearing' && words.current(t), error: (m) => toast(m, { tone: 'bad' }) }); }
    setOn('loading');
    try { await ears.current!.listen(false); setOn('hearing'); } catch (e) { setOn(''); toast((e as Error).name === 'NotAllowedError' ? 'The microphone is blocked for this page. Allow it in the address bar.' : (e as Error).name === 'NotFoundError' ? 'No microphone was found.' : (e as Error).message, { tone: 'bad' }); }
  };
  const finish = async () => { if (now.current !== 'hearing') return; now.current = 'ending'; setOn('ending'); const t = await ears.current!.finish(); words.current(t.trim(), true); setOn(''); };
  const cancel = () => { if (now.current !== 'hearing') return false; now.current = 'ending'; void ears.current!.finish(); words.current(null); setOn(''); return true; };
  useImperativeHandle(ref, () => ({ finish, cancel }));
  useEffect(() => { const f = () => void begin(); addEventListener('dictate', f); return () => removeEventListener('dictate', f); }, []);
  if (!canHear()) return null;
  return <span className={`dictate${on ? ` is-${on}` : ''}`}>
    {on === 'hearing' && <><button type="button" className="dictate-lang" aria-label={lang === 'fa' ? 'Listening for Persian. Change to English' : 'Listening for English. Change to Persian'} onClick={() => { const l = lang === 'fa' ? 'en' : 'fa'; saveSettings({ dictateLang: l }); void finish().then(() => begin(l)); }}>{lang === 'fa' ? 'فا' : 'EN'}</button><span ref={bar} className="live-ear" aria-hidden>{[0.5, 0.8, 1, 0.7, 0.45].map((k, i) => <i key={i} style={{ '--k': k } as any} />)}</span></>}
    {on === 'loading' && <Coming />}
    <IconBtn label={on === 'hearing' ? 'Done speaking' : on ? 'One moment' : 'Speak instead of typing'} aria-pressed={!!on} disabled={on === 'loading' || on === 'ending'} onClick={() => void (on === 'hearing' ? finish() : begin())}>{on === 'hearing' ? <Check /> : <Mic />}</IconBtn></span>;
});
