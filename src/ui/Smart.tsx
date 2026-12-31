import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { around, findPart, sentences, unfinished, unread, worthReading, type Idea } from '../../shared/draft';
import { restOf } from '../../shared/room';
import { rtlText } from '../genui/kit';
import { api, get, useApp } from '../lib/store';
import { ease } from './base';

/* ---------- the text in the message box, and where each letter stands ---------- */
interface Letters { text: string; range: (from: number, to: number) => Range; /** Where the cursor stands. */ cursor: () => number }
function lettersOf(box: HTMLElement): Letters {
  const s = getSelection();
  let text = '', here = -1;
  const at: { node: Text; from: number }[] = [];
  const walk = (n: Node) => n.childNodes.forEach((c) => {
    if (n === box && s?.anchorNode === box && box.childNodes[s.anchorOffset] === c) here = text.length;
    if (c.nodeType === 3) { if (c === s?.anchorNode) here = text.length + s.anchorOffset; at.push({ node: c as Text, from: text.length }); text += c.nodeValue!.replace(/\u00a0/g, ' '); }
    else if (c instanceof HTMLElement) { if (c.matches('.att')) text += '\ufffc'; else if (c.tagName === 'BR') text += '\n'; else { if (/^(DIV|P)$/.test(c.tagName) && text) text += '\n'; walk(c); } }
  });
  walk(box);
  const spot = (i: number, end: boolean) => { const p = at.findLast((x) => (end ? x.from < i : x.from <= i)) ?? at[0]!; return [p.node, Math.min(i - p.from, p.node.length)] as const; };
  return { text, cursor: () => (here < 0 ? text.length : here), range: (a, b) => { const r = document.createRange(); r.setStart(...spot(a, false)); r.setEnd(...spot(b, true)); return r; } };
}
/** One box for each line, in the coordinates of the editor. */
function lines(r: Range, host: DOMRect) {
  const out: { x: number; y: number; w: number; h: number }[] = [];
  for (const c of r.getClientRects()) {
    if (c.width < 1) continue;
    const x = c.left - host.left, y = c.top - host.top, same = out.find((o) => Math.abs(o.y - y) < c.height / 2);
    if (same) { const right = Math.max(same.x + same.w, x + c.width); same.x = Math.min(same.x, x); same.w = right - same.x; } else out.push({ x, y, w: c.width, h: c.height });
  }
  return out;
}
export function atEnd(box: HTMLElement | null) {
  const s = getSelection();
  if (!box || !s?.isCollapsed || !s.anchorNode || !box.contains(s.anchorNode)) return false;
  const r = document.createRange(); r.selectNodeContents(box); r.setStart(s.anchorNode, s.anchorOffset);
  return !r.toString().replace(/[\u200b\n]/g, '') && !r.cloneContents().querySelector('.att');
}
const calm = () => get().settings.motion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- light in the letters ---------- */
/** The browser can colour a piece of text without touching it, so the cursor, Ctrl+Z and the text itself stay as they are. */
const paint = (name: string, r: Range[] | null, over = 0) => { const h = (CSS as any).highlights; if (!h) return false; if (r?.length) { const x = new (window as any).Highlight(...r); x.priority = over; h.set(name, x); } else h.delete(name); return true; };
/** Words that were just taken with Tab turn from grey into text instead of jumping. */
let fresh: ReturnType<typeof setTimeout> | undefined;
export function warm(box: HTMLElement, n: number) {
  const l = lettersOf(box), end = l.text.replace(/\n$/, '').length;
  if (calm() || n < 1 || end < n || !paint('draft-new', [l.range(end - n, end)])) return;
  box.classList.remove('is-taking'); void box.offsetWidth; box.classList.add('is-taking');
  clearTimeout(fresh); fresh = setTimeout(() => { paint('draft-new', null); box.classList.remove('is-taking'); }, 650);
}
interface Letter { el: HTMLElement; a: number; b: number; /** When the light reaches it, 0 to 1. */ at: number; lit: number }
interface Run { words: string; find: (text: string) => [number, number] | null; idea?: Idea; el: HTMLElement; letters: Letter[]; begin: number; time: number; hold: number; show: number; out?: boolean }
const PASS = 560, SLOW = 1600, REST = 700, grapheme = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter() : null;
/** Joined letters, as in Persian, only stay in shape as a whole word. Very long sentences move word by word too. */
const pieces = (words: string) => [...words.matchAll(/[^\s\ufffc]+/g)].flatMap((w) => { if (words.length > 480 || /[\u0590-\u08ff\ufb1d-\ufeff]/.test(w[0])) return [{ a: w.index, t: w[0] }]; let a = w.index; return (grapheme ? [...grapheme.segment(w[0])].map((x) => x.segment) : [...w[0]]).map((t) => { const p = { a, t }; a += t.length; return p; }); });
/** Slow, quick, slow: the moment at which an ease-in-out movement has come this far. */
const moment = (far: number) => (far < 0.5 ? Math.sqrt(far / 2) : 1 - Math.sqrt((1 - far) / 2));
/**
 * The light in the letters. A new sentence is passed once, one sentence after the other, and its letters grow a little under the
 * light. Parts that could be better take on a hint of the primary colour, and a slower light passes them again and again, without growing. The letters are copies that stand exactly on the
 * real ones, which are hidden for that time: the text, the cursor and Ctrl+Z never notice.
 */
class Light {
  private runs: Run[] = []; private queue: string[] = []; private ideas: Idea[] = []; private hot: Idea | null = null; private frame = 0; private last = 0; private still = false;
  constructor(private box: HTMLElement, private layer: HTMLElement) {}
  /** Sentences that are being read now. */
  read(list: string[]) { if (calm()) return; this.queue.push(...list); this.go(); }
  mark(ideas: Idea[], hot: Idea | null) {
    this.ideas = ideas; this.hot = hot;
    if (calm()) { const t = lettersOf(this.box); paint('draft-still', ideas.flatMap((i) => { const p = findPart(t.text, i.from); return p ? [t.range(...p)] : []; })); return; }
    this.still = false;
    for (const r of this.runs) if (r.idea) r.out = !ideas.includes(r.idea);
    this.go();
  }
  /** The text or the size of the box has changed: every letter goes to its new place, and what is gone from the text goes out. */
  place() {
    if (calm()) return this.mark(this.ideas, this.hot);
    if (!this.runs.length) return;
    const l = lettersOf(this.box), was = this.runs.length;
    this.runs = this.runs.filter((r) => { const at = r.find(l.text); if (at && l.text.slice(...at) === r.words) return true; r.el.remove(); return false; });
    this.put(this.runs, l);
    if (was !== this.runs.length) this.go();
  }
  scroll() { for (const r of this.runs) r.el.style.transform = `translateY(${-this.box.scrollTop}px)`; }
  /** A part is about to be replaced. What stands before it goes on shining, everything behind it is about to move. */
  hold(from: number) {
    const t = lettersOf(this.box).text;
    this.still = true; this.queue = [];
    this.runs = this.runs.filter((r) => { if (r.idea && !r.out && (r.find(t)?.[1] ?? Infinity) <= from) return true; r.el.remove(); return false; });
    this.veil();
  }
  /** The words have arrived: the parts behind go on in the same moment and in the same colour. */
  resume(ideas: Idea[]) { if (calm()) return; this.ideas = ideas; this.still = false; this.start(performance.now(), 1); this.go(); }
  private veil() { const l = lettersOf(this.box); paint('draft-lit', this.runs.flatMap((r) => { const at = r.find(l.text); return at ? [l.range(...at)] : []; }), 1); }
  stop() { cancelAnimationFrame(this.frame); this.frame = 0; this.queue = []; this.runs.forEach((r) => r.el.remove()); this.runs = []; paint('draft-lit', null); paint('draft-still', null); }
  private put(list: Run[], l: Letters) {
    const host = this.layer.getBoundingClientRect(), down = this.box.scrollTop;
    const spots = list.map((r) => { const from = r.find(l.text)![0]; return r.letters.map((x) => l.range(from + x.a, from + x.b).getClientRects()[0]); });
    list.forEach((r, i) => r.letters.forEach((x, k) => { const q = spots[i]![k]; if (q) Object.assign(x.el.style, { left: `${q.left - host.left}px`, top: `${q.top - host.top + down}px`, lineHeight: `${q.height}px` }); }));
    this.scroll();
    paint('draft-lit', this.runs.map((r) => l.range(...r.find(l.text)!)), 1);
  }
  private begin(words: string, find: Run['find'], now: number, idea?: Idea, show = 0) {
    const el = document.createElement('div'), list = pieces(words), dir = getComputedStyle(this.box).direction, n = words.length;
    if (!list.length) return;
    el.className = `sm-run${idea ? ' is-idea' : ''}`;
    const run: Run = { words, find, ...(idea && { idea }), el, begin: idea ? now + 250 : now, time: idea ? Math.max(1800, Math.min(5200, 1300 + n * 26)) : Math.max(650, Math.min(2800, 350 + n * 16)), hold: 0, show: idea ? show : 1, letters: list.map(({ a, t }) => { const s = document.createElement('span'); s.textContent = t; s.dir = dir; el.append(s); return { el: s, a, b: a + t.length, at: moment((a + t.length / 2) / n), lit: 0 }; }) };
    if (show) el.style.setProperty('--t', '1');
    this.runs.push(run); this.put([run], lettersOf(this.box)); this.layer.append(el);
  }
  private go() { if (!this.frame) { this.last = performance.now(); this.frame = requestAnimationFrame(this.tick); } }
  private start(now: number, show = 0) {
    if (this.still) return;
    // The next sentence begins when the light has reached the end of the one before.
    while (this.queue.length && !this.runs.some((r) => !r.idea && now - r.begin < r.time)) {
      const words = this.queue.shift()!, find = (t: string): [number, number] | null => { const s = sentences(t).find((x) => seen(x.text) === words); return s ? [s.from, s.to] : null; }, t = lettersOf(this.box).text, at = find(t);
      if (at) this.begin(t.slice(...at), find, now);
    }
    // A part begins to shine when its sentence has been read to the end.
    for (const idea of this.ideas) {
      if (this.runs.some((r) => r.idea === idea || (!r.idea && findPart(r.words, idea.from))) || this.queue.some((w) => findPart(w, idea.from))) continue;
      const t = lettersOf(this.box).text, find = (x: string) => findPart(x, idea.from), at = find(t);
      if (at) this.begin(t.slice(...at), find, now, idea, show);
    }
  }
  private tick = () => {
    const now = performance.now(), dt = Math.min(60, now - this.last), near = (ms: number) => 1 - Math.exp(-dt / ms);
    this.last = now; this.frame = 0;
    this.start(now);
    const before = this.runs.length;
    this.runs = this.runs.filter((r) => {
      const past = now - r.begin, pass = r.idea ? SLOW : PASS, over = past > r.time + pass;
      if (r.idea) {
        r.hold += ((r.idea === this.hot ? 1 : 0) - r.hold) * near(180); r.show += ((r.out ? 0 : 1) - r.show) * near(r.out ? 180 : 380);
        const t = (r.show * (1 + r.hold)).toFixed(3); if (r.el.style.getPropertyValue('--t') !== t) r.el.style.setProperty('--t', t);
      }
      for (const x of r.letters) { // Under the mouse the light spreads evenly over the whole part.
        const far = (past - x.at * r.time) / pass, wave = far > 0 && far < 1 ? Math.sin(Math.PI * far) ** 2 : 0, lit = (wave * (1 - r.hold) + 0.4 * r.hold) * r.show; if (Math.abs(lit - x.lit) > 0.004 || (!lit && x.lit)) { x.lit = lit; x.el.style.setProperty('--g', lit.toFixed(3)); } }
      if (r.idea && !r.out) { if (past > r.time + SLOW + REST) r.begin = now; return true; }
      if (r.idea ? r.show > 0.02 : !over) return true;
      r.el.remove(); return false;
    });
    if (before !== this.runs.length) this.veil();
    if (this.runs.length || this.queue.length || (this.ideas.length && !this.still)) this.frame = requestAnimationFrame(this.tick);
  };
}
/** A file in the sentence is one sign in the box and a word for whoever reads it. */
const seen = (s: string) => s.replace(/\ufffc/g, '[file]');
const lights = new WeakMap<HTMLElement, Light>();

/* ---------- replacing a part ---------- */
let settle: (() => void) | undefined, expected = '';
const bare = (s: string) => s.replace(/\n$/, ''), SOFT = 'cubic-bezier(0.22, 1, 0.36, 1)';
/**
 * The text changes at once, and copies of the words show the way there: the old ones dissolve, the words behind them glide to
 * their new places, and the new ones light up one after the other. Typing ends it at once.
 */
async function swap(box: HTMLElement, layer: HTMLElement, idea: Idea, others: Idea[]): Promise<'typed' | 'done' | 'gone'> {
  settle?.();
  const l = lettersOf(box), at = findPart(l.text, idea.from), light = lights.get(box);
  if (!at) return 'gone';
  light?.hold(at[0]);
  const moving = !calm() && !!(CSS as any).highlights, stage = document.createElement('div'), dir = getComputedStyle(box).direction, high = box.offsetHeight;
  let host = layer.getBoundingClientRect(), over = false;
  stage.className = 'sm-stage';
  settle = () => { over = true; light?.resume(others); paint('draft-veil', null); stage.remove(); box.style.overflow = ''; settle = undefined; };
  /** Every word that can be seen, with its place. A part that shines keeps its colour on the way. */
  const cast = (l: Letters, from: number, to: number, lit = others.flatMap((o) => { const p = findPart(l.text, o.from); return p ? [p] : []; })) => [...l.text.slice(from, to).matchAll(/[^\s\ufffc]+/g)].slice(0, 220).map((w) => { const a = from + w.index, range = l.range(a, a + w[0].length), q = range.getClientRects()[0]; return { word: w[0], range, x: q ? q.left - host.left : 0, y: q ? q.top - host.top : 0, h: q?.height ?? 0, seen: !!q && q.bottom > host.top - 40 && q.top < host.bottom + 200, lit: lit.some((p) => a >= p[0] && a < p[1]) }; });
  type Word = ReturnType<typeof cast>[number];
  const play = (w: Word, frames: Keyframe[], o: KeyframeAnimationOptions, found = false) => { const s = document.createElement('span'); s.textContent = w.word; s.dir = dir; s.style.left = `${w.x}px`; s.style.top = `${w.y}px`; s.style.lineHeight = `${w.h}px`; if (w.lit || found) s.className = 'is-found'; stage.append(s); return s.animate(frames, { fill: 'both', ...o }).finished.catch(() => {}); };
  const old = moving ? cast(l, ...at) : [], behind = moving ? cast(l, at[1], l.text.length) : [];
  // The cursor goes back to where it stood, counted from the end of the text.
  const s = getSelection()!, cursor = l.cursor();
  box.focus({ preventScroll: true });
  s.removeAllRanges(); s.addRange(l.range(...at));
  document.execCommand('insertText', false, idea.to);
  const after = lettersOf(box), from = at[0], to = from + idea.to.length;
  expected = bare(after.text); // the change itself does not count as typing
  // Whoever clicked on the part goes on writing at the end.
  if (cursor < from) { const r = after.range(cursor, cursor + 1); r.collapse(true); s.removeAllRanges(); s.addRange(r); } else { const r = document.createRange(), put = cursor > at[1] && cursor < l.text.length ? cursor + after.text.length - l.text.length : -1; if (put > 0) { r.setStart(after.range(put - 1, put).endContainer, after.range(put - 1, put).endOffset); r.collapse(true); } else { r.selectNodeContents(box); r.collapse(false); } s.removeAllRanges(); s.addRange(r); }
  if (moving) {
    const grown = box.offsetHeight;
    host = layer.getBoundingClientRect();
    const put = cast(after, from, to), then = cast(after, to, after.text.length), pairs = then.flatMap((w, i) => { const o = behind[i]; return o?.word === w.word && (w.seen || o.seen) && (w.lit || Math.abs(o.x - w.x) + Math.abs(o.y - w.y) > 0.5) ? [[o, w] as const] : []; }), fresh = put.filter((w) => w.seen);
    paint('draft-veil', [...fresh, ...pairs.map((p) => p[1])].map((w) => w.range), 2);
    layer.append(stage);
    if (Math.abs(grown - high) > 2) { box.style.overflow = 'hidden'; box.animate([{ height: `${high}px` }, { height: `${grown}px` }], { duration: 460, easing: SOFT }); }
    const gone = (w: Word, i: number, hot: boolean) => play(w, [{ opacity: 1, filter: 'blur(0)', transform: 'none' }, { opacity: 0, filter: 'blur(6px)', transform: hot ? 'translateY(-5px)' : 'none' }], { duration: hot ? 300 : 160, delay: hot ? Math.min(i * 14, (120 * i) / old.length) : 0, easing: 'ease-out' }, hot);
    old.filter((w) => w.seen).forEach((w, i) => void gone(w, i, true));
    await Promise.all([
      ...pairs.flatMap(([o, w]) => (Math.abs(o.y - w.y) < 3
        ? [play(w, [{ transform: `translateX(${o.x - w.x}px)` }, { transform: 'none' }], { duration: 560, easing: SOFT })]
        : [gone(o, 0, false), play(w, [{ opacity: 0, transform: `translateX(${dir === 'rtl' ? 12 : -12}px)` }, { opacity: 1, transform: 'none' }], { duration: 480, delay: 130, easing: SOFT })])),
      ...fresh.map((w, i) => play(w, [{ opacity: 0, filter: 'blur(6px)', transform: 'translateY(5px)', color: 'var(--ink)', textShadow: '0 0 16px var(--sm-aura)' }, { opacity: 1, filter: 'blur(0)', transform: 'none', color: 'var(--ink)', textShadow: '0 0 16px var(--sm-aura)', offset: 0.45 }, { opacity: 1, filter: 'blur(0)', transform: 'none', color: 'var(--sm-rest)', textShadow: '0 0 16px transparent' }], { duration: 780, delay: 110 + Math.min(i * 28, (360 * i) / fresh.length), easing: 'cubic-bezier(0.3, 0.6, 0.3, 1)' })),
    ]);
  }
  if (over) return 'typed';
  settle?.();
  return 'done';
}

/* ---------- smart prompt ---------- */
const PAUSE = 1100, LONGEST = 9000, GAP = 2500;
const key = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
/** What is known about each draft, also after a look at another chat: a sentence that was read is not read again until its words change. */
const books = new Map<string, { read: Set<string>; left: Set<string>; ideas: Idea[] }>();
export interface Smart { ideas: Idea[]; /** The sentences that are being read now. */ reading: string[] | null; busy: boolean; apply: (i: Idea) => Promise<void>; all: () => Promise<void>; drop: (i?: Idea) => void; first: () => boolean }
/** Reads what is new in the draft whenever the writer pauses, and finished sentences also while they go on. */
export function useSmart(box: () => HTMLElement | null, layer: RefObject<HTMLDivElement | null>, text: string, o: { id: string; threadId?: string; off: boolean }): Smart {
  if (!books.has(o.id)) books.set(o.id, { read: new Set(), left: new Set(), ideas: [] });
  const book = books.get(o.id)!, on = useApp((s) => s.settings.smart) && !o.off, model = useApp((s) => s.picks[0]), [ideas, setIdeas] = useState<Idea[]>(book.ideas), [reading, setReading] = useState<string[] | null>(null), [busy, setBusy] = useState(false);
  const since = useRef(0), last = useRef(0), typed = useRef(0), ask = useRef<AbortController | null>(null), work = useRef(false);
  const now = () => { const b = box(); return b ? lettersOf(b).text.replace(/\n$/, '') : ''; };
  useEffect(() => { typed.current = Date.now(); }, [text]);
  useEffect(() => { book.ideas = ideas; }, [ideas]);
  useEffect(() => {
    if (work.current) { if (now() !== expected) settle?.(); return; }
    const t = now();
    if (!text.trim()) { book.read.clear(); book.left.clear(); }
    // State is only touched when it really changes. A redraw asked for with every key piles up when keys come very fast.
    if (ideas.some((i) => !findPart(t, i.from))) setIdeas((l) => l.filter((i) => findPart(t, i.from)));
    if (!on || !model || !worthReading(t)) { since.current = 0; ask.current?.abort(); if (reading) setReading(null); if (!on && ideas.length) setIdeas([]); return; }
    // One answer at a time. What was added in the meantime comes next.
    if (reading || !unread(seen(t), book.read).length) { since.current = 0; return; }
    since.current ||= Date.now();
    const timer = setTimeout(async () => {
      const draft = seen(now()), going = Date.now() - typed.current < PAUSE - 100, all = unread(draft, book.read), open = sentences(draft).at(-1);
      // While someone is still writing, the sentence they are in is left alone.
      const list = going ? all.filter((s) => s.key !== open?.key) : all;
      if (document.hidden || !worthReading(draft) || !list.length) return;
      since.current = 0;
      if (list.every((s) => s.text.split(/\s+/).length < 3)) { list.forEach((s) => book.read.add(s.key)); return; }
      const mine = (ask.current = new AbortController());
      last.current = Date.now(); setReading(list.map((s) => s.text));
      try {
        const r = await fetch('/api/draft/ideas', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...(o.threadId && { threadId: o.threadId }), model, text: draft, only: list.map((s) => s.key) }), signal: mine.signal }), { ideas: found } = (await r.json()) as { ideas: Idea[] }, t = now();
        // What is shining already stays as it is, so nothing flickers under the hand. What was turned down does not come back.
        if (found?.length) setIdeas((old) => {
          const keep = old.filter((i) => findPart(t, i.from)), spots = keep.map((i) => findPart(t, i.from)!);
          for (const i of found) { const p = findPart(t, i.from); if (p && !book.left.has(key(i.from)) && !spots.some((x) => p[0] < x[1] && x[0] < p[1])) { keep.push(i); spots.push(p); } }
          return keep.sort((a, b) => findPart(t, a.from)![0] - findPart(t, b.from)![0]).slice(0, 6);
        });
      } catch { /* there is no answer: writing is never disturbed */ } finally { if (!mine.signal.aborted) list.forEach((s) => book.read.add(s.key)); if (ask.current === mine) setReading(null); }
    }, Math.max(last.current + GAP - Date.now(), Math.min(PAUSE, since.current + LONGEST - Date.now()), 0));
    return () => clearTimeout(timer);
  }, [text, on, model, busy, reading]);
  useEffect(() => () => { ask.current?.abort(); settle?.(); }, []);
  const run = async (list: Idea[]) => {
    const b = box(), l = layer.current;
    if (work.current || !b || !l) return;
    work.current = true; setBusy(true);
    try {
      for (const i of list) {
        setIdeas((x) => x.filter((y) => y !== i)); book.left.add(key(i.from));
        const end = await swap(b, l, i, list === ideas ? ideas.slice(ideas.indexOf(i) + 1) : ideas.filter((x) => x !== i));
        // A sentence that was just improved is finished too.
        for (const k of around(seen(now()), i.to)) book.read.add(k);
        if (end === 'typed') break;
      }
    } finally { work.current = false; setBusy(false); }
  };
  return { ideas, reading, busy, apply: (i) => run([i]), all: () => run(ideas), drop: (i) => { (i ? [i] : ideas).forEach((x) => book.left.add(key(x.from))); setIdeas((l) => (i ? l.filter((x) => x !== i) : [])); }, first: () => { if (!ideas[0] || work.current) return false; void run([ideas[0]]); return true; } };
}

/** Wakes the helper with the first letters, so that it is there when it is needed. */
export function useReady(text: string) {
  const on = useApp((s) => s.settings.smart || s.settings.complete), model = useApp((s) => s.picks[0]), begun = text.trim().length > 2;
  useEffect(() => { if (on && begun && model) void api('/draft/ready', 'POST', { model }).catch(() => {}); }, [on, begun, model]);
}
/** Light passes over each new sentence while it is read. What could be better goes on shining, and shows its new wording when the mouse rests on it. */
export function Glow({ box, layer, smart, text }: { box: () => HTMLElement | null; layer: RefObject<HTMLDivElement | null>; smart: Smart; text: string }) {
  const [spots, setSpots] = useState<{ idea: Idea; lines: ReturnType<typeof lines> }[]>([]), [open, setOpen] = useState<Idea | null>(null), [near, setNear] = useState<Idea | null>(null), [size, setSize] = useState({ w: 0, h: 0 }), shut = useRef<ReturnType<typeof setTimeout>>(undefined), latest = useRef(spots), run = useRef(smart), light = useRef<Light>(undefined);
  latest.current = spots; run.current = smart;
  const measure = () => {
    const b = box(), l = layer.current;
    if (!b || !l) return;
    const host = l.getBoundingClientRect(), t = lettersOf(b);
    // Nothing is drawn again while the places stay the same: this runs with every key.
    setSize((o) => (o.w === host.width && o.h === host.height ? o : { w: host.width, h: host.height }));
    const found = smart.ideas.flatMap((idea) => { const p = findPart(t.text, idea.from); return p ? [{ idea, lines: lines(t.range(...p), host) }] : []; });
    setSpots((o) => (o.length === found.length && o.every((x, i) => x.idea === found[i]!.idea && JSON.stringify(x.lines) === JSON.stringify(found[i]!.lines)) ? o : found));
  };
  useLayoutEffect(measure, [smart.ideas, text]);
  useEffect(() => { const b = box(), l = layer.current; if (!b || !l) return; const n = (light.current = new Light(b, l)); lights.set(b, n); return () => n.stop(); }, []);
  useLayoutEffect(() => { light.current?.place(); }, [text]);
  useEffect(() => { if (smart.reading) light.current?.read(smart.reading); }, [smart.reading]);
  useEffect(() => { if (!smart.busy) light.current?.mark(smart.ideas, open ?? near); }, [smart.ideas, smart.busy, open, near]);
  useEffect(() => {
    const b = box();
    if (!b) return;
    const moved = () => { measure(); if (!run.current.busy) light.current?.place(); }, again = () => { measure(); light.current?.scroll(); }, o = new ResizeObserver(moved); o.observe(b); b.addEventListener('scroll', again); document.fonts?.addEventListener?.('loadingdone', moved);
    return () => { o.disconnect(); b.removeEventListener('scroll', again); document.fonts?.removeEventListener?.('loadingdone', moved); };
  }, [smart.ideas]);
  useEffect(() => {
    const b = box();
    if (!b) return;
    const hit = (e: MouseEvent) => { const host = layer.current!.getBoundingClientRect(), x = e.clientX - host.left, y = e.clientY - host.top; return latest.current.find((s) => s.lines.some((l) => x >= l.x - 3 && x <= l.x + l.w + 3 && y >= l.y - 3 && y <= l.y + l.h + 3))?.idea ?? null; };
    // Only a mouse that rests on a part opens its card, not one that passes over it.
    let aim: Idea | null = null, wait: ReturnType<typeof setTimeout> | undefined;
    const move = (e: PointerEvent) => { if (e.pointerType !== 'mouse' || e.buttons) return; const i = hit(e); b.style.cursor = i ? 'pointer' : ''; if (i === aim) return; aim = i; setNear(i); clearTimeout(wait); if (i) { clearTimeout(shut.current); wait = setTimeout(() => setOpen(i), 180); } else later(); };
    const leave = (e: PointerEvent) => { if (e.pointerType !== 'mouse') return; aim = null; setNear(null); clearTimeout(wait); later(); };
    // On a phone the first tap shows the new wording. With a mouse it is showing already.
    const click = (e: MouseEvent) => { const i = hit(e); if (!i) setOpen(null); if (!i || !getSelection()?.isCollapsed) return; if ((e as PointerEvent).pointerType === 'touch' || matchMedia('(hover: none)').matches) setOpen(i); else { clearTimeout(wait); aim = null; setNear(null); setOpen(null); b.style.cursor = ''; void run.current.apply(i); } };
    b.addEventListener('pointermove', move); b.addEventListener('pointerleave', leave); b.addEventListener('click', click);
    return () => { clearTimeout(wait); setNear(null); b.style.cursor = ''; b.removeEventListener('pointermove', move); b.removeEventListener('pointerleave', leave); b.removeEventListener('click', click); };
  }, [spots.length > 0]);
  const later = () => { clearTimeout(shut.current); shut.current = setTimeout(() => setOpen(null), 220); };
  useEffect(() => { if (open) setOpen(null); }, [text]);
  const shown = open && spots.find((s) => s.idea === open), top = shown?.lines.filter((l) => l.y > -l.h && l.y < size.h)[0], wide = Math.min(400, size.w - 16), n = smart.ideas.length, fa = !!shown && rtlText(shown.idea.to);
  return <>
    <div ref={layer} className="sm-layer" aria-hidden />
    <span className="ghost-say" role="status">{n > 0 && !smart.busy ? `${n === 1 ? 'One part' : `${n} parts`} of your message could be clearer. Alt + Enter improves the first.` : ''}</span>
    <AnimatePresence>{shown && top && <motion.div key={shown.idea.from} className="sm-card glass" dir={fa ? 'rtl' : 'ltr'} style={{ width: wide, left: Math.max(8, Math.min(top.x + top.w / 2 - wide / 2, size.w - wide - 8)), bottom: size.h - top.y + 9 }} initial={{ opacity: 0, y: 7, scale: 0.985 }} animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.34, ease } }} exit={{ opacity: 0, y: 4, transition: { duration: 0.2, ease } }} onPointerEnter={() => clearTimeout(shut.current)} onPointerLeave={(e) => e.pointerType === 'mouse' && later()} onPointerDown={(e) => e.preventDefault()}>
      <button type="button" className="sm-take" onClick={() => { setOpen(null); void smart.apply(shown.idea); }}><small>{shown.idea.why}</small><span>{shown.idea.to}</span><em>{fa ? 'برای جایگزینی بزنید' : 'Click to replace'}</em></button>
      {n > 1 && <button type="button" className="sm-all" onClick={() => { setOpen(null); void smart.all(); }}>{fa ? `بهتر کردن هر ${n.toLocaleString('fa')} بخش` : `Improve all ${n}`}</button>}
      <button type="button" className="sm-no" aria-label="Keep my wording" onClick={() => { setOpen(null); smart.drop(shown.idea); }}><X /></button>
    </motion.div>}</AnimatePresence>
  </>;
}

/* ---------- the end of the sentence ---------- */
/** Asks for the rest shortly after the last key, and shows it only while the cursor stands at the end. */
export function useRest(box: () => HTMLElement | null, text: string, o: { threadId?: string; off: boolean }) {
  const on = useApp((s) => s.settings.complete) && !o.off, model = useApp((s) => s.picks[0]), [full, setFull] = useState(''), [end, setEnd] = useState(true), mute = useRef<string | null>(null);
  const t = text.replace(/\n$/, '');
  useEffect(() => { const f = () => setEnd(atEnd(box())); document.addEventListener('selectionchange', f); return () => document.removeEventListener('selectionchange', f); }, []);
  useEffect(() => {
    if (!t.trim()) mute.current = null;
    const quiet = mute.current !== null && t.startsWith(mute.current) && !/[.!?؟\n]/.test(t.slice(mute.current.length));
    if (!on || quiet || !model || !unfinished(t) || (full && restOf(full, t))) return;
    const stop = new AbortController(), timer = setTimeout(async () => {
      const b = box();
      if (!b || document.hidden || document.activeElement !== b || !atEnd(b) || b.scrollHeight > b.clientHeight + 2) return;
      try { const r = await fetch('/api/draft/rest', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...(o.threadId && { threadId: o.threadId }), model, text: t }), signal: stop.signal }), { rest } = await r.json(); if (rest && !stop.signal.aborted) setFull(t + rest); } catch { /* the writer went on */ }
    }, 420);
    return () => { clearTimeout(timer); stop.abort(); };
  }, [t, on, model, full]);
  return { rest: on && end && full && t ? restOf(full, t) : '', hide: () => { mute.current = t; setFull(''); } };
}
