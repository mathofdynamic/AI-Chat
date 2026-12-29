import { AnimatePresence, motion, Reorder } from 'motion/react';
import { AlignCenter, AlignLeft, AlignRight, AlignVerticalJustifyCenter, ArrowDownToLine, ArrowUpToLine, Bold, ChartColumn, ChevronDown, Circle, Copy, Image as Picture, ImagePlus, LayoutTemplate, MessageSquarePlus, Minus, MoveRight, NotebookText, Palette, Pencil, Plus, Redo2, Shapes, Square, Star, Table2, Trash2, Type, Undo2, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cleanEl, color, H, layout, themeOf, THEMES, W, type SlideIdea } from '../../shared/deck';
import { shortId, type Anchor, type DeckData, type El, type FileComment, type Slide } from '../../shared/files';
import { ease, IconBtn, Item, Pop } from '../ui/base';
import { ChartEditor } from './ChartEditor';
import { ICON } from './icons';
import { readRich, Rich } from './rich';
import { box, Element, SlideView, TableEl, useWidth } from './Slide';
import { change, pickPicture, redo, sendPicture, undo } from './state';
import type { EditorProps } from './Work';

const mint = () => shortId('e');
const SWATCHES = ['ink', 'muted', 'accent', 'bg', 'surface', 'line', 'soft', 'onAccent'];
const SAMPLE: [string, SlideIdea][] = [['Blank', { layout: 'free' }], ['Title', { layout: 'title', title: 'Title', subtitle: 'A line below it' }], ['Section', { layout: 'section', title: 'New part' }], ['Points', { layout: 'bullets', title: 'What matters', points: ['First point', 'Second point', 'Third point'] }], ['Cards', { layout: 'cards', title: 'Three ideas', points: [{ title: 'One', text: 'Explain it here', icon: 'star' }, { title: 'Two', text: 'Explain it here', icon: 'bulb' }, { title: 'Three', text: 'Explain it here', icon: 'target' }] }], ['Numbers', { layout: 'numbers', title: 'In numbers', points: [{ value: '42%', title: 'First number' }, { value: '3x', title: 'Second number' }] }], ['Chart', { layout: 'chart', title: 'What the numbers say', chart: { type: 'column', labels: ['A', 'B', 'C'], series: [{ name: 'Series', values: [3, 5, 4] }] }, text: 'The takeaway' }], ['Picture', { layout: 'image', title: 'Title', text: 'Some words beside the picture', picture: 'Your picture' }], ['Quote', { layout: 'quote', quote: 'Words worth repeating', by: 'Name' }], ['Steps', { layout: 'steps', title: 'How it works', points: [{ title: 'First', text: 'What happens' }, { title: 'Then', text: 'What happens' }, { title: 'Finally', text: 'What happens' }] }]];
type Hold = { x: number; y: number; w: number; h: number };
const unite = (l: Hold[]): Hold => { const x = Math.min(...l.map((e) => e.x)), y = Math.min(...l.map((e) => e.y)); return { x, y, w: Math.max(...l.map((e) => e.x + e.w)) - x, h: Math.max(...l.map((e) => e.y + e.h)) - y }; };
const GRIPS = [[0, 0], [0.5, 0], [1, 0], [1, 0.5], [1, 1], [0.5, 1], [0, 1], [0, 0.5]] as const;
let clip: El[] = [];

export function DeckEditor({ id, file, mode, comments, focus, onDraft, onFocus, draft, tools, present, onPresent }: EditorProps & { present: boolean; onPresent: (v: boolean) => void }) {
  const d = file.data as DeckData, t = themeOf(d), rtl = d.dir === 'rtl', [at, setAt] = useState(d.slides[0]?.id ?? ''), s = d.slides.find((x) => x.id === at) ?? d.slides[0], [picked, pick] = useState<string[]>([]), [typing, setTyping] = useState<string | null>(null), [guides, setGuides] = useState<{ x?: number; y?: number }>({}), [area, setArea] = useState<Hold | null>(null), [notes, setNotes] = useState(false), [chart, setChart] = useState<string | null>(null);
  const [room, rw, rh] = useWidth<HTMLDivElement>(), stage = useRef<HTMLDivElement>(null), words = useRef<HTMLDivElement>(null), k = Math.max(0.1, Math.min((rw - 48) / W, (rh - 48) / H, 1.4)), els = s?.elements.filter((e) => picked.includes(e.id)) ?? [], one = els.length === 1 ? els[0]! : undefined;
  const put = (f: (x: Slide) => Slide, tag = '') => change(id, (n: DeckData) => ({ ...n, slides: n.slides.map((x) => (x.id === s?.id ? f(x) : x)) }), tag), edit = (ids: string[], p: Record<string, unknown> | ((e: El) => El), tag = '') => put((x) => ({ ...x, elements: x.elements.map((e) => (ids.includes(e.id) ? (typeof p === 'function' ? p(e) : ({ ...e, ...p } as El)) : e)) }), tag);
  const add = (e: Record<string, unknown>) => { const n = cleanEl({ ...e, id: mint() }, mint); if (n) { put((x) => ({ ...x, elements: [...x.elements, n] })); pick([n.id]); } return n; };
  const open = useMemo(() => comments.filter((c) => c.state !== 'done'), [comments]), here = open.filter((c) => c.anchor.slide === s?.id);
  useEffect(() => { pick([]); setTyping(null); }, [at]);
  useEffect(() => { if (focus) { const c = comments.find((x) => x.id === focus); if (c?.anchor.slide && d.slides.some((x) => x.id === c.anchor.slide)) setAt(c.anchor.slide); } }, [focus]);
  // After a change by the AI, show the slide it happened on.
  useEffect(() => { const u = file.fresh.units; if (!u.length || Date.now() - file.fresh.at > 3000) return; const x = d.slides.find((y) => u.includes(y.id)) ?? d.slides.find((y) => y.elements.some((e) => u.includes(e.id))); if (x) setAt(x.id); }, [file.fresh.at, file.outside]);
  const fresh = Date.now() - file.fresh.at < 3000 ? file.fresh.units : [];
  const point = (e: { clientX: number; clientY: number }) => { const b = stage.current!.getBoundingClientRect(); return { x: ((e.clientX - b.left) / b.width) * W, y: ((e.clientY - b.top) / b.height) * H }; }, screen = (r: Hold) => { const b = stage.current!.getBoundingClientRect(), q = b.width / W; return new DOMRect(b.left + r.x * q, b.top + r.y * q, r.w * q, r.h * q); };
  const labelOf = (l: El[]) => (l.map((e) => (e.type === 'text' ? e.text.replace(/\*/g, '') : e.type === 'chart' ? e.chart.title || 'Chart' : e.type === 'image' ? e.alt || 'Picture' : e.type === 'table' ? 'Table' : '')).filter(Boolean).join(', ') || `Slide ${d.slides.indexOf(s!) + 1}`).replace(/\s+/g, ' ').slice(0, 90);
  const talk = (l: El[], r?: Hold) => { const a: Anchor = { slide: s!.id, ...(l.length && { units: l.map((e) => e.id) }), ...(r && { rect: r }), label: l.length ? labelOf(l) : r ? 'An empty area' : `Slide ${d.slides.indexOf(s!) + 1}` }; onDraft(a, screen(r ?? (l.length ? unite(l) : { x: 0, y: 0, w: W, h: H }))); };

  const drag = (e: React.PointerEvent, hit?: El) => {
    if (e.button || !s) return;
    if (typing && hit?.id === typing) return;
    if (typing) finish();
    (document.activeElement as HTMLElement)?.blur?.();
    e.preventDefault(); e.stopPropagation();
    const p0 = point(e);
    if (mode === 'comment' || !hit) {
      let r: Hold = { ...p0, w: 0, h: 0 };
      const move = (m: PointerEvent) => { const p = point(m); r = { x: Math.max(0, Math.min(p0.x, p.x)), y: Math.max(0, Math.min(p0.y, p.y)), w: 0, h: 0 }; r.w = Math.min(W, Math.max(p0.x, p.x)) - r.x; r.h = Math.min(H, Math.max(p0.y, p.y)) - r.y; setArea(r); };
      const up = () => {
        removeEventListener('pointermove', move); setArea(null);
        const click = r.w < 6 && r.h < 6, over = s.elements.filter((x) => !x.deco && x.x < r.x + r.w && x.x + x.w > r.x && x.y < r.y + r.h && x.y + x.h > r.y), inside = over.filter((x) => { const ix = Math.min(x.x + x.w, r.x + r.w) - Math.max(x.x, r.x), iy = Math.min(x.y + x.h, r.y + r.h) - Math.max(x.y, r.y); return ix * iy > 0.12 * Math.min(Math.max(1, x.w * x.h), r.w * r.h); }), l = inside.filter((x) => !(x.type === 'shape' && inside.length > 1 && x.w * x.h > r.w * r.h * 3));
        if (mode === 'comment') { if (click) talk(hit ? [hit] : []); else talk(l, r); } else if (click) pick([]); else pick(l.map((x) => x.id));
      };
      addEventListener('pointermove', move); addEventListener('pointerup', up, { once: true });
      return;
    }
    const ids = picked.includes(hit.id) ? (e.shiftKey ? picked.filter((x) => x !== hit.id) : picked) : e.shiftKey ? [...picked, hit.id] : [hit.id];
    pick(ids);
    const from = new Map(s.elements.filter((x) => ids.includes(x.id)).map((x) => [x.id, x])), start = unite([...from.values()].length ? [...from.values()] : [hit]), others = s.elements.filter((x) => !ids.includes(x.id) && !x.deco), tag = `move${Date.now()}`;
    const linesX = [0, 84, W / 2, W - 84, W, ...others.flatMap((o) => [o.x, o.x + o.w / 2, o.x + o.w])], linesY = [0, 62, H / 2, H - 62, H, ...others.flatMap((o) => [o.y, o.y + o.h / 2, o.y + o.h])];
    let moved = false;
    const move = (m: PointerEvent) => {
      const p = point(m); let dx = p.x - p0.x, dy = p.y - p0.y;
      if (!moved && Math.hypot(dx, dy) * k < 4) return;
      moved = true;
      if (m.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      const snap = (v: number[], ls: number[]) => { let best: { d: number; line: number } | null = null; if (!m.altKey) for (const a of v) for (const l of ls) if (Math.abs(l - a) * k < 6 && (!best || Math.abs(l - a) < Math.abs(best.d))) best = { d: l - a, line: l }; return best; };
      const sx = snap([start.x + dx, start.x + dx + start.w / 2, start.x + dx + start.w], linesX), sy = snap([start.y + dy, start.y + dy + start.h / 2, start.y + dy + start.h], linesY);
      if (sx) dx += sx.d; if (sy) dy += sy.d;
      setGuides({ ...(sx && { x: sx.line }), ...(sy && { y: sy.line }) });
      edit(ids, (x) => { const o = from.get(x.id); return o ? { ...x, x: Math.round(o.x + dx), y: Math.round(o.y + dy) } : x; }, tag);
    };
    const up = () => { removeEventListener('pointermove', move); setGuides({}); };
    addEventListener('pointermove', move); addEventListener('pointerup', up, { once: true });
  };
  const size = (e: React.PointerEvent, gx: number, gy: number) => {
    e.preventDefault(); e.stopPropagation();
    const p0 = point(e), b = unite(els), from = new Map(els.map((x) => [x.id, x])), tag = `size${Date.now()}`, keep = one?.type === 'image' || one?.type === 'icon';
    const move = (m: PointerEvent) => {
      const p = point(m), dx = p.x - p0.x, dy = p.y - p0.y;
      let w = gx === 0 ? b.w - dx : gx === 1 ? b.w + dx : b.w, h = gy === 0 ? b.h - dy : gy === 1 ? b.h + dy : b.h;
      w = Math.max(12, w); h = Math.max(one?.type === 'shape' && (one.shape === 'line' || one.shape === 'arrow') ? 0 : 12, h);
      if ((keep !== m.shiftKey) && gx !== 0.5 && gy !== 0.5 && b.h > 0) { const q = Math.max(w / b.w, h / b.h); w = b.w * q; h = b.h * q; }
      const x = gx === 0 ? b.x + b.w - w : b.x, y = gy === 0 ? b.y + b.h - h : b.y;
      edit(picked, (o) => { const f = from.get(o.id); if (!f) return o; const kx = w / (b.w || 1), ky = b.h ? h / b.h : 1; return { ...o, x: Math.round(x + (f.x - b.x) * kx), y: Math.round(y + (f.y - b.y) * ky), w: Math.round(f.w * kx), h: Math.round(b.h ? f.h * ky : h), ...(o.type === 'text' && f.type === 'text' && gx !== 0.5 && gy !== 0.5 && els.length === 1 && { size: Math.max(8, Math.round(f.size * Math.min(kx, ky))) }) } as El; }, tag);
    };
    const up = () => removeEventListener('pointermove', move);
    addEventListener('pointermove', move); addEventListener('pointerup', up, { once: true });
  };
  const finish = useCallback(() => {
    const w = words.current, e = s?.elements.find((x) => x.id === typing);
    setTyping(null);
    if (!w || e?.type !== 'text') return;
    const text = readRich(w), h = Math.ceil(w.offsetHeight);
    if (!text.trim()) { put((x) => ({ ...x, elements: x.elements.filter((y) => y.id !== e.id) })); pick([]); return; }
    if (text !== e.text || h > e.h) edit([e.id], { text, h: Math.max(e.h, h) });
  }, [typing, s]);
  useEffect(() => { if (!typing) return; const w = words.current; if (!w) return; w.focus(); const r = document.createRange(); r.selectNodeContents(w); const g = getSelection()!; g.removeAllRanges(); g.addRange(r); }, [typing]);
  const startTyping = (e: El) => { if (e.type === 'text') { pick([e.id]); setTyping(e.id); } if (e.type === 'chart') setChart(e.id); if (e.type === 'image') void swap(e.id); };
  const swap = async (el: string) => { const p = await pickPicture(); if (p?.src) edit([el], { src: p.src, alt: p.alt }); };
  const dropped = async (f: File, p?: { x: number; y: number }) => { const src = await sendPicture(f); if (!src) return; const hit = p && [...s!.elements].reverse().find((e) => e.type === 'image' && !e.src && p.x > e.x && p.x < e.x + e.w && p.y > e.y && p.y < e.y + e.h); if (hit) { edit([hit.id], { src, alt: f.name }); return; } const im = new Image(); im.src = src; await im.decode().catch(() => {}); const q = Math.min(1, 620 / (im.naturalWidth || 620), 460 / (im.naturalHeight || 460)), w = (im.naturalWidth || 620) * q, h = (im.naturalHeight || 400) * q; add({ type: 'image', src, alt: f.name.replace(/\.\w+$/, ''), x: (p?.x ?? W / 2) - w / 2, y: (p?.y ?? H / 2) - h / 2, w, h, fit: 'cover', radius: 0 }); };
  const slideAdd = (idea: SlideIdea, after = s?.id) => { const n = layout(idea, t, rtl, 1, mint); change(id, (x: DeckData) => { const i = x.slides.findIndex((y) => y.id === after) + 1, l = [...x.slides]; l.splice(i || l.length, 0, n); return { ...x, slides: l }; }); setAt(n.id); };
  const slideCopy = (x: Slide) => { const n = { ...x, id: mint(), elements: x.elements.map((e) => ({ ...e, id: mint() })) }; change(id, (y: DeckData) => { const l = [...y.slides]; l.splice(l.findIndex((z) => z.id === x.id) + 1, 0, n); return { ...y, slides: l }; }); setAt(n.id); };
  const slideDrop = (x: Slide) => { if (d.slides.length < 2) return; const i = d.slides.indexOf(x); if (at === x.id) setAt((d.slides[i + 1] ?? d.slides[i - 1])!.id); change(id, (y: DeckData) => ({ ...y, slides: y.slides.filter((z) => z.id !== x.id) })); };
  const order = (up: boolean) => put((x) => { const sel = x.elements.filter((e) => picked.includes(e.id)), rest = x.elements.filter((e) => !picked.includes(e.id)); if (up) return { ...x, elements: [...rest, ...sel] }; const n = rest.filter((e) => e.deco).length; return { ...x, elements: [...rest.slice(0, n), ...sel, ...rest.slice(n)] }; });

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement, mod = e.ctrlKey || e.metaKey, q = e.key.toLowerCase();
      if (present || el.closest?.('input, textarea, [contenteditable], .modal, .pop') || !room.current?.closest('.work-view')) return;
      if (mod && q === 'z') { e.preventDefault(); if (e.shiftKey) redo(id); else undo(id); return; }
      if (mod && q === 'y') { e.preventDefault(); redo(id); return; }
      if (mod && q === 'v' && clip.length && !picked.length && s) { return; }
      if (!s) return;
      if (!els.length) { const i = d.slides.indexOf(s); if (/^(ArrowDown|ArrowRight|PageDown)$/.test(e.key) && d.slides[i + 1]) { e.preventDefault(); setAt(d.slides[i + 1]!.id); } if (/^(ArrowUp|ArrowLeft|PageUp)$/.test(e.key) && d.slides[i - 1]) { e.preventDefault(); setAt(d.slides[i - 1]!.id); } return; }
      if (q === 'delete' || q === 'backspace') { e.preventDefault(); put((x) => ({ ...x, elements: x.elements.filter((y) => !picked.includes(y.id)) })); pick([]); }
      if (q === 'escape') pick([]);
      if (q === 'enter' && one) { e.preventDefault(); startTyping(one); }
      if (mod && q === 'a') { e.preventDefault(); pick(s.elements.filter((x) => !x.deco).map((x) => x.id)); }
      if (mod && q === 'd') { e.preventDefault(); const n = els.map((x) => ({ ...x, id: mint(), x: x.x + 20, y: x.y + 20 })); put((x) => ({ ...x, elements: [...x.elements, ...n] })); pick(n.map((x) => x.id)); }
      const step = e.shiftKey ? 10 : 1, m = { arrowleft: [-step, 0], arrowright: [step, 0], arrowup: [0, -step], arrowdown: [0, step] }[q];
      if (m) { e.preventDefault(); edit(picked, (x) => ({ ...x, x: x.x + m[0]!, y: x.y + m[1]! }), 'nudge'); }
    };
    const inField = (e: Event) => !!(e.target as HTMLElement).closest?.('input, textarea, [contenteditable]');
    const copy = (e: ClipboardEvent) => { if (inField(e) || !els.length) return; clip = els; e.clipboardData?.setData('text/plain', els.map((x) => (x.type === 'text' ? x.text : '')).filter(Boolean).join('\n') || ' '); e.preventDefault(); if (e.type === 'cut') { put((x) => ({ ...x, elements: x.elements.filter((y) => !picked.includes(y.id)) })); pick([]); } };
    const paste = (e: ClipboardEvent) => { if (inField(e) || !s || !room.current) return; const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith('image/')), text = e.clipboardData?.getData('text/plain') ?? ''; if (f) { e.preventDefault(); void dropped(f); return; } if (clip.length && (text === ' ' || text === clip.map((x) => (x.type === 'text' ? x.text : '')).filter(Boolean).join('\n'))) { const n = clip.map((x) => ({ ...x, id: mint(), x: x.x + 24, y: x.y + 24 })); put((x) => ({ ...x, elements: [...x.elements, ...n] })); pick(n.map((x) => x.id)); clip = n; } else if (text.trim()) add({ type: 'text', text: text.trim().slice(0, 2000), x: 340, y: 300, w: 600, h: 60, size: 24 }); };
    addEventListener('keydown', key); addEventListener('copy', copy); addEventListener('cut', copy); addEventListener('paste', paste);
    return () => { removeEventListener('keydown', key); removeEventListener('copy', copy); removeEventListener('cut', copy); removeEventListener('paste', paste); };
  });
  if (!s) return <div className="empty"><p>This presentation has no slides yet.</p></div>;
  const sel = els.length ? unite(els) : null, colours = (label: string, now: string | undefined, set: (c: string) => void, none = false) => <Pop width={210} button={({ toggle, ref, open }) => <IconBtn label={label} side="bottom" aria-expanded={open} onClick={toggle}><span ref={ref} className="anchor"><i className="fi-dot" style={{ background: color(t, now) ?? 'transparent' }} /></span></IconBtn>}>{(close) => <><div className="fi-inks">{SWATCHES.map((c) => <button type="button" key={c} aria-label={c} aria-pressed={now === c} style={{ '--sw': color(t, c) } as any} onClick={() => { close(); set(c); }} />)}</div>{none && <Item onClick={() => { close(); set('none'); }}>No colour</Item>}<label className="fi-own"><span>Other colour</span><input type="color" value={color(t, now)?.slice(0, 7) ?? '#000000'} onChange={(e) => set(e.target.value)} /></label></>}</Pop>;
  const theOne = one as any, ids = picked;
  return <>
    <div className="fi-bar" role="toolbar" aria-label="Slide tools">
      <IconBtn label="Undo (Ctrl Z)" side="bottom" disabled={!file.past.length} onClick={() => undo(id)}><Undo2 /></IconBtn><IconBtn label="Redo" side="bottom" disabled={!file.future.length} onClick={() => redo(id)}><Redo2 /></IconBtn><i className="fi-sep" />
      <AnimatePresence mode="wait" initial={false}><motion.div key={one?.type ?? (els.length ? 'many' : 'none')} className="fi-set" initial={{ opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={{ duration: 0.24, ease }}>
        {!els.length && <>
          <IconBtn label="Text" side="bottom" onClick={() => { const n = add({ type: 'text', text: rtl ? 'متن' : 'Text', x: 440, y: 320, w: 400, h: 48, size: 32 }); if (n) setTimeout(() => setTyping(n.id), 30); }}><Type /></IconBtn>
          <IconBtn label="Picture" side="bottom" onClick={() => void pickPicture().then((p) => p?.src && add({ type: 'image', src: p.src, alt: p.alt, x: 390, y: 180, w: 500, h: 360, fit: 'cover', radius: 0 }))}><ImagePlus /></IconBtn>
          <Pop width={180} button={({ toggle, ref, open }) => <IconBtn label="Shape" side="bottom" aria-expanded={open} onClick={toggle}><span ref={ref} className="anchor"><Shapes /></span></IconBtn>}>{(close) => ([['Box', <Square />, { shape: 'round', fill: 'accent', w: 300, h: 180 }], ['Circle', <Circle />, { shape: 'ellipse', fill: 'accent', w: 220, h: 220 }], ['Line', <Minus />, { shape: 'line', stroke: 'ink', sw: 2, w: 320, h: 0 }], ['Arrow', <MoveRight />, { shape: 'arrow', stroke: 'ink', sw: 3, w: 320, h: 0 }]] as const).map(([l, i, p]) => <Item key={l} icon={i} onClick={() => { close(); add({ type: 'shape', x: 500, y: 280, ...p }); }}>{l}</Item>)}</Pop>
          <Pop width={264} button={({ toggle, ref, open }) => <IconBtn label="Icon" side="bottom" aria-expanded={open} onClick={toggle}><span ref={ref} className="anchor"><Star /></span></IconBtn>}>{(close) => <div className="fi-icons">{Object.entries(ICON).map(([n, I]) => <button type="button" key={n} title={n} aria-label={n} onClick={() => { close(); add({ type: 'icon', name: n, x: 580, y: 300, w: 110, h: 110, color: 'accent' }); }}><I /></button>)}</div>}</Pop>
          <IconBtn label="Chart" side="bottom" onClick={() => { const n = add({ type: 'chart', x: 240, y: 180, w: 800, h: 420, chart: { type: 'column', labels: ['A', 'B', 'C', 'D'], series: [{ name: '', values: [3, 5, 4, 7] }] } }); if (n) setChart(n.id); }}><ChartColumn /></IconBtn>
          <IconBtn label="Table" side="bottom" onClick={() => add({ type: 'table', x: 240, y: 220, w: 800, h: 220, columns: ['', '', ''], rows: [['', '', ''], ['', '', ''], ['', '', '']], size: 18 })}><Table2 /></IconBtn><i className="fi-sep" />
          <Pop width={286} button={({ toggle, ref, open }) => <button type="button" ref={ref} className="fi-pick" aria-expanded={open} onClick={toggle}><Palette />Design</button>}>{() => <><h6>Look</h6><div className="fi-looks">{THEMES.map((x) => <button type="button" key={x.id} aria-pressed={x.id === d.theme} onClick={() => change(id, (n: DeckData) => { const { accent: _a, ...r } = n; return { ...r, theme: x.id }; })} style={{ background: x.bg, color: x.ink, fontFamily: x.head === 'newsreader' ? 'Newsreader Variable' : undefined }}><b>{x.name}</b><i style={{ background: x.accent }} /></button>)}</div><label className="fi-own"><span>Main colour</span><input type="color" value={t.accent} onChange={(e) => change(id, (n: DeckData) => ({ ...n, accent: e.target.value }), 'accent')} /></label><h6>This slide</h6><div className="fi-inks">{['bg', 'surface', 'soft', 'accent', 'ink'].map((c) => <button type="button" key={c} aria-label={`Background ${c}`} aria-pressed={(s.bg ?? 'bg') === c} style={{ '--sw': color(t, c) } as any} onClick={() => put((x) => ({ ...x, bg: c }))} />)}</div></>}</Pop>
        </>}
        {one?.type === 'text' && <><IconBtn label="Smaller" side="bottom" onClick={() => edit(ids, { size: Math.max(8, theOne.size - 2) }, 'fs')}><Minus /></IconBtn><input className="fi-size" aria-label="Text size" inputMode="numeric" value={theOne.size} onChange={(e) => { const n = parseInt(e.target.value, 10); if (n > 0) edit(ids, { size: Math.min(300, n) }, 'fs'); }} /><IconBtn label="Larger" side="bottom" onClick={() => edit(ids, { size: theOne.size + 2 }, 'fs')}><Plus /></IconBtn><IconBtn label="Bold" side="bottom" className={(theOne.weight ?? 400) >= 600 ? 'is-on' : ''} onClick={() => edit(ids, { weight: (theOne.weight ?? 400) >= 600 ? 400 : 650 })}><Bold /></IconBtn>{colours('Text colour', theOne.color, (c) => edit(ids, { color: c }, 'col'))}
          {(['start', 'center', 'end'] as const).map((a) => { const I = a === 'center' ? AlignCenter : (a === 'start') !== rtl ? AlignLeft : AlignRight; return <IconBtn key={a} label={a === 'start' ? 'Start' : a === 'center' ? 'Centre' : 'End'} side="bottom" className={theOne.align === a ? 'is-on' : ''} onClick={() => edit(ids, { align: a })}><I /></IconBtn>; })}<IconBtn label="Centre top to bottom" side="bottom" className={theOne.valign === 'middle' ? 'is-on' : ''} onClick={() => edit(ids, { valign: theOne.valign === 'middle' ? 'top' : 'middle' })}><AlignVerticalJustifyCenter /></IconBtn></>}
        {one?.type === 'shape' && <>{colours('Fill', theOne.fill, (c) => edit(ids, { fill: c === 'none' ? undefined : c }, 'col'), true)}{colours('Outline', theOne.stroke, (c) => edit(ids, { stroke: c === 'none' ? undefined : c, sw: theOne.sw ?? 2 }, 'col'), true)}<label className="fi-range"><span>Strength</span><input type="range" min={5} max={100} value={(theOne.opacity ?? 1) * 100} style={{ '--k': theOne.opacity ?? 1 } as any} aria-label="Strength" onChange={(e) => edit(ids, { opacity: +e.target.value / 100 }, 'op')} /></label></>}
        {one?.type === 'icon' && colours('Colour', theOne.color, (c) => edit(ids, { color: c }, 'col'))}
        {one?.type === 'image' && <><button type="button" className="fi-pick" onClick={() => void swap(one.id)}><Picture />{theOne.src ? 'Replace' : 'Add picture'}</button><button type="button" className="fi-pick" onClick={() => edit(ids, { fit: theOne.fit === 'contain' ? 'cover' : 'contain' })}>{theOne.fit === 'contain' ? 'Fill the frame' : 'Show it whole'}</button><button type="button" className="fi-pick" onClick={() => edit(ids, { radius: theOne.radius ? 0 : 18 })}>{theOne.radius ? 'Square corners' : 'Round corners'}</button></>}
        {one?.type === 'chart' && <button type="button" className="fi-pick" onClick={() => setChart(one.id)}><Pencil />Edit data</button>}
        {one?.type === 'table' && <><button type="button" className="fi-pick" onClick={() => edit(ids, (e) => (e.type === 'table' ? { ...e, rows: [...e.rows, (e.rows[0] ?? e.columns).map(() => '')], h: e.h * (1 + 1 / (e.rows.length + 1)) } : e))}><Plus />Row</button><button type="button" className="fi-pick" onClick={() => edit(ids, (e) => (e.type === 'table' ? { ...e, columns: [...e.columns, ''], rows: e.rows.map((r) => [...r, '']) } : e))}><Plus />Column</button><Pop width={180} button={({ toggle, ref, open }) => <IconBtn label="Remove" side="bottom" aria-expanded={open} onClick={toggle}><span ref={ref} className="anchor"><Minus /></span></IconBtn>}>{(close) => <><Item disabled={theOne.rows.length < 2} onClick={() => { close(); edit(ids, { rows: theOne.rows.slice(0, -1) }); }}>Last row</Item><Item disabled={theOne.columns.length < 2} onClick={() => { close(); edit(ids, { columns: theOne.columns.slice(0, -1), rows: theOne.rows.map((r: string[]) => r.slice(0, -1)) }); }}>Last column</Item></>}</Pop></>}
        {els.length > 0 && <><i className="fi-sep" /><IconBtn label="To the front" side="bottom" onClick={() => order(true)}><ArrowUpToLine /></IconBtn><IconBtn label="To the back" side="bottom" onClick={() => order(false)}><ArrowDownToLine /></IconBtn><IconBtn label="Delete" side="bottom" onClick={() => { put((x) => ({ ...x, elements: x.elements.filter((y) => !picked.includes(y.id)) })); pick([]); }}><Trash2 /></IconBtn></>}
      </motion.div></AnimatePresence><span className="gap" />{tools}
    </div>
    <div className="dk">
      <div className="dk-strip"><Reorder.Group axis="y" values={d.slides.map((x) => x.id)} onReorder={(o: string[]) => change(id, (n: DeckData) => ({ ...n, slides: o.map((i) => n.slides.find((x) => x.id === i)!).filter(Boolean) }), 'order')} as="div">{d.slides.map((x, i) => { const n = open.filter((c) => c.anchor.slide === x.id).length; return <Reorder.Item as="div" value={x.id} key={x.id} className={`dk-thumb${x.id === s.id ? ' is-on' : ''}${fresh.includes(x.id) ? ' is-fresh' : ''}`} transition={{ duration: 0.3, ease }}><button type="button" aria-label={`Slide ${i + 1}`} aria-current={x.id === s.id} onClick={() => setAt(x.id)}><small>{i + 1}</small><SlideView s={x} deck={d} width={132} />{n > 0 && <em className="fi-count">{n}</em>}</button><span className="dk-acts"><button type="button" aria-label={`Copy slide ${i + 1}`} onClick={() => slideCopy(x)}><Copy /></button><button type="button" aria-label={`Delete slide ${i + 1}`} disabled={d.slides.length < 2} onClick={() => slideDrop(x)}><Trash2 /></button></span></Reorder.Item>; })}</Reorder.Group>
        <Pop width={300} button={({ toggle, ref, open }) => <button type="button" ref={ref} className="dk-add" aria-expanded={open} onClick={toggle}><Plus />Slide</button>}>{(close) => <div className="dk-layouts">{SAMPLE.map(([l, i]) => <button type="button" key={l} onClick={() => { close(); slideAdd(i); }}><SlideView s={layout(i, t, rtl, 1, mint)} deck={d} width={130} /><span>{l}</span></button>)}</div>}</Pop></div>
      <div className="dk-side">
        <div ref={room} className={`dk-room${mode === 'comment' ? ' is-noting' : ''}`} onPointerDown={(e) => { if (e.target === e.currentTarget) { if (typing) finish(); pick([]); } }}>
          {rw > 0 && <div className="dk-stage" style={{ width: W * k, height: H * k }}><motion.div key={s.id} ref={stage} className={`sl${fresh.includes(s.id) ? ' is-fresh' : ''}`} dir="ltr" style={{ width: W * k, height: H * k, background: color(t, s.bg) ?? t.bg }} initial={{ opacity: 0.3 }} animate={{ opacity: 1 }} transition={{ duration: 0.28 }} onPointerDown={(e) => drag(e)} onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); }} onDrop={(e) => { const f = [...e.dataTransfer.files].find((x) => x.type.startsWith('image/')); if (f) { e.preventDefault(); void dropped(f, point(e)); } }}>
            <div className={`sl-in${rtl ? ' fa' : ''}`} style={{ transform: `scale(${k})` }}>
              {s.elements.map((e) => { const busy = here.some((c) => c.state === 'working' && (c.anchor.units?.includes(e.id) || !c.anchor.units)), near = here.find((c) => c.id === focus)?.anchor.units?.includes(e.id) || (draft?.slide === s.id && draft.units?.includes(e.id)); return <div key={e.id} className={`sl-el${e.deco ? ' is-deco' : ''}${busy && !e.deco ? ' does-working' : ''}${fresh.includes(e.id) ? ' does-fresh' : ''}${near ? ' does-focus' : ''}`} data-el={e.id} style={box(e)} onPointerDown={e.deco ? undefined : (x) => drag(x, e)} onDoubleClick={e.deco || mode === 'comment' ? undefined : () => startTyping(e)}>
                <Element e={e} t={t} rtl={rtl} live={false} edit={typing === e.id && e.type === 'text' ? <div ref={words} className="sl-words is-typing" contentEditable suppressContentEditableWarning onBlur={finish} onKeyDown={(x) => { x.stopPropagation(); if (x.key === 'Escape') finish(); }} onPaste={(x) => { x.preventDefault(); x.stopPropagation(); document.execCommand('insertText', false, x.clipboardData.getData('text/plain')); }}><Rich text={e.text} strong={color(t, e.strong)} /></div> : e.type === 'table' && picked[0] === e.id && one ? <TableEl e={e} t={t} rtl={rtl} onCell={(r, c, v) => edit([e.id], (o) => (o.type !== 'table' ? o : r < 0 ? { ...o, columns: o.columns.map((q, i) => (i === c ? v : q)) } : { ...o, rows: o.rows.map((q, i) => (i === r ? q.map((z, j) => (j === c ? v : z)) : q)) }))} /> : undefined} /></div>; })}
              {here.map((c) => c.anchor.rect && !c.anchor.units && <div key={c.id} className={`dk-area${c.state === 'working' ? ' is-busy' : ''}`} style={{ left: c.anchor.rect.x, top: c.anchor.rect.y, width: c.anchor.rect.w, height: c.anchor.rect.h }} />)}
            </div>
            {sel && mode === 'edit' && <div className={`dk-sel${typing ? ' is-typing' : ''}`} style={{ left: sel.x * k, top: sel.y * k, width: sel.w * k, height: sel.h * k }}>{!typing && GRIPS.map(([x, y]) => <i key={`${x}${y}`} style={{ left: `${x * 100}%`, top: `${y * 100}%`, cursor: x === 0.5 ? 'ns-resize' : y === 0.5 ? 'ew-resize' : x === y ? 'nwse-resize' : 'nesw-resize' }} onPointerDown={(e) => size(e, x, y)} />)}</div>}
            {guides.x !== undefined && <i className="dk-guide v" style={{ left: guides.x * k }} />}{guides.y !== undefined && <i className="dk-guide h" style={{ top: guides.y * k }} />}
            {area && <div className="fi-area" style={{ left: area.x * k, top: area.y * k, width: area.w * k, height: area.h * k }} />}
            {here.map((c) => { const u = s.elements.filter((e) => c.anchor.units?.includes(e.id)), r = u.length ? unite(u) : c.anchor.rect ?? { x: W - 60, y: 20, w: 40, h: 40 }; return <button type="button" key={c.id} className={`fi-pin${focus === c.id ? ' is-on' : ''}${c.state === 'working' ? ' is-busy' : ''}`} style={{ left: Math.min(W - 14, r.x + r.w) * k, top: Math.max(10, r.y) * k }} aria-label={`Comment: ${c.text}`} onPointerDown={(e) => e.stopPropagation()} onClick={() => onFocus(c.id)}>{open.indexOf(c) + 1}</button>; })}
            {sel && mode === 'edit' && !typing && !draft && <div className="dk-say" style={{ left: (sel.x + sel.w / 2) * k, top: sel.y * k > 44 ? sel.y * k - 40 : Math.min(H * k - 40, (sel.y + sel.h) * k + 10) }} onPointerDown={(e) => e.stopPropagation()}><button type="button" className="fi-say glass" onClick={() => talk(els)}><MessageSquarePlus />Comment</button></div>}
          </motion.div></div>}
        </div>
        <div className="dk-notes" data-open={notes || undefined}>{notes ? <textarea dir="auto" autoFocus placeholder="What you want to say on this slide" value={s.notes ?? ''} onChange={(e) => put((x) => ({ ...x, notes: e.target.value }), 'notes')} /> : <button type="button" onClick={() => setNotes(true)} dir="auto"><NotebookText />{s.notes || 'Speaker notes'}</button>}{notes && <IconBtn label="Close notes" onClick={() => setNotes(false)}><ChevronDown /></IconBtn>}</div>
      </div>
    </div>
    <ChartEditor open={!!chart} spec={(s.elements.find((e) => e.id === chart) as any)?.chart ?? { type: 'column', labels: [], series: [] }} onClose={() => setChart(null)} onSave={(c) => chart && edit([chart], { chart: c })} />
    <AnimatePresence>{present && <Present d={d} from={d.slides.indexOf(s)} onClose={(i) => { onPresent(false); setAt(d.slides[i]!.id); }} />}</AnimatePresence>
  </>;
}

/** The slides, filling the screen. */
function Present({ d, from, onClose }: { d: DeckData; from: number; onClose: (i: number) => void }) {
  const [i, setI] = useState(Math.max(0, from)), [notes, setNotes] = useState(false), [quiet, setQuiet] = useState(false), root = useRef<HTMLDivElement>(null), [size, setSize] = useState({ w: innerWidth, h: innerHeight }), now = useRef(i), t = themeOf(d), s = d.slides[i]!, w = Math.min(size.w, (size.h - (notes ? 150 : 0)) * (16 / 9)), dir = useRef(1);
  now.current = i;
  const step = (n: number) => { const to = Math.min(d.slides.length - 1, Math.max(0, now.current + n)); dir.current = n; setI(to); }, close = () => { if (document.fullscreenElement) void document.exitFullscreen(); onClose(now.current); };
  useEffect(() => {
    void root.current?.requestFullscreen?.().catch(() => {});
    let full = false, idle: ReturnType<typeof setTimeout>;
    const key = (e: KeyboardEvent) => { e.stopPropagation(); if (/^(ArrowRight|ArrowDown|PageDown| |Enter)$/.test(e.key)) { e.preventDefault(); step(d.dir === 'rtl' && e.key === 'ArrowRight' ? -1 : 1); } if (/^(ArrowLeft|ArrowUp|PageUp|Backspace)$/.test(e.key)) { e.preventDefault(); step(d.dir === 'rtl' && e.key === 'ArrowLeft' ? 1 : -1); } if (e.key === 'Escape') close(); if (e.key === 'n') setNotes((v) => !v); if (e.key === 'Home') setI(0); if (e.key === 'End') setI(d.slides.length - 1); };
    const res = () => setSize({ w: innerWidth, h: innerHeight }), fs = () => { if (document.fullscreenElement) full = true; else if (full) onClose(now.current); res(); }, mv = () => { setQuiet(false); clearTimeout(idle); idle = setTimeout(() => setQuiet(true), 2200); };
    addEventListener('keydown', key, true); addEventListener('resize', res); document.addEventListener('fullscreenchange', fs); addEventListener('pointermove', mv); mv();
    return () => { clearTimeout(idle); removeEventListener('keydown', key, true); removeEventListener('resize', res); document.removeEventListener('fullscreenchange', fs); removeEventListener('pointermove', mv); };
  }, []);
  return createPortal(<motion.div ref={root} className={`pr${quiet ? ' is-quiet' : ''}`} role="dialog" aria-label="Presentation" style={{ background: t.dark ? '#000' : color(t, s.bg) }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.2 } }} onClick={(e) => step(e.clientX < innerWidth * 0.25 ? -1 : 1)}>
    <AnimatePresence initial={false} custom={dir.current}><motion.div key={s.id} className="pr-slide" style={{ width: w }} initial={{ opacity: 0, x: dir.current * (d.dir === 'rtl' ? -60 : 60) }} animate={{ opacity: 1, x: 0, transition: { duration: 0.6, ease } }} exit={{ opacity: 0, transition: { duration: 0.3 } }}><SlideView s={s} deck={d} width={w} still={false} /></motion.div></AnimatePresence>
    {notes && <div className="pr-notes" dir="auto" onClick={(e) => e.stopPropagation()}>{s.notes || 'No notes for this slide'}</div>}
    <footer onClick={(e) => e.stopPropagation()}><button type="button" onClick={() => step(-1)} disabled={!i}>Back</button><span>{i + 1} / {d.slides.length}</span><button type="button" onClick={() => step(1)} disabled={i === d.slides.length - 1}>Next</button><button type="button" aria-pressed={notes} onClick={() => setNotes(!notes)}>Notes</button><button type="button" aria-label="End" onClick={close}><X /></button></footer>
    <i className="pr-bar" style={{ width: `${((i + 1) / d.slides.length) * 100}%`, background: t.accent }} />
  </motion.div>, document.body);
}
export type { FileComment };
export { LayoutTemplate };
