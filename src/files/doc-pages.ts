import { Extension, type Editor } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { Anchor, DocData } from '../../shared/files';

export const PAPER = { a4: { w: 794, h: 1123 }, letter: { w: 816, h: 1056 } } as const;
export const EDGE = 84, GAP = 26;
interface Break { pos: number; h: number; tag: 'div' | 'tr'; cols: number }
export interface Mark { units: string[]; quote?: string | undefined; id: string; look: 'note' | 'working' | 'fresh' | 'focus' }
const key = new PluginKey<{ breaks: Break[]; marks: Mark[]; set: DecorationSet }>('pages');

/** Where some words sit in a block. */
function wordsAt(n: PMNode, pos: number, quote: string): [number, number] | null {
  let text = '';
  const map: number[] = [];
  n.descendants((x, p) => { if (x.isText) for (let i = 0; i < x.text!.length; i++) { text += x.text![i]; map.push(pos + 1 + p + i); } else if (x.isTextblock && text && !text.endsWith(' ')) { text += ' '; map.push(pos + 1 + p); } });
  // Spaces may differ between what was selected on screen and what is stored.
  const re = new RegExp(quote.trim().split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s*'), 'u'), m = re.exec(text);
  return m && map[m.index] !== undefined ? [map[m.index]!, map[m.index + m[0].length - 1]! + 1] : null;
}
function draw(doc: PMNode, breaks: Break[], marks: Mark[]) {
  const d: Decoration[] = breaks.map((b) => Decoration.widget(b.pos, () => { const e = document.createElement(b.tag); e.className = 'fd-gap'; e.contentEditable = 'false'; if (b.tag === 'tr') { const c = document.createElement('td'); c.colSpan = b.cols; c.style.height = `${b.h}px`; e.appendChild(c); } else e.style.height = `${b.h}px`; return e; }, { side: -1, key: `${b.tag}${b.h}-${b.cols}`, ignoreSelection: true }));
  if (marks.length) doc.forEach((n, pos) => { for (const m of marks) { if (!m.units.includes(n.attrs.bid)) continue; const w = m.quote ? wordsAt(n, pos, m.quote) : null; d.push(w ? Decoration.inline(w[0], w[1], { class: `fd-mark does-${m.look}`, 'data-note': m.id }) : Decoration.node(pos, pos + n.nodeSize, { class: `fd-unit does-${m.look}`, 'data-note': m.id })); } });
  return DecorationSet.create(doc, d);
}
/** Draws the gaps between pages and the marks of comments, without ever touching the text itself. */
export const Pages = Extension.create({
  name: 'pages',
  addProseMirrorPlugins: () => [new Plugin({
    key,
    state: { init: () => ({ breaks: [], marks: [], set: DecorationSet.empty }), apply: (tr, old) => { const m = tr.getMeta(key); if (m) { const breaks = m.breaks ?? old.breaks, marks = m.marks ?? old.marks; return { breaks, marks, set: draw(tr.doc, breaks, marks) }; } if (!tr.docChanged) return old; return { ...old, breaks: (old.breaks as Break[]).map((b) => ({ ...b, pos: tr.mapping.map(b.pos) })), set: old.set.map(tr.mapping, tr.doc) }; } },
    props: { decorations: (s) => key.getState(s)?.set ?? null },
  }), new Plugin({
    // Gaps the AI left for the owner, such as [client name], stay easy to spot until they are filled.
    key: new PluginKey('blanks'),
    state: { init: (_, s) => blanks(s.doc), apply: (tr, old) => (tr.docChanged ? blanks(tr.doc) : old) },
    props: { decorations(s) { return this.getState(s); } },
  })],
});
function blanks(doc: PMNode) { const d: Decoration[] = []; doc.descendants((n, p) => { if (n.isText) for (const m of n.text!.matchAll(/\[[^\][\n]{2,70}\]/g)) if (/\p{L}{2}/u.test(m[0])) d.push(Decoration.inline(p + m.index, p + m.index + m[0].length, { class: 'fd-blank' })); }); return DecorationSet.create(doc, d); }
const send = (ed: Editor, m: { breaks?: Break[]; marks?: Mark[] }) => ed.view.dispatch(ed.state.tr.setMeta(key, m).setMeta('addToHistory', false));
export const showMarks = (ed: Editor, marks: Mark[]) => send(ed, { marks });

/** Works out where pages end. A block moves to the next page as a whole; long lists and tables break between their rows. Returns the number of pages. */
export function paginate(ed: Editor, paper: DocData['paper'] | null): number {
  const st = key.getState(ed.state)!, root = ed.view.dom as HTMLElement;
  if (!paper) { if (st.breaks.length) send(ed, { breaks: [] }); return 1; }
  const { h: H } = PAPER[paper], room = H - EDGE * 2, k = root.getBoundingClientRect().width / root.offsetWidth || 1, top0 = root.getBoundingClientRect().top;
  const gaps = [...root.querySelectorAll<HTMLElement>('.fd-gap')].map((g) => { const r = g.getBoundingClientRect(); return { top: (r.top - top0) / k, h: r.height / k }; });
  const natural = (y: number) => y - gaps.reduce((s, g) => (g.top < y - 0.5 ? s + g.h : s), 0);
  interface Unit { pos: number; top: number; end: number; tag: Break['tag']; head: boolean; force: boolean; cols: number; kids?: Unit[] }
  const measure = (el: Element | null, pos: number, tag: Break['tag'], head = false): Unit | null => { if (!(el instanceof HTMLElement)) return null; const r = el.getBoundingClientRect(); return { pos, tag, head, force: false, cols: 1, top: natural((r.top - top0) / k), end: natural((r.bottom - top0) / k - 0.01) }; };
  const units: Unit[] = [];
  let force = false;
  ed.state.doc.forEach((n, pos) => {
    const u = measure(ed.view.nodeDOM(pos) as Element, pos, 'div', n.type.name === 'heading');
    if (!u) return;
    u.force = force; force = n.type.name === 'horizontalRule' && !!n.attrs.page;
    if (u.end - u.top > room * 0.3 && /^(table|bulletList|orderedList|taskList)$/.test(n.type.name)) { u.kids = []; let p = pos + 1; n.forEach((c) => { const x = measure(ed.view.nodeDOM(p) as Element, p, n.type.name === 'table' ? 'tr' : 'div'); if (x) { let n = 0; c.forEach((q) => { n += (q.attrs.colspan as number) || 1; }); x.cols = Math.max(1, n); u.kids!.push(x); } p += c.nodeSize; }); }
    units.push(u);
  });
  const breaks: Break[] = [];
  let start = EDGE, page = 0, added = 0, before: Unit | undefined;
  const cut = (u: Unit) => { page++; const h = Math.round(page * (H + GAP) + EDGE - (u.top + added)); if (h > 0) { breaks.push({ pos: u.pos, h, tag: u.tag, cols: u.cols }); added += h; } start = u.top; };
  for (const u of units) {
    const fits = u.end - start <= room, first = u.top - start < 1;
    if (u.force && !first) cut(u);
    else if (!fits && !first) {
      const kids = u.kids?.filter((x) => x.end - start <= room).length ?? 0;
      // A list or table starts here when at least two of its rows still fit; otherwise it moves on, together with a heading right above it.
      if (kids < 2) cut(before?.head && before.top - start > 1 ? before : u);
    }
    if (u.end - start > room && u.kids) for (const c of u.kids) if (c.end - start > room && c.top - start > 1) cut(c);
    while (!u.kids && u.end - start > room + 1) { start += H + GAP; page++; } // one piece taller than a page simply runs on
    before = u;
  }
  if (breaks.length !== st.breaks.length || breaks.some((b, i) => { const o = st.breaks[i]!; return o.pos !== b.pos || Math.abs(o.h - b.h) > 1 || o.tag !== b.tag; })) send(ed, { breaks });
  return page + 1;
}

/** Turns an area drawn on the page into the blocks and words under it. */
export function areaToAnchor(ed: Editor, r: { left: number; top: number; right: number; bottom: number }): (Anchor & { box: DOMRect }) | null {
  const hits: { id: string; el: HTMLElement; b: DOMRect }[] = [];
  ed.state.doc.forEach((n, pos) => { const el = ed.view.nodeDOM(pos); if (!(el instanceof HTMLElement) || !n.attrs.bid) return; const b = el.getBoundingClientRect(); if (b.bottom > r.top && b.top < r.bottom && b.right > r.left && b.left < r.right) hits.push({ id: n.attrs.bid, el, b }); });
  if (!hits.length) return null;
  const x0 = Math.min(...hits.map((h) => h.b.left)), y0 = Math.min(...hits.map((h) => h.b.top)), x1 = Math.max(...hits.map((h) => h.b.right)), y1 = Math.max(...hits.map((h) => h.b.bottom)), pct = (v: number, a: number, z: number) => Math.min(1, Math.max(0, (v - a) / (z - a || 1)));
  const inside: string[] = [];
  let all = 0;
  for (const h of hits) { const w = document.createTreeWalker(h.el, NodeFilter.SHOW_TEXT), range = document.createRange(); for (let t = w.nextNode(); t; t = w.nextNode()) for (const m of (t.nodeValue ?? '').matchAll(/\S+/g)) { all++; range.setStart(t, m.index); range.setEnd(t, m.index + m[0].length); const q = range.getBoundingClientRect(), cx = (q.left + q.right) / 2, cy = (q.top + q.bottom) / 2; if (cx > r.left && cx < r.right && cy > r.top && cy < r.bottom) inside.push(m[0]); } }
  const small = r.right - r.left < 8 && r.bottom - r.top < 8, part = !small && inside.length > 0 && inside.length < all * 0.85, quote = part ? inside.join(' ').slice(0, 600) : undefined, full = small || (inside.length > 0 && !part);
  return { units: hits.map((h) => h.id), ...(quote && { quote }), ...(!full && !quote && { rect: { x: pct(r.left, x0, x1), y: pct(r.top, y0, y1), w: pct(r.right, x0, x1) - pct(r.left, x0, x1), h: pct(r.bottom, y0, y1) - pct(r.top, y0, y1) } }), label: (quote ?? hits.map((h) => h.el.innerText).join(' ')).replace(/\s+/g, ' ').trim().slice(0, 90) || 'Picture', box: new DOMRect(x0, y0, x1 - x0, y1 - y0) };
}
