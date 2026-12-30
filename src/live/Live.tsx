import { AnimatePresence, motion } from 'motion/react';
import { ArrowUp, Check, Download, ExternalLink, Hand, KeyRound, Keyboard, Mic, MicOff, SlidersHorizontal, Trash2, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createVisi, Visi, type FeelingName, type FigureName, type VisiStore } from 'visi-react';
import { FIGURES } from '../../shared/control';
import type { Settings, VoicePack } from '../../shared/types';
import { rtlText } from '../genui/kit';
import { api, attempt, get, go, saveSettings, set, useApp } from '../lib/store';
import { Btn, ease, IconBtn, Item, Modal, Pop, Segmented, Switch } from '../ui/base';
import { arrival, arrivalTurn, onArrival } from './arrivals';
import { canHear, micAllowed, packReady } from './engine';
import { speakable, type Place } from './script';
import { Session, START, type Mode } from './session';

const mb = (n: number) => `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} MB`;
export const loadVoiceState = () => attempt(() => api<{ packs: VoicePack[]; secure: string | null }>('/voice')).then((v) => { if (v) set({ voice: v }); });
export const needed = (lang: 'fa' | 'en'): VoicePack['id'][] => (lang === 'en' && packReady('en') ? ['stt', 'en'] : ['stt', 'fa']);

/** The colours of the avatar: as designed, turned, or in the colour of the app. */
export const coloursOf = (s: Settings) => ({ ...(s.avatarHue % 360 && { turn: s.avatarHue % 360 }), ...(s.avatarTint && { tint: s.accent }) });
/** The avatar with the look from the settings. It changes in place, also while it speaks. */
export function useAvatar(): VisiStore {
  const s = useApp((x) => x.settings), key = JSON.stringify(coloursOf(s));
  const visi = useMemo(() => createVisi({ figure: s.avatar as FigureName, restingMood: s.avatarMood as FeelingName, expressiveness: s.avatarFeel, colours: JSON.parse(key) }), [key]);
  useEffect(() => { try { visi.character({ figure: s.avatar as FigureName }); } catch { /* a name from an older version */ } }, [visi, s.avatar]);
  useEffect(() => { visi.setRestingMood(s.avatarMood as FeelingName); }, [visi, s.avatarMood]);
  useEffect(() => { visi.setExpressiveness(s.avatarFeel); }, [visi, s.avatarFeel]);
  return visi;
}

const PACK: Record<VoicePack['id'], [string, string]> = { stt: ['Hearing', 'Turns Persian and English speech into text'], fa: ['Persian voice', 'Mana and Parisa. Can also read English'], en: ['English voices', 'Nine natural voices, for conversations in English'] };
/** One download: what it is for, how large it is and how far it got. */
export function Pack({ p, removable }: { p: VoicePack; removable?: boolean }) {
  const [key, setKey] = useState(''), [ask, setAsk] = useState(false), act = (path: string, m: string, b?: object) => void attempt(() => api<VoicePack[]>(path, m, b)).then((packs) => packs && set((s) => ({ voice: { secure: s.voice?.secure ?? null, packs } })));
  const start = () => { if (p.gated && !key.trim()) { setAsk(true); return; } act(`/voice/${p.id}`, 'POST', p.gated ? { key: key.trim() } : {}); setAsk(false); setKey(''); };
  return <div className={`pack is-${p.state}`} style={{ '--p': p.got / p.size } as any}>
    <div className="pack-row"><div><b>{PACK[p.id][0]}</b><small>{p.state === 'failed' ? <em>{p.error}</em> : PACK[p.id][1]}</small></div>
      <span>{p.state === 'loading' ? `${Math.round((p.got / p.size) * 100)}% of ${mb(p.size)}` : mb(p.size)}</span>
      {p.state === 'ready' ? (removable ? <IconBtn label="Remove from this computer" onClick={() => act(`/voice/${p.id}`, 'DELETE')}><Trash2 /></IconBtn> : <Check className="pack-ok" />) : p.state === 'loading' ? <IconBtn label="Stop the download" onClick={() => act(`/voice/${p.id}/stop`, 'POST')}><X /></IconBtn> : (removable || p.gated) && !ask ? <Btn className="slim" onClick={start}><Download />Get</Btn> : null}</div>
    {p.state === 'loading' && <i className="pack-bar" role="progressbar" aria-valuenow={Math.round((p.got / p.size) * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={PACK[p.id][0]} />}
    <AnimatePresence initial={false}>{ask && p.state !== 'ready' && p.state !== 'loading' && <motion.form className="pack-key" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease }} onSubmit={(e) => { e.preventDefault(); if (key.trim()) start(); }}>
      <p>Its makers want you to accept their terms first (free, not for commercial use). <a href={p.gated} target="_blank" rel="noreferrer noopener">Open the page<ExternalLink /></a>, press “Agree and access”, then make a key of the type Read under your account’s <a href="https://huggingface.co/settings/tokens" target="_blank" rel="noreferrer noopener">Access Tokens<ExternalLink /></a>.</p>
      <div><label className="find"><KeyRound /><input type="password" autoComplete="off" autoFocus dir="ltr" placeholder="hf_…" aria-label="Hugging Face key" value={key} onChange={(e) => setKey(e.target.value)} /></label><Btn kind="main" type="submit" disabled={!key.trim()}>Download</Btn></div><small>The key is used for this download only. It is not saved.</small></motion.form>}</AnimatePresence>
  </div>;
}


/** The window before the first conversation: what is missing, how large it is, and one button to get it. */
function Setup({ dictate, onReady, onClose }: { dictate: boolean; onReady: () => void; onClose: () => void }) {
  const voice = useApp((s) => s.voice), lang = useApp((s) => (dictate ? s.settings.dictateLang : s.settings.liveLang)), path = useApp((s) => s.path), visi = useAvatar();
  const need = dictate ? (['stt'] as VoicePack['id'][]) : needed(lang), packs = voice?.packs ?? [], missing = packs.filter((p) => need.includes(p.id) && p.state !== 'ready'), loading = missing.some((p) => p.state === 'loading'), size = missing.reduce((n, p) => n + p.size, 0);
  useEffect(() => { if (loading) visi.think(); else if (voice && !missing.length) { visi.idle(); visi.feel('delighted', { hold: 2.5 }); } else visi.idle(); }, [loading, !missing.length, !!voice]);
  if (!voice) return null; // known a moment later
  const body = !canHear() ? <p>This needs a current version of Chrome, Edge, Firefox or Safari.</p>
    : !micAllowed() ? <><p>Browsers give a page the microphone only when its address starts with https. {voice.secure ? 'Yours has such an address. Everything is the same there: your chats, files and settings.' : 'Open AI Chat over https, or on the computer it runs on, and try again there.'}</p>{voice.secure && <a className="btn main" href={`${voice.secure}${path}?${dictate ? 'dictate' : 'live'}=1`}>Open the secure address<ExternalLink /></a>}</>
    : !missing.length ? <><p>{dictate ? 'Press the microphone and speak. Your words appear in the message at once.' : 'Your browser will ask for the microphone. Your voice stays on your own devices. Only the words go to the model, like a typed message.'}</p><Btn kind="main" onClick={onReady}><Mic />{dictate ? 'Start speaking' : 'Start talking'}</Btn></>
    : <><p>{dictate ? 'To write down what you say, AI Chat needs a small model.' : 'To hear you and to speak, AI Chat needs a few small models.'} They are downloaded once and run on your own devices, so your voice is never sent anywhere.</p>
      <Segmented label="Language" value={lang} onChange={(l) => saveSettings(dictate ? { dictateLang: l } : { liveLang: l })} options={[{ id: 'fa', label: 'فارسی' }, { id: 'en', label: 'English' }]} />
      <div className="packs">{packs.filter((p) => !dictate || p.id === 'stt').map((p) => <Pack key={p.id} p={p} />)}</div>
      {!loading && <Btn kind="main" onClick={() => missing.forEach((p) => void attempt(() => api(`/voice/${p.id}`, 'POST', {})))}><Download />Download {mb(size)}</Btn>}</>;
  return <Modal open onClose={onClose} title={!micAllowed() ? 'First, a secure address' : missing.length ? (loading ? 'Getting ready to talk' : 'Before we can talk') : 'Ready when you are'}><div className="live-setup">{!dictate && <div className="live-hello"><Visi visi={visi} label="Your avatar" /></div>}{body}</div></Modal>;
}

/** The sound as it was over the last seconds, moving along. Violet or blue or whatever the app is: it uses the accent. */
function Wave({ s, own }: { s: Session; own: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null), still = useApp((x) => x.settings.motion === 'reduced');
  useEffect(() => {
    const c = canvas.current!, x = c.getContext('2d')!, past: number[] = [];
    let f = 0, at = 0, colour = '', smooth = 0;
    const draw = (t: number) => {
      f = requestAnimationFrame(draw);
      const w = c.clientWidth, h = c.clientHeight, d = devicePixelRatio;
      if (!w) return;
      if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); }
      const v = s.loudness();
      smooth += (v - smooth) * (v > smooth ? 0.55 : 0.18);
      const STEP = 5, n = Math.ceil(w / STEP) + 1, every = still ? 160 : 42;
      if (!at || t - at > every) { at = t; past.push(smooth); if (past.length > n) past.splice(0, past.length - n); colour = getComputedStyle(c).color; }
      const slide = still ? 0 : ((t - at) / every) * STEP;
      x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, w, h); x.fillStyle = colour;
      for (let i = 0; i < n; i++) {
        const p = past[past.length - 1 - i] ?? 0, px = w - i * STEP - slide, edge = Math.min(1, px / 60, (w - px) / 26), k = Math.max(0.075, Math.min(1, p * 1.15)) * (0.82 + 0.18 * Math.sin(i * 1.7 + past.length)), bar = Math.max(3, k * (h - 4));
        if (edge <= 0) continue;
        x.globalAlpha = edge * (p > 0.05 ? 1 : 0.32);
        x.beginPath(); x.roundRect(px - 1.5, (h - bar) / 2, 3, bar, 1.5); x.fill();
      }
    };
    f = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(f);
  }, [s, still]);
  return <canvas ref={canvas} className={`live-wave${own ? ' is-own' : ''}`} aria-hidden />;
}

/** Marks the sentence that is being spoken, in the text of the chat. */
function useSpokenMark(saying: string, from: string) {
  const length = useApp((s) => { const m = from ? Object.values(s.messages).flatMap((l) => l ?? []).find((x) => x.id === from) : undefined; return m ? m.parts.length * 1e6 + (m.parts[m.parts.length - 1]?.text?.length ?? 0) : 0; }), live = useApp((s) => !!s.live[from]);
  useEffect(() => {
    const css = (globalThis as any).CSS?.highlights as Map<string, unknown> | undefined, H = (globalThis as any).Highlight;
    if (!css || !H) return;
    if (!saying || !from) { css.delete('spoken'); return; }
    const mark = () => {
      const body = document.querySelector(`[data-id="${from}"] .answer-body`);
      if (!body) return;
      const walk = document.createTreeWalker(body, NodeFilter.SHOW_TEXT), nodes: { n: Text; at: number }[] = [];
      let all = '';
      // Letters only, so that spaces and signs that the page changes do not matter.
      const map: [number, number][] = [];
      for (let n = walk.nextNode() as Text | null; n; n = walk.nextNode() as Text | null) { const i = nodes.push({ n, at: all.length }) - 1; for (let k = 0; k < n.length; k++) if (/[\p{L}\p{N}]/u.test(n.data[k]!)) { all += n.data[k]!.toLowerCase(); map.push([i, k]); } }
      const want = speakable(saying).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ''), start = want ? all.lastIndexOf(want) : -1;
      if (start < 0) { css.delete('spoken'); return; }
      const [a, ai] = map[start]!, [b, bi] = map[start + want.length - 1]!, r = new Range();
      r.setStart(nodes[a]!.n, ai); r.setEnd(nodes[b]!.n, Math.min(nodes[b]!.n.length, bi + 1));
      css.set('spoken', new H(r));
    };
    mark();
    const t = setTimeout(mark, 140);
    return () => clearTimeout(t);
  }, [saying, from, length, live]);
  useEffect(() => () => { (globalThis as any).CSS?.highlights?.delete('spoken'); }, []);
}

/** What it is doing before the first word: fetching the voices (once per browser), starting them, or waiting for the microphone. */
function Waking({ lang, asking }: { lang: 'fa' | 'en'; asking: boolean }) {
  useSyncExternalStore(onArrival, arrivalTurn);
  const packs = useApp((s) => s.voice?.packs) ?? [], fa = lang === 'fa', a = arrival(packs.filter((p) => needed(lang).includes(p.id))), n = (x: number) => Math.round(x).toLocaleString(fa ? 'fa-IR' : 'en'), percent = Math.floor(a.share * 100);
  if (asking) return <div className="live-now" role="status"><span className="shimmer">{fa ? 'منتظر اجازهٔ میکروفون‌ام، در پنجرهٔ مرورگر اجازه بده' : 'Waiting for the microphone. Choose Allow in the browser’s message'}</span></div>;
  if (!a.coming) return <div className="live-now" role="status"><span className="shimmer">{fa ? 'صداها روشن می‌شوند، چند ثانیه' : 'Starting the voices, a few seconds'}</span></div>;
  return <div className="live-get"><p><span>{fa ? 'دانلود صداها، فقط بار اول' : 'Downloading the voices, only this once'}</span><b>{fa ? `${n(a.got / 1e6)} از ${n(a.size / 1e6)} مگابایت` : `${n(a.got / 1e6)} of ${n(a.size / 1e6)} MB`}</b></p>
    <i role="progressbar" aria-label={fa ? 'دانلود صداها' : 'Downloading the voices'} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} style={{ '--p': a.share } as any} /></div>;
}

const SAY: Record<Mode, [string, string]> = { loading: ['', ''], listening: ['Go ahead, I’m listening', 'بگو، گوش می‌دهم'], thinking: ['Thinking', 'فکر می‌کنم'], speaking: ['', ''], working: ['Working on it', 'مشغولم، الان می‌آید'], muted: ['Your microphone is off', 'میکروفون خاموش است'] };

/**
 * The share of its height that the avatar stands behind the message box. Every figure is drawn with a fade of its own that is
 * over at 11% of the height, so it has to sink deeper than that, at every size, or a gap opens above the box.
 */
const SINK = 0.2;

/** The avatar behind the message box, and the message box while a conversation is going on. */
export function LiveStage() {
  const talk = useApp((s) => s.talk)!, st = useApp((s) => s.settings), voice = useApp((s) => s.voice), path = useApp((s) => s.path), visi = useAvatar(), dictate = talk.setup === 'dictate';
  const [session, setSession] = useState<Session | null>(null), [asked, setAsked] = useState(!new URLSearchParams(location.search).has('live')), [typing, setTyping] = useState<string | null>(null), [size, setSize] = useState({ w: 1000, h: 800 });
  const layer = useRef<HTMLDivElement>(null), box = useRef<HTMLDivElement>(null), words = useRef<HTMLParagraphElement>(null), dragged = useRef(false), fa = st.liveLang === 'fa';
  const v = useSyncExternalStore(session?.subscribe ?? (() => () => {}), () => session?.view ?? START), end = () => (session ? session.go() : set({ talk: null }));
  const all = !dictate && !!voice && canHear() && micAllowed() && needed(st.liveLang).every((id) => voice.packs.find((p) => p.id === id)?.state === 'ready'), on = all && asked;
  const col = st.width === 'narrow' ? 640 : st.width === 'wide' ? 1040 : 760, home = path === '/' || path.startsWith('/p/'), here = talk.threadId ? path === `/c/${talk.threadId}` : home, mini = on && !here;
  useSpokenMark(v.saying, v.from);

  useEffect(() => { if (/[?&](live|dictate)=/.test(location.search)) history.replaceState(null, '', location.pathname); void loadVoiceState(); }, []);
  // After a download it waits for a click, so nobody is suddenly on the air.
  useEffect(() => { if (voice && !all) setAsked(false); }, [!!voice, all]);
  // A click on the Live button is all it takes once the files are there.
  useEffect(() => {
    if (!on) return;
    const s = new Session(visi, st.liveLang, { ...(get().talk?.threadId && { threadId: get().talk!.threadId! }), projectId: get().talk?.projectId ?? null }, () => set({ talk: null }));
    setSession(s);
    void s.start();
    const lock = (navigator as any).wakeLock?.request('screen').catch(() => null);
    return () => { s.close(); setSession(null); void lock?.then((l: any) => l?.release()); };
  }, [on, st.liveLang, st.voiceEn, st.liveInterrupt]);
  useEffect(() => { if (session) session.visi = visi; }, [session, visi]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!session || (e.target as HTMLElement).closest?.('input, textarea, [contenteditable], .modal, .pop')) return;
      if (e.key === 'Escape') { e.stopPropagation(); session.go(); }
      if (e.key === ' ' && session.view.mode === 'speaking') { e.preventDefault(); session.interrupt(); }
      if (e.key.toLowerCase() === 'm' && !e.ctrlKey && !e.metaKey && !e.altKey) session.mute(!session.view.muted);
    };
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  }, [session]);

  useLayoutEffect(() => { const el = layer.current; if (!el || !on) return; const o = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight })); o.observe(el); setSize({ w: el.clientWidth, h: el.clientHeight }); return () => o.disconnect(); }, [on]);
  // How large it is and where it stands. It is one figure that walks and shrinks, never two.
  const phone = size.w < 720, big = Math.round(Math.max(250, Math.min(560, size.h * 0.56, size.w * 0.94))), wide = mini ? Math.min(360, size.w - 24) : Math.min(col, size.w - (phone ? 24 : 48)), aside = v.place !== 'center' && !mini, scale = mini ? 0.42 : aside ? (phone ? 0.46 : Math.min(0.62, 300 / big)) : 1, small = big * scale, sunk = Math.round(small * SINK);
  const x = aside ? (v.place === 'right' ? 1 : -1) * (wide / 2 - small / 2 + (phone ? 6 : 26)) : 0, gone = !session || v.leaving;
  useLayoutEffect(() => {
    // The conversation makes room: above the head in the middle, beside the shoulder at the edge.
    const stage = layer.current?.parentElement;
    if (!stage || !on || mini) return;
    stage.classList.add('has-live'); stage.dataset.live = v.place;
    stage.style.setProperty('--stand', `${Math.round(aside ? (phone ? small * 0.8 : 34) : big * (0.84 - SINK))}px`);
    stage.style.setProperty('--lane', `${aside && !phone ? Math.round(small - 44) : 0}px`);
    return () => { stage.classList.remove('has-live'); delete stage.dataset.live; stage.style.removeProperty('--stand'); stage.style.removeProperty('--lane'); };
  }, [on, mini, v.place, aside, phone, big, small]);

  // It looks at what it shows, or at the card that waits for an answer, and then back at the user.
  const [look, setLook] = useState<{ current: HTMLElement | null } | null>(null), card = useApp((s) => { const leaf = s.threads.find((t) => t.id === talk.threadId)?.leaf, m = talk.threadId ? s.messages[talk.threadId]?.find((y) => y.id === leaf) : undefined; return m?.metadata.app?.some((n) => n.state === 'waiting') ? m.id : ''; });
  useEffect(() => {
    if (card) { const t = setTimeout(() => setLook({ current: document.querySelector(`[data-id="${card}"] .ac`) }), 400); return () => { clearTimeout(t); setLook(null); }; }
    if (!aside || !v.from) return;
    const el = [...document.querySelectorAll<HTMLElement>(`[data-id="${v.from}"] .answer-body > *`)].find((e) => !e.matches('.prose')) ?? null;
    if (!el) return;
    setLook({ current: el });
    const t = setTimeout(() => setLook(null), 2600);
    return () => { clearTimeout(t); setLook(null); };
  }, [card, aside, v.from]);
  useEffect(() => { words.current?.scrollTo({ top: 1e6 }); }, [v.heard]);

  if (!on) return <Setup dictate={dictate} onReady={() => { if (dictate) { set({ talk: null }); setTimeout(() => dispatchEvent(new Event('dictate')), 60); } else setAsked(true); }} onClose={() => set({ talk: null })} />;
  const place = (p: { x: number }) => { const r = layer.current!.getBoundingClientRect(), k = (p.x - r.left) / r.width; session?.stand(k < 0.38 ? 'left' : k > 0.62 ? 'right' : 'center', true); };
  const submit = () => { const t = typing?.trim(); if (!t) return; setTyping(''); void session?.ask(t); };
  const speaking = v.mode === 'speaking', state = v.error ? '' : SAY[v.mode][fa ? 1 : 0], wave = speaking || (v.mode === 'listening' && !v.heard);
  return (
    <div ref={layer} className={`talk is-${v.mode}${mini ? ' is-mini' : ''}`} style={{ '--wide': `${wide}px`, '--big': `${big}px` } as any} aria-label="Live conversation" role="region">
      <motion.div className="live-stand" initial={{ y: big * 0.96, opacity: 0, x: 0, scale: 0.9 }} animate={gone ? { y: big * 0.96, opacity: 0, scale: scale * 0.94, x } : { y: sunk, opacity: 1, x, scale }} transition={gone ? { duration: 0.6, ease: [0.5, 0, 0.75, 0.3] } : { type: 'spring', stiffness: 95, damping: 19, mass: 1.05, opacity: { duration: 0.5 } }}>
        <motion.div className="live-body" drag={mini ? false : 'x'} dragSnapToOrigin dragElastic={0.9} dragConstraints={{ left: 0, right: 0 }} onDragStart={() => { dragged.current = true; }} onDragEnd={(_, i) => { place(i.point); setTimeout(() => { dragged.current = false; }, 50); }}
          role="button" tabIndex={speaking ? 0 : -1} aria-label={speaking ? 'Interrupt' : 'Your avatar. Drag it to move it'} onClick={() => { if (!dragged.current && speaking) session?.interrupt(); }}>
          <Visi visi={visi} target={look} still={st.motion === 'reduced'} label="The assistant’s face" /></motion.div>
      </motion.div>
      <motion.div ref={box} className="live-box" initial={{ opacity: 0, y: 14 }} animate={v.leaving ? { opacity: 0, y: 8 } : { opacity: 1, y: 0 }} transition={{ duration: 0.4, ease }}>
        <div className="live-main" dir={fa ? 'rtl' : 'ltr'}>
          {typing !== null ? <form className="live-type" onSubmit={(e) => { e.preventDefault(); submit(); }}><input autoFocus dir="auto" aria-label="Message" placeholder={fa ? 'بنویس، با صدا جواب می‌دهم' : 'Type, and I will answer aloud'} value={typing} onChange={(e) => setTyping(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setTyping(null); } }} /><button type="submit" className="icon-btn send" aria-label="Send" disabled={!typing.trim()}><ArrowUp /></button></form>
            : v.heard ? <p ref={words} className="live-heard" dir={rtlText(v.heard) ? 'rtl' : 'ltr'} aria-live="polite">{v.heard}</p>
            : v.error ? <p className="live-error" role="alert">{v.error}</p>
            : v.mode === 'loading' ? <Waking lang={st.liveLang} asking={v.asking} />
            : <div className="live-now" role="status">{wave && session ? <Wave s={session} own={speaking} /> : null}{state && <span className={v.mode === 'thinking' || v.mode === 'working' ? 'shimmer' : ''}>{state}</span>}</div>}
        </div>
        <div className="live-tools" dir="ltr">
          <IconBtn label={v.muted ? 'Turn the microphone on (M)' : 'Turn the microphone off (M)'} className={v.muted ? 'is-off' : ''} onClick={() => session?.mute(!v.muted)}>{v.muted ? <MicOff /> : <Mic />}</IconBtn>
          <IconBtn label={typing === null ? 'Type instead' : 'Back to speaking'} aria-pressed={typing !== null} onClick={() => setTyping(typing === null ? '' : null)}><Keyboard /></IconBtn>
          <Pop up align="end" width={270} button={({ toggle, ref, open }) => <IconBtn label="Voice and avatar" aria-expanded={open} onClick={toggle}><span ref={ref} className="anchor"><SlidersHorizontal /></span></IconBtn>}>{(close) => <div className="live-more">
            <div className="line"><span>Language</span><Segmented label="Language" value={st.liveLang} onChange={(liveLang) => { saveSettings({ liveLang }); close(); }} options={[{ id: 'fa', label: 'فارسی' }, { id: 'en', label: 'English' }]} /></div>
            <label className="line"><span>Interrupt by talking<small>Best with headphones</small></span><Switch label="Interrupt by talking" on={st.liveInterrupt} onChange={(liveInterrupt) => saveSettings({ liveInterrupt })} /></label><hr />
            <h6>Avatar</h6><div className="pop-scroll live-figs">{FIGURES.map(([id, name]) => <Item key={id} on={st.avatar === id} onClick={() => saveSettings({ avatar: id })}>{name}</Item>)}</div><hr />
            <Item onClick={() => { close(); go('/settings/live'); }}>All voice and avatar settings</Item></div>}</Pop>
          <span className="gap" />
          {mini && talk.threadId && <Btn className="slim" onClick={() => go(`/c/${talk.threadId}`)}>Back to the chat</Btn>}
          {speaking && <IconBtn label="Interrupt (Space)" onClick={() => session?.interrupt()}><Hand /></IconBtn>}
          <Btn className="live-end" onClick={end}><X />End</Btn>
        </div>
      </motion.div>
    </div>
  );
}
export type { Place };
