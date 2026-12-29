import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react';
import { AnimatePresence, motion } from 'motion/react';
import { AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, ChartColumn, ChevronDown, Highlighter, ImagePlus, Info, Italic, Link2, List, ListChecks, ListOrdered, MessageSquarePlus, Minus, Palette, Plus, Quote, Redo2, SeparatorHorizontal, Strikethrough, Table2, Trash2, Underline, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { DocData } from '../../shared/files';
import { ease, IconBtn, Item, Pop } from '../ui/base';
import { areaToAnchor, EDGE, GAP, Pages, PAPER, paginate, showMarks, type Mark } from './doc-pages';
import { extensions, readBlocks, writeBlocks } from './doc-schema';
import { change, pickPicture, sendPicture } from './state';
import type { EditorProps } from './Work';

const INKS = ['#0b0d12', '#565d6b', '#2563ff', '#0b7d4e', '#a15c00', '#c92a2a', '#7a52e0'];
const on = (ed: Editor) => ({
  bold: ed.isActive('bold'), italic: ed.isActive('italic'), underline: ed.isActive('underline'), strike: ed.isActive('strike'), mark: ed.isActive('highlight'), link: ed.isActive('link'), ul: ed.isActive('bulletList'), ol: ed.isActive('orderedList'), tasks: ed.isActive('taskList'), quote: ed.isActive('blockquote'), table: ed.isActive('table'), callout: ed.isActive('callout') ? (ed.getAttributes('callout').tone as string) : '',
  kind: [1, 2, 3].find((l) => ed.isActive('heading', { level: l })) ?? (ed.getAttributes('paragraph').lead ? 'lead' : 0), align: (['center', 'right', 'left', 'justify'] as const).find((a) => ed.isActive({ textAlign: a })) ?? '', undo: ed.can().undo(), redo: ed.can().redo(), empty: ed.state.selection.empty, words: ed.state.doc.textContent.trim() ? ed.state.doc.textBetween(0, ed.state.doc.content.size, ' ').trim().split(/\s+/).length : 0,
});
const KINDS: [number | 'lead', string][] = [[0, 'Text'], [1, 'Title'], [2, 'Heading'], [3, 'Small heading'], ['lead', 'Opening line']];
const setKind = (ed: Editor, k: number | 'lead') => { const c = ed.chain().focus(); if (k === 0 || k === 'lead') c.setParagraph().updateAttributes('paragraph', { lead: k ? '1' : null }).run(); else c.setHeading({ level: k as 1 }).run(); };
const askLink = (ed: Editor) => { const now = ed.getAttributes('link').href ?? '', url = prompt('Link address (leave empty to remove)', now); if (url === null) return; if (!url.trim()) ed.chain().focus().extendMarkRange('link').unsetLink().run(); else ed.chain().focus().extendMarkRange('link').setLink({ href: /^[a-z]+:/i.test(url) ? url : `https://${url}` }).run(); };

function Marks({ ed, s }: { ed: Editor; s: ReturnType<typeof on> }) {
  const c = () => ed.chain().focus();
  return <><IconBtn label="Bold (Ctrl B)" side="bottom" className={s.bold ? 'is-on' : ''} onClick={() => c().toggleBold().run()}><Bold /></IconBtn><IconBtn label="Italic (Ctrl I)" side="bottom" className={s.italic ? 'is-on' : ''} onClick={() => c().toggleItalic().run()}><Italic /></IconBtn><IconBtn label="Underline (Ctrl U)" side="bottom" className={s.underline ? 'is-on' : ''} onClick={() => c().toggleUnderline().run()}><Underline /></IconBtn>
    <Pop width={196} button={({ toggle, ref, open }) => <IconBtn label="Colour and more" side="bottom" aria-expanded={open} onClick={toggle}><span ref={ref} className="anchor"><Palette /></span></IconBtn>}>{(close) => <><div className="fi-inks">{INKS.map((i) => <button type="button" key={i} aria-label={`Text colour ${i}`} style={{ '--sw': i } as any} onClick={() => { close(); if (i === INKS[0]) c().unsetColor().run(); else c().setColor(i).run(); }} />)}</div><hr /><Item icon={<Highlighter />} on={s.mark} onClick={() => { close(); c().toggleHighlight().run(); }}>Highlight</Item><Item icon={<Strikethrough />} on={s.strike} onClick={() => { close(); c().toggleStrike().run(); }}>Strike through</Item></>}</Pop>
    <IconBtn label="Link" side="bottom" className={s.link ? 'is-on' : ''} onClick={() => askLink(ed)}><Link2 /></IconBtn></>;
}

export function DocEditor({ id, file, mode, comments, focus, onDraft, onFocus, draft, tools }: EditorProps) {
  const data = file.data as DocData, wrap = useRef<HTMLDivElement>(null), paper = useRef<HTMLDivElement>(null), [pages, setPages] = useState(1), [fit, setFit] = useState({ k: 1, flow: false }), [area, setArea] = useState<{ x: number; y: number; w: number; h: number } | null>(null), [pins, setPins] = useState<{ id: string; y: number; n: number }[]>([]), [bubble, setBubble] = useState<{ x: number; y: number } | null>(null);
  const kind = data.paper === 'letter' ? 'letter' : 'a4', P = PAPER[kind], layoutNow = useRef(() => {}), queued = useRef(0);
  const exts = useMemo(() => [...extensions(data.dir === 'rtl' ? 'از اینجا بنویسید' : 'Start writing'), Pages], []);
  // The editor exists before its place on the page does. Everything that measures or fills it waits for that.
  const [ready, setReady] = useState(false);
  const made = useEditor({
    onCreate: () => setReady(true),
    extensions: exts, content: '<p></p>', immediatelyRender: true, shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: { class: 'fd-text', spellcheck: 'true' },
      handlePaste: (_v, e) => { const f = [...(e.clipboardData?.files ?? [])].filter((x) => x.type.startsWith('image/')); if (!f.length || e.clipboardData?.getData('text/html')) return false; f.forEach((x) => void sendPicture(x).then((src) => src && edRef.current?.chain().focus().insertContent({ type: 'picture', attrs: { src } }).run())); return true; },
      handleDrop: (v, e) => { const f = [...((e as DragEvent).dataTransfer?.files ?? [])].filter((x) => x.type.startsWith('image/')); if (!f.length) return false; const at = v.posAtCoords({ left: (e as DragEvent).clientX, top: (e as DragEvent).clientY })?.pos ?? v.state.doc.content.size; f.forEach((x) => void sendPicture(x).then((src) => src && edRef.current?.chain().insertContentAt(at, { type: 'picture', attrs: { src } }).run())); return true; },
    },
    onUpdate: ({ editor, transaction }) => { schedule(); if (transaction.getMeta('outside')) return; change(id, (d: DocData) => { const blocks = readBlocks(editor); return blocks.length === d.blocks.length && blocks.every((b, i) => b.id === d.blocks[i]!.id && b.html === d.blocks[i]!.html) ? d : { ...d, blocks }; }, 'type', false); },
  });
  const ed = ready && made && !made.isDestroyed ? made : null, edRef = useRef(ed); edRef.current = ed;
  const schedule = useCallback(() => { if (!queued.current) queued.current = requestAnimationFrame(() => { queued.current = 0; layoutNow.current(); }); }, []);
  const s = useEditorState({ editor: made, selector: ({ editor }) => on(editor) });

  // The text comes in from outside: at the start, after an edit by the AI, after going back to an older version.
  const seen = useRef(-1);
  useLayoutEffect(() => { if (!ed || ed.isDestroyed || seen.current === file.outside) return; writeBlocks(ed, data.blocks, seen.current >= 0); if (seen.current < 0) ed.commands.setTextSelection(1); seen.current = file.outside; schedule(); }, [ed, file.outside]);

  const open = useMemo(() => comments.filter((c) => c.state !== 'done'), [comments]);
  layoutNow.current = () => {
    if (!ed || ed.isDestroyed || !paper.current) return;
    setPages(paginate(ed, fit.flow ? null : kind));
    const box = paper.current.getBoundingClientRect(), k = box.width / paper.current.offsetWidth || 1, used: number[] = [];
    setPins(open.flatMap((c, i) => { const el = ed.view.dom.querySelector(`[data-note~="${c.id}"]`) ?? ed.view.dom.querySelector(`[data-b="${c.anchor.units?.[0]}"]`); if (!el) return []; let y = (el.getBoundingClientRect().top - box.top) / k; while (used.some((u) => Math.abs(u - y) < 30)) y += 30; used.push(y); return [{ id: c.id, y, n: i + 1 }]; }));
  };
  useEffect(() => { const o = new ResizeObserver(schedule); if (ed) o.observe(ed.view.dom); void document.fonts?.ready.then(schedule); return () => o.disconnect(); }, [ed]);
  useEffect(() => { const w = wrap.current!, f = () => { const cw = w.clientWidth, flow = cw < 600; setFit((o) => { const k = flow ? 1 : Math.min(1.15, (cw - 56) / P.w); return o.flow === flow && Math.abs(o.k - k) < 0.004 ? o : { k, flow }; }); }; const o = new ResizeObserver(f); o.observe(w); f(); return () => o.disconnect(); }, [P.w]);
  useEffect(schedule, [fit, kind, data.font, data.dir, comments]);

  // Marks: open comments, the ones being worked on, and what has just changed.
  const freshOn = Date.now() - file.fresh.at < 3000 ? file.fresh.units : [];
  useEffect(() => {
    if (!ed) return;
    const m: Mark[] = open.filter((c) => c.anchor.units?.length).map((c) => ({ id: c.id, units: c.anchor.units!, quote: c.anchor.quote, look: c.state === 'working' ? 'working' : focus === c.id ? 'focus' : 'note' }));
    if (draft?.units) m.push({ id: 'draft', units: draft.units, quote: draft.quote, look: 'focus' });
    if (freshOn.length) m.push({ id: 'fresh', units: freshOn, look: 'fresh' });
    showMarks(ed, m); schedule();
  }, [ed, open, focus, draft, file.fresh.at, file.outside]);
  useEffect(() => { if (!freshOn.length || !ed) return; const el = ed.view.dom.querySelector(`[data-b="${freshOn[0]}"]`), r = el?.getBoundingClientRect(), w = wrap.current!.getBoundingClientRect(); if (el && r && (r.top < w.top || r.bottom > w.bottom)) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); const t = setTimeout(() => { if (!ed.isDestroyed) showMarks(ed, []); layoutNow.current(); }, 2800); return () => clearTimeout(t); }, [file.fresh.at]);
  useEffect(() => { if (!focus || !ed) return; (ed.view.dom.querySelector(`[data-note~="${focus}"]`) ?? ed.view.dom.querySelector(`[data-b="${comments.find((c) => c.id === focus)?.anchor.units?.[0]}"]`))?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, [focus]);
  useEffect(() => { ed?.setEditable(mode === 'edit', false); if (mode === 'comment') setBubble(null); }, [ed, mode]);

  // The small bar over selected words.
  useEffect(() => {
    if (!ed) return;
    const f = () => { const { from, to, empty } = ed.state.selection; if (empty || mode !== 'edit' || !ed.isFocused || !ed.state.doc.textBetween(from, to, ' ').trim()) { setBubble(null); return; } const a = ed.view.coordsAtPos(from), z = ed.view.coordsAtPos(to); setBubble({ x: Math.min(innerWidth - 150, Math.max(150, a.top === z.top ? (a.left + z.right) / 2 : (Math.min(a.left, z.left) + Math.max(a.right, z.right)) / 2)), y: Math.max(110, a.top) }); };
    const up = () => setTimeout(f, 10), hide = () => setBubble(null);
    ed.on('selectionUpdate', hide); addEventListener('pointerup', up); addEventListener('keyup', up); wrap.current!.addEventListener('scroll', hide);
    const w = wrap.current!; return () => { ed.off('selectionUpdate', hide); removeEventListener('pointerup', up); removeEventListener('keyup', up); w.removeEventListener('scroll', hide); };
  }, [ed, mode]);
  const noteSelection = () => { if (!ed) return; const { from, to } = ed.state.selection, units: string[] = []; ed.state.doc.forEach((n, p) => { if (p < to && p + n.nodeSize > from && n.attrs.bid) units.push(n.attrs.bid); }); const quote = ed.state.doc.textBetween(from, to, ' ').replace(/\s+/g, ' ').trim().slice(0, 1200), a = ed.view.coordsAtPos(from), z = ed.view.coordsAtPos(to); setBubble(null); onDraft({ units, quote, label: quote.slice(0, 90) }, new DOMRect(Math.min(a.left, z.left), a.top, Math.abs(z.right - a.left), z.bottom - a.top)); };

  // Comment mode: draw an area, or click a part.
  const drawArea = (e: React.PointerEvent) => {
    if (mode !== 'comment' || !ed || e.button) return;
    e.preventDefault();
    const host = paper.current!, b = host.getBoundingClientRect(), k = b.width / host.offsetWidth || 1, x0 = e.clientX, y0 = e.clientY;
    let last = { x: x0, y: y0 };
    const rect = () => ({ left: Math.min(x0, last.x), top: Math.min(y0, last.y), right: Math.max(x0, last.x), bottom: Math.max(y0, last.y) });
    const move = (m: PointerEvent) => { last = { x: m.clientX, y: m.clientY }; const r = rect(); setArea({ x: (r.left - b.left) / k, y: (r.top - b.top) / k, w: (r.right - r.left) / k, h: (r.bottom - r.top) / k }); };
    const up = () => { removeEventListener('pointermove', move); setArea(null); const r = rect(), a = areaToAnchor(ed, r); if (!a) return; const { box, ...anchor } = a; onDraft(anchor, r.right - r.left < 8 ? box : new DOMRect(r.left, r.top, r.right - r.left, r.bottom - r.top)); };
    addEventListener('pointermove', move); addEventListener('pointerup', up, { once: true });
  };
  if (!made || !s) return null;
  const c = () => made.chain().focus(), rtl = data.dir === 'rtl', put = (p: Partial<DocData>) => change(id, (d: DocData) => ({ ...d, ...p }), '', false);
  const aligns = rtl ? ([['right', AlignRight, 'Start'], ['center', AlignCenter, 'Centre'], ['left', AlignLeft, 'End'], ['justify', AlignJustify, 'Even edges']] as const) : ([['left', AlignLeft, 'Start'], ['center', AlignCenter, 'Centre'], ['right', AlignRight, 'End'], ['justify', AlignJustify, 'Even edges']] as const), A = aligns.find((a) => a[0] === s.align) ?? aligns[0];
  return <>
    <div className="fi-bar" role="toolbar" aria-label="Document tools">
      <IconBtn label="Undo (Ctrl Z)" side="bottom" disabled={!s.undo} onClick={() => c().undo().run()}><Undo2 /></IconBtn><IconBtn label="Redo" side="bottom" disabled={!s.redo} onClick={() => c().redo().run()}><Redo2 /></IconBtn><i className="fi-sep" />
      <Pop width={200} button={({ toggle, ref, open }) => <button type="button" ref={ref} className="fi-pick" aria-expanded={open} aria-label="Kind of text" onClick={toggle}>{KINDS.find((k) => k[0] === s.kind)?.[1] ?? 'Text'}<ChevronDown /></button>}>{(close) => KINDS.map(([k, l]) => <Item key={l} className={`item fi-kind k${k}`} on={k === s.kind} onClick={() => { close(); setKind(made, k); }}>{l}</Item>)}</Pop>
      <i className="fi-sep" /><Marks ed={made} s={s} /><i className="fi-sep" />
      <Pop width={180} button={({ toggle, ref, open }) => <IconBtn label="Alignment" side="bottom" aria-expanded={open} onClick={toggle}><span ref={ref} className="anchor">{(() => { const I = A[1]; return <I />; })()}</span></IconBtn>}>{(close) => aligns.map(([a, I, l]) => <Item key={a} icon={<I />} on={A[0] === a} onClick={() => { close(); c().setTextAlign(a).run(); }}>{l}</Item>)}</Pop>
      <IconBtn label="Bullets" side="bottom" className={s.ul ? 'is-on' : ''} onClick={() => c().toggleBulletList().run()}><List /></IconBtn><IconBtn label="Numbers" side="bottom" className={s.ol ? 'is-on' : ''} onClick={() => c().toggleOrderedList().run()}><ListOrdered /></IconBtn><IconBtn label="Checklist" side="bottom" className={s.tasks ? 'is-on' : ''} onClick={() => c().toggleTaskList().run()}><ListChecks /></IconBtn><i className="fi-sep" />
      <Pop width={230} button={({ toggle, ref, open }) => <button type="button" ref={ref} className="fi-pick" aria-expanded={open} onClick={toggle}><Plus />Insert</button>}>{(close) => <>
        <Item icon={<ImagePlus />} onClick={() => { close(); void pickPicture().then((p) => p?.src && c().insertContent({ type: 'picture', attrs: p }).run()); }}>Picture</Item>
        <Item icon={<Table2 />} onClick={() => { close(); c().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(); }}>Table</Item>
        <Item icon={<ChartColumn />} onClick={() => { close(); c().insertContent({ type: 'chart' }).run(); }}>Chart</Item>
        <Item icon={<Info />} onClick={() => { close(); c().insertContent({ type: 'callout', attrs: { tone: 'info' }, content: [{ type: 'paragraph' }] }).run(); }}>Note box</Item>
        <Item icon={<Quote />} on={s.quote} onClick={() => { close(); c().toggleBlockquote().run(); }}>Quote</Item>
        <Item icon={<Minus />} onClick={() => { close(); c().setHorizontalRule().run(); }}>Line</Item>
        <Item icon={<SeparatorHorizontal />} onClick={() => { close(); c().insertContent([{ type: 'horizontalRule', attrs: { page: '1' } }, { type: 'paragraph' }]).run(); }}>New page</Item></>}</Pop>
      {s.table && <Pop width={210} button={({ toggle, ref, open }) => <button type="button" ref={ref} className="fi-pick is-on" aria-expanded={open} onClick={toggle}><Table2 />Table</button>}>{(close) => <><Item onClick={() => { close(); c().addRowBefore().run(); }}>Row above</Item><Item onClick={() => { close(); c().addRowAfter().run(); }}>Row below</Item><Item onClick={() => { close(); c().addColumnBefore().run(); }}>Column before</Item><Item onClick={() => { close(); c().addColumnAfter().run(); }}>Column after</Item><Item onClick={() => { close(); c().mergeOrSplit().run(); }}>Merge or split cells</Item><Item onClick={() => { close(); c().toggleHeaderRow().run(); }}>Header row</Item><hr /><Item danger onClick={() => { close(); c().deleteRow().run(); }}>Delete row</Item><Item danger onClick={() => { close(); c().deleteColumn().run(); }}>Delete column</Item><Item danger icon={<Trash2 />} onClick={() => { close(); c().deleteTable().run(); }}>Delete table</Item></>}</Pop>}
      {s.callout && <Pop width={170} button={({ toggle, ref, open }) => <button type="button" ref={ref} className="fi-pick is-on" aria-expanded={open} onClick={toggle}><Info />Note</button>}>{(close) => <>{([['info', 'Information'], ['good', 'Good to know'], ['warn', 'Careful']] as const).map(([t, l]) => <Item key={t} on={s.callout === t} onClick={() => { close(); c().updateAttributes('callout', { tone: t }).run(); }}>{l}</Item>)}<hr /><Item danger onClick={() => { close(); c().deleteNode('callout').run(); }}>Delete box</Item></>}</Pop>}
      <span className="gap" />{tools}
    </div>
    <div ref={wrap} className={`fd-scroll${fit.flow ? ' is-flow' : ''}${mode === 'comment' ? ' is-noting' : ''}`} onPointerDown={drawArea}>
      <div className="fd-size-box" style={fit.flow ? undefined : { width: P.w * fit.k, height: (pages * (P.h + GAP) - GAP) * fit.k }}>
        <div ref={paper} className={`fd-paper font-${data.font}${rtl ? ' fa' : ''}`} dir={data.dir} style={fit.flow ? undefined : { width: P.w, minHeight: pages * (P.h + GAP) - GAP, transform: `scale(${fit.k})`, '--edge': `${EDGE}px` } as any} onMouseDown={(e) => { if (e.target === e.currentTarget && mode === 'edit') { e.preventDefault(); made.commands.focus('end'); } }}>
          {!fit.flow && Array.from({ length: pages }, (_, i) => <div key={i} className="fd-page" style={{ top: i * (P.h + GAP), height: P.h }}>{data.numbers && pages > 1 && <span>{i + 1}</span>}</div>)}
          <EditorContent editor={made} />
          {area && <div className="fi-area" dir="ltr" style={{ left: area.x, top: area.y, width: area.w, height: area.h }} />}
          <div className="fd-pins">{pins.map((p) => { const n = open.find((x) => x.id === p.id); return <motion.button type="button" key={p.id} layout="position" className={`fi-pin${focus === p.id ? ' is-on' : ''}${n?.state === 'working' ? ' is-busy' : ''}`} style={{ top: p.y }} initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ duration: 0.35, ease }} aria-label={`Comment ${p.n}: ${n?.text}`} onPointerDown={(e) => e.stopPropagation()} onClick={() => onFocus(p.id)}>{p.n}</motion.button>; })}</div>
        </div>
      </div>
    </div>
    <footer className="fi-foot"><span>{s.words.toLocaleString('en')} words</span>{!fit.flow && <span>{pages} {pages === 1 ? 'page' : 'pages'}</span>}<span className="gap" />
      <Pop up width={220} align="end" button={({ toggle, ref, open }) => <button type="button" ref={ref} aria-expanded={open} onClick={toggle}>Page setup<ChevronDown /></button>}>{(close) => <><h6>Font</h6><Item on={data.font === 'sans'} onClick={() => { close(); put({ font: 'sans' }); }}>Modern</Item><Item on={data.font === 'serif'} onClick={() => { close(); put({ font: 'serif' }); }}>Classic</Item><h6>Paper</h6><Item on={kind === 'a4'} onClick={() => { close(); put({ paper: 'a4' }); }}>A4</Item><Item on={kind === 'letter'} onClick={() => { close(); put({ paper: 'letter' }); }}>US Letter</Item><h6>Direction</h6><Item on={!rtl} onClick={() => { close(); put({ dir: 'ltr' }); }}>Left to right</Item><Item on={rtl} onClick={() => { close(); put({ dir: 'rtl' }); }}>Right to left</Item><hr /><Item on={data.numbers} onClick={() => { close(); put({ numbers: !data.numbers }); }}>Page numbers</Item></>}</Pop></footer>
    <AnimatePresence>{bubble && mode === 'edit' && !draft && <motion.div className="fi-bubble glass" style={{ left: bubble.x, top: bubble.y }} initial={{ opacity: 0, y: 6, x: '-50%' }} animate={{ opacity: 1, y: 0, x: '-50%' }} exit={{ opacity: 0, x: '-50%', transition: { duration: 0.1 } }} transition={{ duration: 0.22, ease }} onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()}><Marks ed={made} s={s} /><i className="fi-sep" /><button type="button" className="fi-say" onClick={noteSelection}><MessageSquarePlus />Comment</button></motion.div>}</AnimatePresence>
  </>;
}
