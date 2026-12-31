import { forwardRef, useEffect, useId, useImperativeHandle, useRef, useState, type ReactNode } from 'react';
import { asPart, fromPart, getUpload, onUpload, retryUpload, startUpload } from '../lib/uploads';
import { toast } from '../lib/store';
import { warm } from './Smart';

/**
 * The writing surface. Files are part of the sentence: they go in where the cursor is, move with the
 * text, can be deleted with Backspace and are sent in the same place.
 */
export type Piece = { type: 'text'; text: string } | { type: 'upload'; id: string } | { type: 'data-file'; data: any } | { type: 'data-chat'; data: { id: string; title: string } };
export interface EditorHandle {
  read(): Piece[];
  write(p: Piece[]): void;
  text(t: string): void;
  addFiles(f: Iterable<File>, at?: { x: number; y: number }): void;
  focus(): void;
  /** Puts a chat in the place of the @words before the cursor. */
  mention(c: { id: string; title: string }): void;
  /** Types text where the cursor is. */
  insert(t: string): void;
  /** Words that are being spoken: they stand in the text at once and may still change until the end. */
  spoken(t: string | null, final?: boolean): void;
  /** Adds the rest of a suggested message behind what is written. */
  complete(t: string): void;
  box(): HTMLElement | null;
}
const held = new Map<string, any>(); // older text files, stored inside the message itself
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const DOC = '<svg viewBox="0 0 20 20"><path d="M5.500 2.500h6l4 4v11h-10zM11.500 2.500v4h4M8 10.500h5M8 13.500h5"/></svg>';

function chip(id: string) {
  const u = getUpload(id), old = held.get(id);
  const name = u?.name ?? old?.name ?? 'file';
  return `<span class="att" contenteditable="false" dir="ltr" data-up="${id}" data-state="${u?.state ?? 'done'}" style="--p:${u?.progress ?? 1}" title="${esc(name)}"><span class="att-pic">${u?.preview ? `<img src="${esc(u.preview)}" alt="">` : DOC}<svg class="att-ring" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle class="v" cx="12" cy="12" r="9" pathLength="1"/></svg></span><span class="att-name">${esc(name)}</span><span class="att-x" role="button" aria-label="Remove ${esc(name)}"><svg viewBox="0 0 20 20"><path d="M6 6l8 8M14 6l-8 8"/></svg></span></span>`;
}

const chatChip = (c: { id: string; title: string }) => `<span class="att att-chat" contenteditable="false" data-chat="${esc(c.id)}" data-title="${esc(c.title)}" title="${esc(c.title)}"><span class="att-at">@</span><span class="att-name" dir="auto">${esc(c.title)}</span><span class="att-x" role="button" aria-label="Remove ${esc(c.title)}"><svg viewBox="0 0 20 20"><path d="M6 6l8 8M14 6l-8 8"/></svg></span></span>`;
/** The words after an @ that the cursor stands behind. */
function atWords(box: Node | null): { node: Text; from: number; to: number; q: string } | null {
  const s = getSelection(), n = s?.anchorNode;
  if (!s?.isCollapsed || n?.nodeType !== 3 || !box?.contains(n)) return null;
  const m = n.nodeValue!.slice(0, s.anchorOffset).match(/(?:^|[\s\u00a0(])@([^@\n]{0,40})$/);
  return m ? { node: n as Text, from: s.anchorOffset - m[1]!.length - 1, to: s.anchorOffset, q: m[1]!.replace(/\u00a0/g, ' ') } : null;
}

function read(root: Node): Piece[] {
  const out: Piece[] = [];
  const add = (t: string) => { const l = out[out.length - 1]; if (l?.type === 'text') l.text += t; else out.push({ type: 'text', text: t }); };
  const walk = (n: Node) => n.childNodes.forEach((c) => {
    if (c.nodeType === 3) add(c.nodeValue!.replace(/\u00a0/g, ' ').replace(/\u200b/g, ''));
    else if (c instanceof HTMLElement) {
      const id = c.dataset.up;
      if (c.dataset.chat) out.push({ type: 'data-chat', data: { id: c.dataset.chat, title: c.dataset.title ?? '' } });
      else if (id) out.push(held.has(id) ? { type: 'data-file', data: held.get(id) } : { type: 'upload', id });
      else if (c.tagName === 'BR') add('\n');
      else { if (/^(DIV|P)$/.test(c.tagName) && out.length) add('\n'); walk(c); }
    }
  });
  walk(root);
  return out;
}
export const plain = (p: Piece[]) => p.map((x) => (x.type === 'text' ? x.text : '')).join('');
export const uploadIds = (p: Piece[]) => p.flatMap((x) => (x.type === 'upload' ? [x.id] : []));
/** Ready to send: outer blank space removed, files as links. */
export function toContent(p: Piece[]) {
  const out: any[] = p.map((x) => (x.type === 'text' ? { ...x } : x.type === 'upload' ? asPart(getUpload(x.id)!) : x));
  const first = out[0], last = out[out.length - 1];
  if (first?.type === 'text') first.text = first.text.trimStart();
  if (last?.type === 'text') last.text = last.text.trimEnd();
  return out.filter((x) => x.type !== 'text' || x.text);
}
export const fromParts = (parts: any[]): Piece[] => parts.flatMap((p): Piece[] => (p.type === 'text' ? [{ type: 'text', text: p.text }] : p.type === 'file' ? [{ type: 'upload', id: fromPart(p).id }] : p.type === 'data-file' || p.type === 'data-chat' ? [p] : []));

export const Editor = forwardRef<EditorHandle, {
  placeholder: string; dir: 'auto' | 'ltr' | 'rtl'; label: string; rtl?: boolean; locked?: boolean; initial?: Piece[];
  onChange: (p: Piece[]) => void; onKeyDown?: (e: React.KeyboardEvent) => void; onAt?: (q: string | null) => void;
  /** A suggested message: what is typed of it already, and the rest. */
  ghost?: { /** Not given when there are files or several lines in it. */ typed?: string; rest: string; dir: 'auto' | 'ltr' | 'rtl' } | null; onTake?: () => void; children?: ReactNode;
}>(function Editor({ ghost, onTake, children, onAt, placeholder, dir, rtl, label, locked, initial, onChange, onKeyDown }, ref) {
  const box = useRef<HTMLDivElement>(null), caret = useRef<Range | null>(null), [empty, setEmpty] = useState(true);
  const at = useRef(onAt), voice = useRef<HTMLElement | null>(null), hint = useId();
  at.current = onAt;
  const changed = () => { const p = read(box.current!); setEmpty(!p.some((x) => x.type !== 'text' || x.text.replace(/\n$/, ''))); onChange(p); };

  // The cursor is remembered, because picking a file moves the focus away.
  useEffect(() => {
    const f = () => { const s = getSelection(); if (s?.rangeCount && box.current?.contains(s.anchorNode)) caret.current = s.getRangeAt(0).cloneRange(); if (box.current?.contains(document.activeElement)) at.current?.(atWords(box.current)?.q ?? null); };
    document.addEventListener('selectionchange', f);
    return () => document.removeEventListener('selectionchange', f);
  }, []);
  useEffect(() => onUpload((id) => {
    const el = box.current?.querySelector<HTMLElement>(`[data-up="${id}"]`), u = getUpload(id);
    if (!el || !u) return;
    if (el.dataset.state !== u.state && u.state === 'failed') toast(u.error ?? 'The upload failed', { tone: 'bad' });
    el.dataset.state = u.state;
    el.style.setProperty('--p', String(u.progress));
    el.title = u.state === 'failed' ? `${u.name}: ${u.error}. Click to try again.` : u.name;
  }), []);

  const place = (r: Range | null) => {
    const b = box.current!, s = getSelection()!;
    b.focus({ preventScroll: true });
    let at = r;
    if (!at || !b.contains(at.startContainer)) { at = document.createRange(); at.selectNodeContents(b); at.collapse(false); }
    s.removeAllRanges(); s.addRange(at);
    return at;
  };
  const insert = (html: string) => {
    // execCommand keeps the browser's own undo working, which direct changes would break.
    if (!document.execCommand('insertHTML', false, html)) { const r = place(caret.current); r.deleteContents(); r.insertNode(r.createContextualFragment(html)); r.collapse(false); }
    changed();
  };
  const addFiles = (files: Iterable<File>, at?: { x: number; y: number }) => {
    // The live cursor wins; the remembered one is only for when the focus has moved to a button or a file window.
    const now = getSelection();
    let r = now?.rangeCount && box.current!.contains(now.anchorNode) ? now.getRangeAt(0).cloneRange() : caret.current;
    if (at) {
      const d = document as any, p = d.caretPositionFromPoint?.(at.x, at.y);
      if (p && box.current!.contains(p.offsetNode)) { r = document.createRange(); r.setStart(p.offsetNode, p.offset); } else r = d.caretRangeFromPoint?.(at.x, at.y) ?? r;
    }
    const ids: string[] = [];
    for (const f of files) { if (box.current!.querySelectorAll('.att').length + ids.length >= 10) { toast('10 files at most'); break; } const u = startUpload(f); if (typeof u === 'string') toast(u, { tone: 'bad' }); else ids.push(u.id); }
    if (!ids.length) return;
    const range = place(r), before = range.startContainer.nodeType === 3 ? range.startContainer.nodeValue!.slice(0, range.startOffset) : '';
    insert(`${before && !/\s$/.test(before) ? ' ' : ''}${ids.map(chip).join(' ')}&nbsp;`);
  };
  const write = (p: Piece[]) => {
    const b = box.current!;
    b.innerHTML = p.map((x) => { if (x.type === 'text') return esc(x.text).replace(/\n/g, '<br>'); if (x.type === 'upload') return chip(x.id); if (x.type === 'data-chat') return chatChip(x.data); const id = `h${Math.random().toString(36).slice(2, 10)}`; held.set(id, x.data); return chip(id); }).join('');
    caret.current = null;
    changed();
  };
  useImperativeHandle(ref, () => ({ read: () => read(box.current!), write, text: (t) => { write([{ type: 'text', text: t }]); place(null); }, addFiles, focus: () => { place(caret.current); },
    mention: (c) => { place(caret.current); const w = atWords(box.current); if (w) { const r = document.createRange(); r.setStart(w.node, w.from); r.setEnd(w.node, w.to); place(r); } insert(`${chatChip(c)}&nbsp;`);
      // The browser may leave the cursor in front of the new piece. It belongs behind it.
      const s = getSelection(), chips = [...box.current!.querySelectorAll<HTMLElement>(`[data-chat="${c.id}"]`)], here = s?.rangeCount ? s.getRangeAt(0) : null, el = here ? chips.findLast((x) => { const r = document.createRange(); r.selectNode(x); return Math.abs([...box.current!.childNodes].indexOf(x) - (here.startContainer === box.current ? here.startOffset : [...box.current!.childNodes].findIndex((n) => n.contains(here.startContainer)))) <= 2; }) ?? chips.at(-1) : chips.at(-1);
      if (el) { let after = el.nextSibling; if (after?.nodeType !== 3) { after = document.createTextNode('\u00a0'); el.after(after); } const r = document.createRange(); r.setStart(after, Math.min(1, after.textContent!.length)); r.collapse(true); place(r); caret.current = r.cloneRange(); }
      changed(); at.current?.(null); },
    spoken: (t, final) => {
      const b = box.current!;
      if (t === null) { voice.current?.remove(); voice.current = null; changed(); return; }
      if (!voice.current || !b.contains(voice.current)) {
        if (!t) return;
        const r = place(caret.current), el = document.createElement('span');
        el.className = 'spoken'; r.deleteContents(); r.insertNode(el); voice.current = el;
      }
      const el = voice.current, prev = el.previousSibling, next = el.nextSibling;
      el.textContent = `${prev && !/\s$/.test(prev.textContent ?? '') ? ' ' : ''}${t}${next && next.textContent && !/^\s/.test(next.textContent) ? ' ' : ''}`;
      const r = document.createRange();
      if (final) { const words = document.createTextNode(el.textContent!); el.replaceWith(words); voice.current = null; r.setStart(words, words.length); } else r.setStartAfter(el);
      r.collapse(true); place(r); b.scrollTop = b.scrollHeight;
      changed();
    },
    box: () => box.current,
    complete: (t) => { place(null); document.execCommand('insertText', false, t); changed(); warm(box.current!, t.length); },
    insert: (t) => { const r = place(caret.current), before = r.startContainer.nodeType === 3 ? r.startContainer.nodeValue!.slice(0, r.startOffset) : ''; document.execCommand('insertText', false, before && !/\s$/.test(before) && t !== '@' ? ` ${t}` : t); changed(); } }));
  useEffect(() => { if (initial?.length) write(initial); }, []);

  return (
    <div className={`editor${empty ? ' is-empty' : ''}${locked ? ' locked' : ''}${ghost ? ' has-ghost' : ''}`}>
      <div ref={box} contentEditable={!locked} suppressContentEditableWarning role="textbox" aria-multiline aria-label={label} dir={empty && dir === 'auto' ? (ghost && ghost.dir !== 'auto' ? ghost.dir : rtl ? 'rtl' : 'ltr') : dir} spellCheck aria-describedby={ghost ? hint : undefined}
        onInput={changed}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          onKeyDown?.(e);
          if (e.defaultPrevented) return;
          if (e.key === 'Enter') { e.preventDefault(); document.execCommand('insertLineBreak'); }
          if ((e.ctrlKey || e.metaKey) && /^[biu]$/i.test(e.key)) e.preventDefault(); // plain text only
        }}
        onPaste={(e) => {
          e.preventDefault();
          const files = [...e.clipboardData.files], text = e.clipboardData.getData('text/plain');
          if (files.length && !text) addFiles(files); else if (text) { document.execCommand('insertText', false, text); changed(); } else if (files.length) addFiles(files);
        }}
        onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); e.stopPropagation(); addFiles(e.dataTransfer.files, { x: e.clientX, y: e.clientY }); box.current?.dispatchEvent(new Event('dropped', { bubbles: true })); } }}
        onClick={(e) => {
          const t = e.target as Element, el = t.closest<HTMLElement>('.att');
          if (!el) return;
          if (t.closest('.att-x')) { const r = document.createRange(); r.selectNode(el); place(r); document.execCommand('delete'); changed(); } else if (el.dataset.state === 'failed') retryUpload(el.dataset.up!);
        }} />
      {ghost ? <><span className="guess" dir={ghost.dir} aria-hidden>{ghost.typed === undefined ? <span className="ghost-typed" dangerouslySetInnerHTML={{ __html: (box.current?.innerHTML ?? '').replace(/<br>$/, '') }} /> : <span className="ghost-typed">{ghost.typed}</span>}{ghost.rest}<button type="button" tabIndex={-1} onPointerDown={(e) => e.preventDefault()} onClick={onTake}><span className="ghost-key">Tab</span><span className="ghost-tap">{ghost.dir === 'rtl' ? 'استفاده' : 'Use'}</span></button></span><span id={hint} className="ghost-say">Suggested message: {ghost.typed}{ghost.rest}. Press Tab to use it, or Escape to hide it.</span></>
        : <span key={placeholder} className="placeholder" dir={rtl ? 'rtl' : 'ltr'} aria-hidden>{placeholder}</span>}
      {children}
    </div>
  );
});
