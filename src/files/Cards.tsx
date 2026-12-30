import { AnimatePresence, motion } from 'motion/react';
import { ArrowUpRight, CircleAlert, Download, Undo2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { KIND, readFile, type FileData, type FileKind } from '../../shared/files';
import type { ChatMessage, FileNote } from '../../shared/types';
import { segments, type Segment } from '../lib/segments';
import { api, attempt, get, set, useApp } from '../lib/store';
import { Btn, ease, IconBtn, Pop, useMedia } from '../ui/base';
import { Thinker } from '../ui/Thinker';
import { takeBack, useFile, useFiles } from './state';
import { Thumb } from './Thumb';
import { SlideView, useWidth } from './Slide';
import { DownloadItems, KindIcon } from './Work';

type Block = Extract<Segment, { type: 'file' | 'edit' | 'suggest' | 'remember' | 'app' }>;
/** A draft that is still being written, read at most a few times a second. */
function useDraft(kind: FileKind, code: string, open: boolean): FileData {
  const [shown, setShown] = useState(code), at = useRef(0);
  useEffect(() => { if (!open) { setShown(code); return; } const wait = Math.max(0, 260 - (Date.now() - at.current)), t = setTimeout(() => { at.current = Date.now(); setShown(code); }, wait); return () => clearTimeout(t); }, [code, open]);
  return useMemo(() => stable(readFile(kind, shown)), [kind, shown]);
}
/** Ids that depend on the place, not on chance, so that a growing draft does not flicker. */
function stable(d: FileData): FileData { if (d.kind === 'doc') return { ...d, blocks: d.blocks.map((b, i) => ({ ...b, id: `d${i}` })) }; if (d.kind === 'deck') return { ...d, slides: d.slides.map((s, i) => ({ ...s, id: `d${i}`, elements: s.elements.map((e, j) => ({ ...e, id: `d${i}-${j}` })) })) }; return { ...d, tabs: d.tabs.map((t, i) => ({ ...t, id: `d${i}` })) }; }
const progress = (d: FileData, fa: boolean) => { if (d.kind === 'deck') return d.slides.length ? (fa ? `اسلاید ${d.slides.length}` : `Slide ${d.slides.length}`) : ''; if (d.kind === 'sheet') { const n = Object.keys(d.tabs.at(-1)!.cells).length; return n ? (fa ? `${d.tabs.at(-1)!.name}` : d.tabs.at(-1)!.name) : ''; } const n = d.blocks.map((b) => b.html.replace(/<[^>]+>/g, ' ')).join(' ').split(/\s+/).filter(Boolean).length; return n > 4 ? (fa ? `${n.toLocaleString('en')} کلمه` : `${n.toLocaleString('en')} words`) : ''; };
const SAY = { making: ['Writing', 'در حال نوشتن'], open: ['Open', 'باز کردن'], stopped: ['Stopped early', 'نیمه‌کاره ماند'] } as const;

/** A file inside an answer: first being written, then ready to open. */
export function FileCard({ s, m, live, fa }: { s: Block; m: ChatMessage; live: boolean; fa: boolean }) {
  const note = m.metadata.files?.[s.index], kind = s.kind ?? note?.kind ?? 'doc', writing = live && !note, wide = useMedia('(min-width: 1001px)'), opened = useRef(false), draft = useDraft(kind, s.code, writing);
  // The first look opens by itself on a large screen, once per file, unless the reader already works on something else.
  useEffect(() => { if (writing && wide && !opened.current && !get().work && !get().canvas) { opened.current = true; set({ work: { live: { messageId: m.id, index: s.index } } }); } }, [writing, wide]);
  useEffect(() => { const w = get().work; if (note && w?.live?.messageId === m.id && w.live.index === s.index) set({ work: note.id ? { id: note.id } : null }); }, [note?.id, !!note]);
  if (note?.failed) return <div className="fc is-bad"><CircleAlert /><p>{fa ? 'این فایل ساخته نشد. دوباره بخواهید.' : `${note.failed} Ask again to get it.`}</p></div>;
  if (!live && !note) return <div className="fc is-bad"><CircleAlert /><p>{fa ? 'این فایل نیمه‌کاره ماند.' : 'This file was not finished.'}</p></div>;
  const title = note?.title || s.title || KIND[kind][fa ? 'fa' : 'name'];
  return note?.id ? <Ready note={note} fa={fa} /> : <button type="button" className="fc is-writing" dir={fa ? 'rtl' : 'ltr'} onClick={() => set({ work: { live: { messageId: m.id, index: s.index } }, canvas: null })}><span className="fc-pic"><Thumb data={draft} width={196} /></span><span className="fc-text"><b dir="auto">{title}</b><small><Thinker mood="writing" size={14} /><span className="shimmer">{SAY.making[fa ? 1 : 0]}{progress(draft, fa) && `، ${progress(draft, fa)}`.replace('،', fa ? '،' : ',')}</span></small></span></button>;
}
function Ready({ note, fa }: { note: FileNote; fa: boolean }) {
  const f = useFile(note.id), gone = useFiles((s) => s.gone[note.id]), on = useApp((s) => s.work?.id === note.id), open = () => set({ work: { id: note.id }, canvas: null });
  if (gone) return <div className="fc is-bad"><KindIcon kind={note.kind} /><p>{fa ? `«${note.title}» حذف شده است.` : `“${note.title}” was deleted.`}</p></div>;
  const d = f?.data, size = !d ? '' : d.kind === 'deck' ? (fa ? `${d.slides.length} اسلاید` : `${d.slides.length} slides`) : d.kind === 'sheet' ? (d.tabs.length > 1 ? (fa ? `${d.tabs.length} برگه` : `${d.tabs.length} sheets`) : '') : '';
  return <motion.div className={`fc${on ? ' is-on' : ''}`} dir={fa ? 'rtl' : 'ltr'} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease }}>
    <button type="button" className="fc-main" onClick={open}><span className="fc-pic">{d && <Thumb data={d} width={196} />}</span><span className="fc-text"><b dir="auto">{f?.meta.title ?? note.title}</b><small><KindIcon kind={note.kind} />{KIND[note.kind][fa ? 'fa' : 'name']}{size && `${fa ? '،' : ','} ${size}`}</small></span></button>
    <span className="fc-acts"><Pop align="end" width={270} button={({ toggle, ref, open: o }) => <IconBtn label={fa ? 'دریافت' : 'Download'} aria-expanded={o} onClick={toggle}><span ref={ref} className="anchor"><Download /></span></IconBtn>}>{(close) => <DownloadItems id={note.id} close={close} />}</Pop><Btn kind="main" className="slim" onClick={open}>{SAY.open[fa ? 1 : 0]}<ArrowUpRight /></Btn></span></motion.div>;
}
/** A change made to a file from the chat. */
export function EditCard({ s, m, live, fa }: { s: Block; m: ChatMessage; live: boolean; fa: boolean }) {
  const n = m.metadata.files?.[s.index], [back, setBack] = useState(false);
  if (!n) return live ? <div className="fc-line"><Thinker mood="writing" size={15} /><span className="shimmer">{fa ? 'در حال تغییر فایل' : 'Changing the file'}</span></div> : null;
  if (n.failed) return <div className="fc-line is-bad"><CircleAlert /><span>{fa ? 'این تغییر با فایل جور درنیامد. دوباره بخواهید.' : `${n.failed} Ask again.`}</span></div>;
  return <motion.div className="fc-line" dir={fa ? 'rtl' : 'ltr'} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease }}><KindIcon kind={n.kind} /><button type="button" className="fc-name" dir="auto" onClick={() => set({ work: { id: n.id }, canvas: null })}>{n.title}</button><small>{back ? (fa ? 'برگردانده شد' : 'Taken back') : fa ? `${n.count} تغییر` : `${n.count} ${n.count === 1 ? 'change' : 'changes'}`}</small>{n.before && !back && <button type="button" onClick={() => void takeBack(n.id, n.before!).then(setBack)}><Undo2 />{fa ? 'برگرداندن' : 'Take back'}</button>}</motion.div>;
}
/** An offer to turn the conversation into a file. It says why, and it leaves when it is not wanted. */
export function SuggestCard({ s, m, live, last, onMake }: { s: Block; m: ChatMessage; live: boolean; last: boolean; onMake: (kind: FileKind, text: string) => void }) {
  const said = m.metadata.suggest?.[s.index], j = useMemo(() => { try { const x = JSON.parse(s.code); return ['doc', 'sheet', 'deck'].includes(x.kind) && x.title ? (x as { kind: FileKind; title: string; why?: string }) : null; } catch { return null; } }, [s.code]);
  if (!j || live || said === 'no' || (!last && !said)) return null;
  const fa = /[\u0600-\u06ff]/.test(`${j.title}${j.why}`), tell = (v: 'yes' | 'no') => void attempt(() => api(`/messages/${m.id}`, 'PATCH', { suggest: { [s.index]: v } }));
  if (said === 'yes') return null;
  return <AnimatePresence><motion.aside className="fc-offer" dir={fa ? 'rtl' : 'ltr'} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0, transition: { duration: 0.55, ease, delay: 0.25 } }} exit={{ opacity: 0 }}><i className={`fo-art fo-${j.kind}`} aria-hidden><u /><u /><u /></i><div><b dir="auto">{j.title}</b>{j.why && <p dir="auto">{j.why}</p>}</div><Btn className="slim" onClick={() => { tell('yes'); onMake(j.kind, fa ? `${KIND[j.kind].fa} «${j.title}» را بساز` : `Make the ${KIND[j.kind].name.toLowerCase()} “${j.title}”`); }}>{fa ? 'بساز' : 'Make it'}</Btn><IconBtn label={fa ? 'لازم نیست' : 'No thanks'} onClick={() => tell('no')}><X /></IconBtn></motion.aside></AnimatePresence>;
}

/** The panel while a file is still being written: it grows page by page, slide by slide, row by row. */
export function LivePanel({ messageId, index }: { messageId: string; index: number }) {
  const m = useApp((s) => { for (const l of Object.values(s.messages)) { const x = l?.find((y) => y.id === messageId); if (x) return x; } return undefined; }), box = useRef<HTMLDivElement>(null), stick = useRef(true), [ref, w] = useWidth<HTMLDivElement>();
  const text = m?.parts.filter((p) => p.type === 'text').map((p) => p.text).join('\n\n') ?? '';
  const parts = useMemo(() => segments(text, true).find((s): s is Block => s.type === 'file' && s.index === index) ?? null, [text, index]);
  const kind = parts?.kind ?? 'doc', d = useDraft(kind, parts?.code ?? '', true);
  useEffect(() => { const b = box.current; if (b && stick.current) b.scrollTo({ top: b.scrollHeight, behavior: 'smooth' }); }, [d]);
  const width = Math.min(w - 48, kind === 'doc' ? 794 : 760);
  return <div className="work-view"><header className="fi-head"><KindIcon kind={kind} /><b className="fi-title" dir="auto">{parts?.title || KIND[kind].name}</b><span className="fi-live"><Thinker mood="writing" size={15} /><span className="shimmer">Writing{progress(d, false) && `, ${progress(d, false).toLowerCase()}`}</span></span><span className="gap" /><IconBtn label="Close" side="bottom" onClick={() => set({ work: null })}><X /></IconBtn></header>
    <div ref={ref} className="fi-watch" data-kind={kind}><div ref={box} className="fi-watch-in" onScroll={(e) => { const b = e.currentTarget; stick.current = b.scrollHeight - b.scrollTop - b.clientHeight < 90; }}>{width > 60 && (d.kind === 'deck' ? d.slides.map((s) => <motion.div key={s.id} className="fw-slide" initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease }}><SlideView s={s} deck={d} width={width} still={false} /></motion.div>) : <div className={`fw-${d.kind}`} style={{ width }}><Thumb data={d.kind === 'sheet' ? { ...d, tabs: d.tabs.slice(-1) } : d} width={width} tall /></div>)}{kind === 'deck' && <div className="fw-next" style={{ width, height: (width * 9) / 16 }}><Thinker mood="writing" size={26} /></div>}</div></div></div>;
}
