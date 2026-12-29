import { AnimatePresence, motion } from 'motion/react';
import { ArrowUp, Check, CircleAlert, Clock, Copy, Download, Expand, FileSpreadsheet, FileText, FileType2, History, Maximize2, MessageSquareText, MessagesSquare, MoreHorizontal, MousePointer2, Pencil, Play, Presentation, Printer, RotateCcw, Shrink, Sparkles, Square, Trash2, Undo2, X } from 'lucide-react';
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { KIND, type Anchor, type FileComment, type FileData, type FileKind, type FileVersion } from '../../shared/files';
import { api, attempt, go, set, toast, useApp } from '../lib/store';
import { ease, Btn, IconBtn, Item, Logo, Modal, Pop } from '../ui/base';
import { Guard } from '../ui/Guard';
import { Thinker } from '../ui/Thinker';
import { askAll, comment, createFile, dropComment, editComment, flush, removeFile, renameFile, restore, stopWork, takeBack, useFile, useFiles, type OpenFile } from './state';
import { Thumb } from './Thumb';

const DocEditor = lazy(() => import('./Doc').then((m) => ({ default: m.DocEditor })));
const SheetEditor = lazy(() => import('./Sheet').then((m) => ({ default: m.SheetEditor })));
const DeckEditor = lazy(() => import('./Deck').then((m) => ({ default: m.DeckEditor })));
export interface EditorProps { id: string; file: OpenFile; mode: 'edit' | 'comment'; comments: FileComment[]; focus: string | null; draft: Anchor | null; onDraft: (a: Anchor, at: DOMRect) => void; onFocus: (id: string | null) => void; tools: ReactNode }
export const KindIcon = ({ kind }: { kind: FileKind }) => <span className={`fk fk-${kind}`}>{kind === 'doc' ? <FileText /> : kind === 'sheet' ? <FileSpreadsheet /> : <Presentation />}</span>;
export const ago = (t: number) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(t).toLocaleDateString('en', { day: 'numeric', month: 'short', ...(new Date(t).getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) }); };

export async function download(id: string, title: string, data: FileData, how: 'office' | 'pdf' | 'csv') {
  const wait = setTimeout(() => toast('Preparing the file'), 700);
  try { await (await import('./export')).exportFile(title, data, how); } catch (e) { console.error(e); toast(`The file could not be made: ${(e as Error).message}`, { tone: 'bad' }); }
  clearTimeout(wait);
}
export function DownloadItems({ id, close }: { id: string; close: () => void }) {
  const f = useFile(id);
  if (!f) return <p className="none">Loading</p>;
  const k = f.meta.kind, office = { doc: ['Word', 'docx'], sheet: ['Excel', 'xlsx'], deck: ['PowerPoint', 'pptx'] }[k] as [string, string], go = (h: 'office' | 'pdf' | 'csv') => { close(); void flush(id).then(() => download(id, f.meta.title, f.data, h)); };
  return <><Item icon={<KindIcon kind={k} />} note={`.${office[1]}, stays editable`} onClick={() => go('office')}>{office[0]}</Item><Item icon={<Printer />} note="Opens the print window: choose Save as PDF" onClick={() => go('pdf')}>PDF or print</Item>{k === 'sheet' && <Item icon={<FileType2 />} note="The open sheet as plain values" onClick={() => go('csv')}>CSV</Item>}</>;
}

/** Where a comment is written: next to the spot it is about. */
function DraftBox({ at, anchor, kind, onClose, onSend }: { at: DOMRect; anchor: Anchor; kind: FileKind; onClose: () => void; onSend: (text: string, ask: boolean) => void }) {
  const [text, setText] = useState(''), box = useRef<HTMLDivElement>(null), area = useRef<HTMLTextAreaElement>(null), [pos, place] = useState({ left: 0, top: 0, ready: false });
  useLayoutEffect(() => { const w = box.current!.offsetWidth, h = box.current!.offsetHeight, below = at.bottom + 12 + h < innerHeight - 8, above = at.top - 12 - h > 8; place({ left: Math.min(innerWidth - w - 12, Math.max(12, at.left + at.width / 2 - w / 2)), top: below ? at.bottom + 12 : above ? at.top - 12 - h : Math.max(12, Math.min(innerHeight - h - 12, at.top + 24)), ready: true }); area.current?.focus({ preventScroll: true }); }, [at]);
  useEffect(() => { const out = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node) && !area.current?.value.trim()) onClose(); }, key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }; const t = setTimeout(() => addEventListener('pointerdown', out), 50); addEventListener('keydown', key, true); return () => { clearTimeout(t); removeEventListener('pointerdown', out); removeEventListener('keydown', key, true); }; }, []);
  const ideas = anchor.whole ? [] : kind === 'doc' ? ['Make it shorter', 'Make it clearer', 'Fix the language'] : kind === 'sheet' ? ['Check the formulas', 'Format this nicely', 'Add a total'] : ['Make it shorter', 'Make it bolder', 'Tidy the layout'];
  return createPortal(<motion.div ref={box} role="dialog" aria-label="New comment" className="fi-draft glass" style={{ left: pos.left, top: pos.top, visibility: pos.ready ? 'visible' : 'hidden' }} initial={{ opacity: 0, scale: 0.96, y: 8 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.12 } }} transition={{ duration: 0.28, ease }}>
    <blockquote dir="auto">{anchor.label}</blockquote>
    <textarea ref={area} rows={2} dir="auto" placeholder="What should change here?" value={text} onChange={(e) => { setText(e.target.value); e.target.style.height = 'auto'; e.target.style.height = `${Math.min(180, e.target.scrollHeight)}px`; }} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && text.trim()) { e.preventDefault(); onSend(text, true); } }} />
    {!text && ideas.length > 0 && <div className="fi-ideas">{ideas.map((i) => <button type="button" key={i} onClick={() => onSend(i, true)}>{i}</button>)}</div>}
    <footer><Btn kind="quiet" disabled={!text.trim()} onClick={() => onSend(text, false)}>Save for later</Btn><span className="gap" /><Btn kind="main" disabled={!text.trim()} onClick={() => onSend(text, true)}><Sparkles />Change it</Btn></footer>
  </motion.div>, document.body);
}

function Note({ c, n, id, on, onFocus }: { c: FileComment; n: number | null; id: string; on: boolean; onFocus: (id: string | null) => void }) {
  const [edit, setEdit] = useState<string | null>(null), ref = useRef<HTMLElement>(null);
  useEffect(() => { if (on) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [on]);
  return <motion.article ref={ref} layout="position" className={`fi-note is-${c.state}${on ? ' is-near' : ''}`} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.16 } }} transition={{ duration: 0.36, ease }} onClick={() => onFocus(c.id)}>
    <header>{c.state === 'done' ? <i className="fi-num ok"><Check /></i> : <i className="fi-num">{n}</i>}<q dir="auto">{c.anchor.label}</q></header>
    {edit !== null ? <textarea autoFocus rows={2} dir="auto" value={edit} onChange={(e) => setEdit(e.target.value)} onClick={(e) => e.stopPropagation()} onBlur={() => { if (edit.trim() && edit !== c.text) void editComment(c, { text: edit }); setEdit(null); }} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.currentTarget.blur(); } if (e.key === 'Escape') setEdit(null); }} /> : <p dir="auto">{c.text}</p>}
    {c.state === 'working' && <div className="fi-busy"><Thinker mood="writing" size={15} /><span className="shimmer">Working on it</span><button type="button" onClick={(e) => { e.stopPropagation(); void stopWork(id); }}><Square />Stop</button></div>}
    {c.reply && <p className="fi-reply" dir="auto">{c.state === 'failed' && <CircleAlert />}{c.reply}</p>}
    {c.state !== 'working' && <footer onClick={(e) => e.stopPropagation()}>
      {c.state !== 'done' && <button type="button" className="hot" onClick={() => void askAll(id, [c.id])}><Sparkles />{c.state === 'failed' ? 'Try again' : 'Change it'}</button>}
      {c.state === 'done' && c.versionBefore && <button type="button" onClick={() => void takeBack(id, c.versionBefore!, c.id)}><Undo2 />Take back</button>}
      {c.state !== 'done' && <button type="button" onClick={() => setEdit(c.text)}><Pencil />Edit</button>}
      <button type="button" onClick={() => void dropComment(c)}><Trash2 />{c.state === 'done' ? 'Clear' : 'Delete'}</button></footer>}
  </motion.article>;
}
function Rail({ id, file, focus, onFocus, onClose, ask }: { id: string; file: OpenFile; focus: string | null; onFocus: (id: string | null) => void; onClose: () => void; ask: (t: string) => void }) {
  const [text, setText] = useState(''), open = file.comments.filter((c) => c.state !== 'done'), done = file.comments.filter((c) => c.state === 'done').reverse(), ready = open.filter((c) => c.state !== 'working'), model = useApp((s) => s.models.find((m) => m.id === (s.picks[0] ?? s.settings.defaultModel)));
  const say = () => { if (text.trim()) { ask(text); setText(''); } };
  return <motion.aside className="fi-rail" aria-label="Comments" initial={{ opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0, transition: { duration: 0.4, ease } }} exit={{ opacity: 0, x: 30, transition: { duration: 0.16 } }}>
    <header><b>Comments</b>{ready.length > 1 && <Btn className="slim" onClick={() => void askAll(id, ready.map((c) => c.id))}><Sparkles />Change all {ready.length}</Btn>}<IconBtn label="Close comments" side="bottom" onClick={onClose}><X /></IconBtn></header>
    <div className="fi-notes"><AnimatePresence mode="popLayout" initial={false}>{open.map((c, i) => <Note key={c.id} c={c} n={i + 1} id={id} on={focus === c.id} onFocus={onFocus} />)}{done.length > 0 && <motion.h6 layout="position" key="done">Done</motion.h6>}{done.map((c) => <Note key={c.id} c={c} n={null} id={id} on={focus === c.id} onFocus={onFocus} />)}</AnimatePresence>
      {!file.comments.length && <div className="fi-none"><MessageSquareText /><p>Select words, cells or an area and say what should change. Only that part is changed.</p></div>}</div>
    <div className="fi-ask"><textarea rows={1} dir="auto" value={text} placeholder={`Change the whole ${KIND[file.meta.kind].name.toLowerCase()}`} onChange={(e) => { setText(e.target.value); e.target.style.height = 'auto'; e.target.style.height = `${Math.min(140, e.target.scrollHeight)}px`; }} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); say(); (e.target as HTMLTextAreaElement).style.height = 'auto'; } }} /><div>{model && <small><Logo id={model.id} size={13} />{model.name}</small>}<span className="gap" /><button type="button" className="icon-btn send" aria-label="Send" disabled={!text.trim()} onClick={say}><ArrowUp /></button></div></div>
  </motion.aside>;
}

function HistoryBox({ id, open, onClose }: { id: string; open: boolean; onClose: () => void }) {
  const [list, setList] = useState<FileVersion[] | null>(null), [at, setAt] = useState<string | null>(null), [seen, setSeen] = useState<FileData | null>(null);
  useEffect(() => { if (open) void flush(id).then(() => attempt(() => api<FileVersion[]>(`/files/${id}/versions`))).then((l) => { if (l) { setList(l); setAt(l[0]?.id ?? null); } }); else { setList(null); setSeen(null); } }, [open, id]);
  useEffect(() => { if (!at || !open) return; let old = false; void attempt(() => api<FileData>(`/files/${id}/versions/${at}`)).then((d) => { if (!old && d) setSeen(d); }); return () => { old = true; }; }, [at]);
  return <Modal open={open} onClose={onClose} title="History" wide><div className="fi-history"><div className="fi-versions">{list?.map((v, i) => <button type="button" key={v.id} className={v.id === at ? 'is-on' : ''} onClick={() => setAt(v.id)}><b dir="auto">{i === 0 ? 'Now' : v.note || 'Your edits'}</b><small>{v.by === 'ai' ? 'By the AI' : 'By you'}, {ago(v.created)}</small></button>)}{!list && <div className="loading slim"><i /><i /><i /></div>}</div>
    <div className="fi-then"><div className="fi-seen">{seen ? <Thumb data={seen} width={440} tall /> : <div className="loading slim"><i /><i /></div>}</div><footer><Btn kind="main" disabled={!at || at === list?.[0]?.id} onClick={() => { if (at) void restore(id, at); onClose(); }}><RotateCcw />Go back to this version</Btn></footer></div></div></Modal>;
}

/** One file, open for work: beside a chat, or filling the page. */
export function WorkView({ id, page }: { id: string; page?: boolean }) {
  const file = useFile(id), gone = useFiles((s) => s.gone[id]), root = useRef<HTMLDivElement>(null), [mode, setMode] = useState<'edit' | 'comment'>('edit'), [rail, setRail] = useState(false), [focus, setFocus] = useState<string | null>(null), [draft, setDraft] = useState<{ anchor: Anchor; at: DOMRect } | null>(null), [history, setHistory] = useState(false), [present, setPresent] = useState(false);
  const opened = file?.comments.filter((c) => c.state !== 'done').length ?? 0;
  useEffect(() => { if (page) document.title = file?.meta.title ? `${file.meta.title} · AI Chat` : 'AI Chat'; }, [file?.meta.title, page]);
  useEffect(() => { const f = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); void flush(id); } if (e.key === 'Escape' && mode === 'comment' && !draft) setMode('edit'); }; addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, [id, mode, draft]);
  useEffect(() => () => void flush(id), [id]);
  const shut = () => (page ? go('/files') : set({ work: null }));
  if (gone) return <div className="work-view"><div className="empty"><h2>This file is gone</h2><p>It was deleted.</p><Btn kind="main" onClick={shut}>Close</Btn></div></div>;
  if (!file) return <div className="work-view"><div className="loading"><i /><i /><i /></div></div>;
  const { meta, data } = file, props: EditorProps = {
    id, file, mode, comments: file.comments, focus, draft: draft?.anchor ?? null, onDraft: (anchor, at) => setDraft({ anchor, at }), onFocus: (c) => { setFocus(c); if (c) setRail(true); },
    tools: <div className="fi-modes" role="radiogroup" aria-label="What a click does"><button type="button" role="radio" aria-checked={mode === 'edit'} onClick={() => setMode('edit')}><MousePointer2 /><span>Edit</span></button><button type="button" role="radio" aria-checked={mode === 'comment'} onClick={() => setMode('comment')}><MessageSquareText /><span>Comment</span></button></div>,
  };
  const sendNote = async (text: string, ask: boolean) => { const a = draft!.anchor; setDraft(null); setMode('edit'); setRail(true); await comment(id, a, text, ask); };
  return <div ref={root} className={`work-view${page ? ' is-page' : ''}`}>
    <header className="fi-head"><KindIcon kind={meta.kind} /><Title id={id} title={meta.title} /><span className="fi-saved" data-bad={!!file.trouble || undefined} title={file.trouble}>{file.trouble ? 'Not saved yet' : file.saving || file.dirty ? 'Saving' : 'Saved'}</span><span className="gap" />
      {meta.kind === 'deck' && <Btn className="slim" onClick={() => setPresent(true)}><Play />Present</Btn>}
      <IconBtn label="Comments" side="bottom" className={rail ? 'is-on' : ''} aria-pressed={rail} onClick={() => setRail(!rail)}><span className="anchor"><MessagesSquare />{opened > 0 && <em className="fi-count">{opened}</em>}</span></IconBtn>
      <Pop align="end" width={270} button={({ toggle, ref, open }) => <IconBtn label="Download" side="bottom" aria-expanded={open} onClick={toggle}><span ref={ref} className="anchor"><Download /></span></IconBtn>}>{(close) => <DownloadItems id={id} close={close} />}</Pop>
      <Pop align="end" width={220} button={({ toggle, ref, open }) => <IconBtn label="More" side="bottom" aria-expanded={open} onClick={toggle}><span ref={ref} className="anchor"><MoreHorizontal /></span></IconBtn>}>{(close) => <><Item icon={<History />} onClick={() => { close(); setHistory(true); }}>History</Item><Item icon={<Copy />} onClick={() => { close(); void flush(id).then(() => attempt(() => api(`/files/${id}/copy`, 'POST'))).then((m) => { if (m) { go(`/f/${m.id}`); toast('This is the copy'); } }); }}>Make a copy</Item>{meta.threadId && page && <Item icon={<MessagesSquare />} onClick={() => { close(); go(`/c/${meta.threadId}`); set({ work: { id } }); }}>Open its chat</Item>}<hr /><Item icon={<Trash2 />} danger onClick={() => { close(); if (confirm(`Delete “${meta.title}”? This cannot be undone.`)) void removeFile(id).then((ok) => ok && page && go('/files')); }}>Delete</Item></>}</Pop>
      {!page && <span className="fi-full"><IconBtn label="Open full page" side="bottom" onClick={() => go(`/f/${id}`)}><Maximize2 /></IconBtn></span>}<IconBtn label={page ? 'Back to files' : 'Close'} side="bottom" onClick={shut}><X /></IconBtn></header>
    <div className="fi-main"><div className="fi-stage" data-kind={meta.kind}><Guard key={id}><Suspense fallback={<div className="loading"><i /><i /><i /></div>}>{meta.kind === 'doc' ? <DocEditor key={id} {...props} /> : meta.kind === 'sheet' ? <SheetEditor key={id} {...props} /> : <DeckEditor key={id} {...props} present={present} onPresent={setPresent} />}</Suspense></Guard>
      <AnimatePresence>{mode === 'comment' && <motion.p className="fi-hint glass" initial={{ opacity: 0, y: 14, x: '-50%' }} animate={{ opacity: 1, y: 0, x: '-50%' }} exit={{ opacity: 0, x: '-50%' }} transition={{ duration: 0.3, ease }}><MessageSquareText />{meta.kind === 'sheet' ? 'Select the cells you want to talk about' : 'Click a part, or draw a box around an area'}<button type="button" onClick={() => setMode('edit')}>Done</button></motion.p>}</AnimatePresence></div>
      <AnimatePresence>{rail && <Rail id={id} file={file} focus={focus} onFocus={setFocus} onClose={() => { setRail(false); setFocus(null); }} ask={(t) => void comment(id, { whole: true, label: `The whole ${KIND[meta.kind].name.toLowerCase()}` }, t, true)} />}</AnimatePresence></div>
    <AnimatePresence>{draft && <DraftBox key="draft" at={draft.at} anchor={draft.anchor} kind={meta.kind} onClose={() => setDraft(null)} onSend={(t, a) => void sendNote(t, a)} />}</AnimatePresence>
    <HistoryBox id={id} open={history} onClose={() => setHistory(false)} />
  </div>;
}
function Title({ id, title }: { id: string; title: string }) {
  const [v, set] = useState(title), busy = useRef(false);
  useEffect(() => { if (!busy.current) set(title); }, [title]);
  return <input className="fi-title" dir="auto" aria-label="Name of the file" value={v} size={Math.max(6, Math.min(46, [...v].length + 1))} onFocus={() => { busy.current = true; }} onChange={(e) => set(e.target.value)} onBlur={() => { busy.current = false; if (v.trim() && v !== title) void renameFile(id, v.trim()); else set(title); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { set(title); setTimeout(() => (e.target as HTMLElement).blur()); } }} />;
}

/** The panel beside the chat. */
export function WorkPanel({ children }: { children: ReactNode }) {
  const [w, setW] = useState(() => Number(localStorage.aichatWork) || 62);
  const drag = (e: React.PointerEvent) => { const el = e.currentTarget as HTMLElement; el.setPointerCapture(e.pointerId); const box = el.closest('.main')!.getBoundingClientRect(); document.body.classList.add('resizing'); const move = (m: PointerEvent) => { const v = Math.min(76, Math.max(36, ((box.right - m.clientX) / box.width) * 100)); setW(v); localStorage.aichatWork = String(v); }; const up = () => { el.removeEventListener('pointermove', move); document.body.classList.remove('resizing'); }; el.addEventListener('pointermove', move); el.addEventListener('pointerup', up, { once: true }); };
  return <motion.section className="canvas work-panel" aria-label="File" style={{ '--w': `${w}%` } as any} initial={{ opacity: 0, x: 60 }} animate={{ opacity: 1, x: 0, transition: { duration: 0.45, ease } }} exit={{ opacity: 0, x: 40, transition: { duration: 0.2 } }}><div className="grip" onPointerDown={drag} />{children}</motion.section>;
}
export { Clock, createFile, Expand, Shrink };
