import type { VisiStore } from 'visi-react';
import type { ChatMessage } from '../../shared/types';
import { segments } from '../lib/segments';
import { api, attempt, deleteMessage, get, go, onState, send, set, stop, toast } from '../lib/store';
import { Ears, loadVoice, Mouth, type Spoken } from './engine';
import { cut, interrupts, patience, verdict, type Part, type Place } from './script';

export type Mode = 'loading' | 'listening' | 'thinking' | 'speaking' | 'working' | 'muted';
export interface View { mode: Mode; heard: string; saying: string; from: string; error: string; /** The browser is asking whether the microphone may be used. */ asking: boolean; muted: boolean; place: Place; leaving: boolean }
export const START: View = { mode: 'loading', heard: '', saying: '', from: '', error: '', asking: false, muted: false, place: 'center', leaving: false };
const PAUSE = { quick: 350, normal: 750, patient: 1900 } as const;
/** A conversation nobody takes part in any more ends by itself. */
const ALONE = 5 * 60_000;
const HELLO = { fa: ['سلام! گوشم با توست.', 'سلام! بگو، می‌شنوم.', 'سلام! چه خبر؟'], en: ['Hi! I’m listening.', 'Hello! What’s on your mind?', 'Hey, good to hear you.'] };
const textOf = (m: ChatMessage) => m.parts.filter((p) => p.type === 'text').map((p) => p.text).join('\n\n');
/** Things to look at. The avatar makes room for them. */
const SEEN = new Set(['ui', 'react', 'html', 'svg', 'component', 'file', 'edit', 'app']);

/** One voice conversation: who speaks when, what goes to the chat, and what the body does meanwhile. */
export class Session {
  view: View = START;
  private subs = new Set<() => void>(); private ears: Ears; private mouth: Mouth; private off: () => void; private frame = 0; private dead = false;
  private timer?: ReturnType<typeof setTimeout>; private rest?: ReturnType<typeof setTimeout>;
  private read = new Map<string, { at: number; raw: string; over: boolean; shows: boolean }>(); private since = Date.now();
  private nodded = 0; private words = 0; private sending = false; private pinned = false; private ending = false;
  private ducked = 0; private active = performance.now();
  private last?: { text: string; message?: ChatMessage }; private prefix = '';
  private queue: { at: number; kind: Parameters<VisiStore['accent']>[0]; size: number }[] = [];
  /** Times of the last turn, for measuring. */
  times = { turn: 0, text: 0, sound: 0 };

  constructor(public visi: VisiStore, readonly lang: 'fa' | 'en', private where: { threadId?: string; projectId?: string | null }, private leave: () => void) {
    this.mouth = new Mouth(lang, { start: (p) => this.starts(p), quiet: () => this.quiet(), error: (m) => this.put({ error: m }) });
    this.ears = new Ears(lang, { text: (t, s) => this.hears(t, s), error: (m) => this.put({ error: m }) });
    this.off = onState(() => this.watch());
  }
  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
  private put(p: Partial<View>) { if (this.dead) return; this.view = { ...this.view, ...p }; this.subs.forEach((f) => f()); }
  private get fa() { return this.lang === 'fa'; }
  private say(p: Part, from?: string) { this.mouth.say(p, from); }

  async start() {
    try {
      const s = get().settings;
      await Promise.all([this.ears.load(), loadVoice(this.lang)]);
      if (this.dead) return;
      await this.mouth.context.resume();
      // Usually the answer is known and takes no time. When it is not, the user is told what to look for.
      const slow = setTimeout(() => this.put({ asking: true }), 600);
      try { await this.ears.listen(s.liveInterrupt); } finally { clearTimeout(slow); this.put({ asking: false }); }
      if (this.dead) { this.ears.close(); return; }
      this.active = performance.now();
      this.mode('listening');
      this.tick();
      // A greeting only where nothing has been said yet. It also proves that the sound works.
      if (!this.where.threadId) { const l = HELLO[this.lang]; this.say({ text: l[Math.floor(Math.random() * l.length)]!, feel: 'warm', gesture: 'up-nod' }); } else { this.visi.feel('warm', { hold: 2.5 }); this.visi.accent('soft-nod'); }
    } catch (e) {
      const n = (e as Error).name;
      this.put({ error: n === 'NotAllowedError' ? 'The microphone is blocked for this page. Allow it in the browser’s address bar, then start again.' : n === 'NotFoundError' ? 'No microphone was found. Connect one, then start again.' : (e as Error).message });
      this.visi.feel('unsure');
    }
  }
  private mode(mode: Mode) {
    if (mode === this.view.mode) return;
    this.put({ mode });
    if (mode === 'listening') this.visi.listen(); else if (mode === 'thinking' || mode === 'loading') this.visi.think(); else if (mode === 'working') this.visi.work(); else if (mode === 'speaking') this.visi.speak(); else this.visi.idle();
  }
  /** Where it stands. A place the user chose by hand stays. */
  stand(place: Place, byHand = false) { if (byHand) this.pinned = true; if ((byHand || !this.pinned) && place !== this.view.place) this.put({ place }); }

  /* ---------- hearing ---------- */
  private hears(t: string, settled: boolean) {
    if (this.view.muted || this.dead || this.ending) return;
    const n = t.split(/\s+/).filter(Boolean).length, mode = this.view.mode;
    if (n) this.active = performance.now();
    if (this.mouth.busy) {
      if (mode !== 'speaking' || !get().settings.liveInterrupt) return;
      // An "aha" or its own echo is forgotten, so that it does not turn up in the next message.
      if (!interrupts(t, this.mouth.told.slice(-8).map((p) => p.text).join(' '))) { if (settled) this.ears.fresh(); return; }
      this.interrupt(false);
    } else if (mode === 'thinking' && this.last && n >= 2) this.takeBack();
    else if (mode === 'working' && n < 2) return;
    this.put({ heard: `${this.prefix}${t}` });
    clearTimeout(this.timer);
    // Small signs of listening, in the gaps, like a person gives them.
    if (this.view.mode === 'listening' && n > this.words + 5 && performance.now() - this.nodded > 2800) { this.nodded = performance.now(); this.words = n; this.visi.accent(/[؟?]\s*$/.test(t) ? 'tilt' : 'soft-nod', { size: 0.75 }); }
    if (settled && t.trim()) this.timer = setTimeout(() => void this.said(t), patience(`${this.prefix}${t}`, PAUSE[get().settings.livePause]));
  }
  /** The user went on after a pause: the half sentence is taken back and joined with the rest. */
  private takeBack() {
    const l = this.last!;
    this.last = undefined;
    this.prefix = `${l.text.replace(/[.؟?!]\s*$/, '')} `;
    if (l.message) void deleteMessage(l.message);
    this.mode('listening');
  }
  private card() {
    const t = this.where.threadId, leaf = get().threads.find((x) => x.id === t)?.leaf, m = t ? get().messages[t]?.find((x) => x.id === leaf) : undefined;
    return m?.metadata.app?.some((n) => n.state === 'waiting') ? m : undefined;
  }
  private async said(t: string) {
    const text = `${this.prefix}${t}`.trim(), card = this.card(), answer = card ? verdict(text) : null, fa = this.fa;
    this.prefix = ''; this.words = 0;
    this.ears.fresh();
    this.put({ heard: '', saying: '', error: '' });
    if (!card || answer === null) { await this.ask(text); return; }
    const notes = card.metadata.app!;
    if (answer && notes.some((n) => n.state === 'waiting' && n.danger)) { this.say({ text: fa ? 'برای حذف، لطفاً خودت دکمه را بزن.' : 'To delete something, please press the button yourself.', feel: 'warm' }); return; }
    const r = await attempt(() => api<ChatMessage>(`/messages/${card.id}/app`, 'POST', { yes: answer ? notes.flatMap((n, i) => (n.state === 'waiting' ? [i] : [])) : [] }));
    const failed = r?.metadata.app?.some((n) => n.state === 'failed'), on = r?.metadata.app?.some((n) => n.state === 'running');
    this.say(!r || failed ? { text: fa ? 'نشد، روی صفحه نوشته چرا.' : 'That did not work. The screen says why.', feel: 'deflated' } : answer ? { text: on ? (fa ? 'باشه، الان می‌پرسم.' : 'Okay, asking now.') : fa ? 'باشه، انجام شد.' : 'Okay, done.', feel: 'delighted', gesture: 'soft-nod' } : { text: fa ? 'باشه، کاری نکردم.' : 'Okay, I left it as it is.', feel: 'warm' });
  }
  /** Sends one turn. Typed words go the same way as spoken ones. */
  async ask(text: string) {
    const s = get(), id = this.where.threadId, thread = s.threads.find((x) => x.id === id), known = new Set(s.models.map((m) => m.id));
    const model = [s.settings.liveModel, s.picks[0], thread?.model, s.settings.defaultModel].find((m) => m && known.has(m));
    if (this.mouth.busy) this.interrupt(true);
    this.active = performance.now();
    this.times = { turn: performance.now(), text: 0, sound: 0 };
    this.mouth.told = [];
    const mine: NonNullable<Session['last']> = (this.last = { text });
    this.sending = true;
    this.mode('thinking');
    const t = await send({ ...(id && { threadId: id }), projectId: this.where.projectId ?? null, parentId: thread?.leaf ?? null, text, models: model ? [model] : [], live: true, effort: 'low' });
    this.sending = false;
    if (this.dead) return;
    if (!t) { this.last = undefined; this.put({ error: 'The message could not be sent.' }); this.quiet(); return; }
    this.where.threadId = t.id;
    if (!id) { set({ talk: { ...get().talk, threadId: t.id } }); go(`/c/${t.id}`); }
    const user = get().messages[t.id]?.findLast((m) => m.role === 'user');
    if (user) mine.message = user;
    if (this.last !== mine && user) { void deleteMessage(user); return; } // the user went on while it was being sent
    this.watch();
  }

  /* ---------- answering ---------- */
  private watch() {
    const id = this.where.threadId, s = get(), list = id ? s.messages[id] : undefined;
    if (!list || this.dead || this.sending) return;
    let writing = false, tool = false;
    for (const m of list) {
      if (m.role !== 'assistant' || !m.metadata.live || m.created < this.since) continue;
      const r = this.read.get(m.id) ?? { at: 0, raw: '', over: false, shows: false };
      if (!this.read.has(m.id)) this.read.set(m.id, r);
      if (r.over) continue;
      const live = !!s.live[m.id] || m.metadata.status === 'streaming', text = textOf(m);
      if (text.length > r.raw.length) r.raw = text; // the finished message comes back without its marks
      if (live) { writing = true; const p = m.parts[m.parts.length - 1]; tool ||= !!p && (p.type === 'dynamic-tool' || p.type.startsWith('tool-')) && !/^output/.test(p.state ?? ''); }
      const { parts, next } = cut(r.raw, r.at, !live);
      r.at = next;
      if (parts.length) { this.times.text ||= performance.now(); this.last = undefined; parts.forEach((p) => this.say(p, m.id)); }
      if (!r.shows && /^ {0,3}```/m.test(r.raw)) { const list = segments(r.raw, live); r.shows = list.some((x) => SEEN.has(x.type)); if (r.shows) this.stand(this.fa ? 'left' : 'right'); }
      const last = r.raw.match(/^ {0,3}```/gm)?.length ?? 0;
      if (live && last % 2) tool = true; // a chart, a file or a card is being made right now
      if (!live) {
        r.over = true; this.last = undefined;
        if (m.metadata.status === 'error') { this.visi.feel('deflated', { hold: 5 }); this.put({ error: m.metadata.error ?? 'The answer did not arrive.' }); }
      }
    }
    const waits = list.some((m) => m.metadata.live && m.metadata.app?.some((n) => n.state === 'running'));
    if (this.mouth.busy) return;
    if (writing || waits) this.mode(tool || waits ? 'working' : 'thinking');
    else if (this.view.mode === 'thinking' || this.view.mode === 'working') this.quiet();
  }
  private starts(p: Spoken) {
    clearTimeout(this.rest);
    this.active = performance.now();
    if (p.feel) this.visi.feel(p.feel, { over: 0.5, settleMotion: true });
    if (p.bye) this.ending = true;
    if (p.place) this.stand(p.place);
    if (!p.text) return;
    this.times.sound ||= performance.now();
    if (!get().settings.liveInterrupt) this.ears.hold();
    // Back to the middle once an answer has nothing to show.
    const r = p.from ? this.read.get(p.from) : undefined;
    if (r && !r.shows && !p.place && p.from !== this.view.from && r.raw.length < 700) this.stand('center');
    this.mode('speaking');
    this.put({ saying: p.text, from: p.from ?? '', heard: '' });
    // The gesture the assistant chose goes on the strongest word. Lesser ones get small movements.
    const strong = [...p.beats].sort((a, b) => b.size - a.size)[0];
    this.queue = [...p.beats.map((b) => ({ at: b.at, kind: b === strong && p.gesture ? p.gesture : ('small-beat' as const), size: b === strong ? 1 : 0.45 + b.size * 0.35 })), ...(/[?؟]\s*$/.test(p.text) && p.gesture !== 'tilt' ? [{ at: p.end - 0.15, kind: 'up-nod' as const, size: 0.8 }] : [])];
    if (p.gesture && !strong) this.visi.accent(p.gesture);
  }
  private tick = () => {
    if (this.dead) return;
    const t = performance.now();
    if (this.view.mode === 'speaking') {
      this.visi.voice(this.mouth.level());
      while (this.queue[0] && this.queue[0].at - this.mouth.now < 0.3) { const q = this.queue.shift()!; try { this.visi.accent(q.kind, { size: q.size, lead: Math.max(0, q.at - this.mouth.now) }); } catch { /* a gesture is never worth a stop */ } }
      // First it only lowers its voice. Real words stop it, a cough or a closing door does not.
      if (get().settings.liveInterrupt && !this.view.muted) {
        if (!this.ducked && this.ears.voiced) { this.ducked = t; this.mouth.duck(true); } else if (this.ducked && !this.ears.voiced && t - this.ducked > 900) { this.ducked = 0; this.mouth.duck(false); }
      }
    }
    if (this.view.mode === 'listening' && t - this.active > ALONE) { toast('Live ended, because it was quiet for a while'); this.go(); return; }
    this.frame = requestAnimationFrame(this.tick);
  };
  /** Nothing left to say. Go on listening, unless the answer is still being written. */
  private quiet() {
    if (this.dead || this.mouth.busy) return;
    if (this.ending) { this.visi.accent('soft-nod'); setTimeout(() => this.go(), 650); return; }
    const id = this.where.threadId, s = get(), going = this.sending || (id ? s.messages[id]?.some((m) => m.metadata.live && m.created >= this.since && !this.read.get(m.id)?.over && s.live[m.id]) || s.messages[id]?.some((m) => m.metadata.live && m.metadata.app?.some((n) => n.state === 'running')) : false);
    clearTimeout(this.rest);
    this.rest = setTimeout(() => !this.dead && !this.mouth.busy && this.visi.feel(null), 2600);
    this.unduck();
    if (going) { if (this.view.mode === 'speaking') this.mode('thinking'); this.watch(); return; }
    this.active = performance.now();
    if (this.view.muted) { this.mode('muted'); return; }
    // What the microphone caught of the assistant's own voice is thrown away.
    if (!this.view.heard) this.ears.fresh();
    this.words = 0;
    this.mode('listening');
  }
  private unduck() { if (this.ducked) { this.ducked = 0; this.mouth.duck(false); } }
  /** Stops the voice, and the answer behind it. The assistant learns how far the user listened. */
  interrupt(clear = true) {
    const id = this.where.threadId, s = get(), ids = Object.entries(s.live).filter(([, t]) => t === id).map(([m]) => m), from = this.view.from, heard = from ? this.mouth.heard(from) : '';
    this.ducked = 0; this.ending = false; this.queue = [];
    this.mouth.hush();
    for (const m of [...ids, from]) { const r = this.read.get(m); if (r) r.over = true; }
    void (async () => {
      if (ids.length) await stop(ids);
      if (!from) return;
      for (let i = 0; i < 40 && get().live[from]; i++) await new Promise((r) => setTimeout(r, 100));
      await api(`/messages/${from}`, 'PATCH', { heard }).catch(() => {});
    })();
    this.visi.voice(null);
    if (clear) this.ears.fresh();
    this.put({ saying: '', from: '' });
    this.mode(this.view.muted ? 'muted' : 'listening');
    this.visi.feel({ pleasure: 0.35, arousal: 0.35, dominance: -0.3 }, { hold: 1.6, over: 0.25 });
    this.visi.accent('tilt', { size: 0.7 });
  }
  mute(on: boolean) {
    this.put({ muted: on, heard: '' });
    this.active = performance.now();
    clearTimeout(this.timer);
    if (on) { this.ears.hold(); if (this.view.mode === 'listening') this.mode('muted'); } else { this.ears.fresh(); if (this.view.mode === 'muted') this.mode('listening'); }
  }
  /** How loud it is now, and who is speaking. Drawn as the wave in the message box. */
  loudness(): number { const m = this.view.mode; return m === 'speaking' ? this.mouth.level() : m === 'listening' ? Math.min(1, this.ears.level * 8) : 0; }
  /** Steps down behind the message box, then the conversation is over. */
  go() { if (this.dead || this.view.leaving) return; this.mouth.hush(); this.ears.hold(); this.put({ leaving: true, heard: '', saying: '' }); setTimeout(this.leave, 620); }
  close() { this.dead = true; clearTimeout(this.timer); clearTimeout(this.rest); cancelAnimationFrame(this.frame); this.off(); this.ears.close(); this.mouth.close(); }
}
