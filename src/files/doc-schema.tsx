import { Extension, mergeAttributes, Node, type Editor } from '@tiptap/core';
import { Highlight } from '@tiptap/extension-highlight';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { TableKit } from '@tiptap/extension-table';
import { TextAlign } from '@tiptap/extension-text-align';
import { TextStyleKit } from '@tiptap/extension-text-style';
import { Placeholder } from '@tiptap/extensions';
import { DOMParser as PMParser, DOMSerializer, type Node as PMNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { ChartColumn, ImagePlus, Pencil, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { chartOf, isRtlText, shortId, type ChartSpec, type DocBlock } from '../../shared/files';
import { Chart } from './Chart';
import { ChartEditor } from './ChartEditor';
import { pickPicture, sendPicture } from './state';

/** Every top-level block keeps an id, so that comments and edits by the AI can point at it. */
const Ids = Extension.create({
  name: 'ids',
  addGlobalAttributes: () => [{ types: ['paragraph', 'heading', 'bulletList', 'orderedList', 'taskList', 'blockquote', 'codeBlock', 'horizontalRule', 'table', 'picture', 'chart', 'callout'], attributes: { bid: { default: null, keepOnSplit: false, parseHTML: (e: HTMLElement) => e.getAttribute('data-b'), renderHTML: (a: any) => (a.bid ? { 'data-b': a.bid } : {}) } } }],
  addProseMirrorPlugins: () => [new Plugin({
    key: new PluginKey('ids'),
    appendTransaction: (trs, _old, now) => {
      if (!trs.some((t) => t.docChanged)) return null;
      const seen = new Set<string>(), tr = now.tr;
      let any = false;
      now.doc.forEach((n, pos) => { const id = n.attrs.bid as string | null; if (id && !seen.has(id)) { seen.add(id); return; } if (!('bid' in n.attrs)) return; const next = shortId('b'); seen.add(next); tr.setNodeAttribute(pos, 'bid', next); any = true; });
      return any ? tr.setMeta('addToHistory', false) : null;
    },
  })],
});
const Lead = Extension.create({ name: 'lead', addGlobalAttributes: () => [{ types: ['paragraph'], attributes: { lead: { default: null, keepOnSplit: false, parseHTML: (e: HTMLElement) => (e.hasAttribute('data-lead') ? '1' : null), renderHTML: (a: any) => (a.lead ? { 'data-lead': '1' } : {}) } } }] });

function PictureView({ node, updateAttributes, selected, editor }: NodeViewProps) {
  const { src, alt, width } = node.attrs, [over, setOver] = useState(false), [busy, setBusy] = useState(false), box = useRef<HTMLDivElement>(null);
  const take = async (get: () => Promise<{ src?: string | undefined; alt?: string } | undefined>) => { setBusy(true); const p = await get(); setBusy(false); if (p?.src) updateAttributes({ src: p.src, alt: alt || p.alt || '' }); };
  const resize = (e: React.PointerEvent, dir: 1 | -1) => {
    e.preventDefault(); e.stopPropagation();
    const el = box.current!, full = el.parentElement!.getBoundingClientRect().width, w0 = el.getBoundingClientRect().width, x0 = e.clientX;
    const move = (m: PointerEvent) => updateAttributes({ width: Math.round(Math.min(100, Math.max(12, ((w0 + (m.clientX - x0) * dir * 2) / full) * 100))) });
    const up = () => { removeEventListener('pointermove', move); };
    addEventListener('pointermove', move); addEventListener('pointerup', up, { once: true });
  };
  return <NodeViewWrapper className="fd-picture" data-b={node.attrs.bid}><div ref={box} className={`fd-frame${selected ? ' is-picked' : ''}`} style={{ width: `${width ?? (src ? 100 : 70)}%` }} data-drag-handle>
    {src ? <img src={src} alt={alt ?? ''} draggable={false} /> : <button type="button" className={`fd-want${over ? ' is-over' : ''}`} contentEditable={false} disabled={!editor.isEditable || busy} onClick={() => void take(pickPicture)} onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); e.stopPropagation(); setOver(false); const f = e.dataTransfer.files[0]; if (f) void take(async () => ({ src: await sendPicture(f), alt: f.name })); }}><ImagePlus /><b>{busy ? 'Adding the picture' : 'Add a picture'}</b>{alt && <span dir="auto">{alt}</span>}</button>}
    {src && editor.isEditable && <><i className="fd-size a" onPointerDown={(e) => resize(e, -1)} /><i className="fd-size z" onPointerDown={(e) => resize(e, 1)} /></>}
  </div></NodeViewWrapper>;
}
const Picture = Node.create({
  name: 'picture', group: 'block', atom: true, draggable: true,
  addAttributes: () => ({ src: { default: null, parseHTML: (e) => { const s = e.getAttribute('src') ?? ''; return /^(\/api\/uploads\/[a-z0-9]{16}|data:image\/(png|jpeg|gif|webp);base64,)/.test(s) ? s : null; } }, alt: { default: '' }, width: { default: null, parseHTML: (e) => { const w = parseFloat(e.getAttribute('data-width') ?? e.style.width ?? ''); return w > 0 && w <= 100 ? w : null; }, renderHTML: (a) => (a.width ? { 'data-width': a.width } : {}) } }),
  parseHTML: () => [{ tag: 'img' }],
  renderHTML: ({ HTMLAttributes }) => ['img', mergeAttributes(HTMLAttributes)],
  addNodeView: () => ReactNodeViewRenderer(PictureView),
});
function ChartView({ node, updateAttributes, deleteNode, selected, editor }: NodeViewProps) {
  const spec = node.attrs.spec as ChartSpec, [edit, setEdit] = useState(false), rtl = isRtlText([spec.title ?? '', ...spec.labels].join(' '));
  return <NodeViewWrapper className={`fd-chart${selected ? ' is-picked' : ''}`} data-b={node.attrs.bid} data-drag-handle><Chart spec={spec} w={626} h={330} rtl={rtl} />{editor.isEditable && <div className="fd-tools" contentEditable={false}><button type="button" onClick={() => setEdit(true)}><Pencil />Edit data</button><button type="button" aria-label="Delete chart" onClick={deleteNode}><Trash2 /></button></div>}<ChartEditor open={edit} spec={spec} onClose={() => setEdit(false)} onSave={(s) => updateAttributes({ spec: s })} /></NodeViewWrapper>;
}
const ChartNode = Node.create({
  name: 'chart', group: 'block', atom: true, draggable: true,
  addAttributes: () => ({ spec: { default: { type: 'column', labels: ['A', 'B', 'C'], series: [{ name: '', values: [3, 5, 4] }] }, parseHTML: (e) => { try { return chartOf(JSON.parse(e.getAttribute('data-chart') ?? '')); } catch { return null; } }, renderHTML: (a) => ({ 'data-chart': JSON.stringify(a.spec) }) } }),
  parseHTML: () => [{ tag: 'figure[data-chart]', getAttrs: (e) => { try { return chartOf(JSON.parse((e as HTMLElement).getAttribute('data-chart') ?? '')) ? null : false; } catch { return false; } } }],
  renderHTML: ({ HTMLAttributes }) => ['figure', HTMLAttributes],
  addNodeView: () => ReactNodeViewRenderer(ChartView),
});
const Callout = Node.create({
  name: 'callout', group: 'block', content: '(paragraph | bulletList | orderedList)+', defining: true,
  addAttributes: () => ({ tone: { default: 'info', parseHTML: (e) => (['info', 'good', 'warn'].includes(e.getAttribute('data-tone') ?? '') ? e.getAttribute('data-tone') : 'info'), renderHTML: (a) => ({ 'data-tone': a.tone }) } }),
  parseHTML: () => [{ tag: 'aside' }],
  renderHTML: ({ HTMLAttributes }) => ['aside', HTMLAttributes, 0],
});
const PageRule = Extension.create({ name: 'pageRule', addGlobalAttributes: () => [{ types: ['horizontalRule'], attributes: { page: { default: null, parseHTML: (e: HTMLElement) => (e.hasAttribute('data-page') ? '1' : null), renderHTML: (a: any) => (a.page ? { 'data-page': '1' } : {}) } } }] });

export const extensions = (placeholder = '') => [
  StarterKit.configure({ heading: { levels: [1, 2, 3, 4] }, link: { openOnClick: false, protocols: ['http', 'https', 'mailto', 'tel'] }, trailingNode: false }),
  TableKit.configure({ table: { resizable: false } }), TaskList, TaskItem.configure({ nested: true }), TextAlign.configure({ types: ['heading', 'paragraph'], alignments: ['left', 'center', 'right', 'justify'] }),
  TextStyleKit.configure({ backgroundColor: false, fontFamily: false, lineHeight: false }), Highlight.configure({ multicolor: false }), Picture, ChartNode, Callout, PageRule, Lead, Ids,
  Placeholder.configure({ placeholder: ({ node, editor }) => (editor.state.doc.childCount === 1 && node.type.name === 'paragraph' ? placeholder : node.type.name === 'heading' ? 'Heading' : ''), showOnlyCurrent: true }),
];

/* ---------- blocks in, blocks out ---------- */
const withId = (html: string, id: string) => html.replace(/^\s*<([a-z][\w-]*)/i, `<$1 data-b="${id}"`);
const written = new WeakMap<PMNode, string>();
const htmlOf = (ed: Editor, n: PMNode) => { let h = written.get(n); if (h === undefined) { const d = document.createElement('div'); d.appendChild(DOMSerializer.fromSchema(ed.schema).serializeNode(n)); h = d.innerHTML.replace(/^(<[^>]*?) data-b="[^"]*"/, '$1'); written.set(n, h); } return h; };
/** The editor writes some HTML a little differently from the model. Until a block is really edited, its original text is kept. */
const raw = new WeakMap<Editor, Map<string, { raw: string; clean: string }>>();
export function readBlocks(ed: Editor): DocBlock[] { const m = raw.get(ed), out: DocBlock[] = []; ed.state.doc.forEach((n) => { const id = n.attrs.bid ?? shortId('b'), h = htmlOf(ed, n), r = m?.get(id); out.push({ id, html: r?.clean === h ? r.raw : h }); }); return out; }
function parse(ed: Editor, b: DocBlock): PMNode[] {
  const d = new DOMParser().parseFromString(`<body>${withId(b.html, b.id)}</body>`, 'text/html').body, nodes: PMNode[] = [];
  PMParser.fromSchema(ed.schema).parse(d).forEach((n) => nodes.push(n));
  if (nodes[0] && nodes[0].attrs.bid !== b.id && 'bid' in nodes[0].attrs) nodes[0] = nodes[0].type.create({ ...nodes[0].attrs, bid: b.id }, nodes[0].content, nodes[0].marks);
  if (nodes.length === 1) { const m = raw.get(ed) ?? raw.set(ed, new Map()).get(ed)!; m.set(b.id, { raw: b.html, clean: htmlOf(ed, nodes[0]!) }); }
  return nodes;
}
/** Brings the editor to the given blocks by replacing only what differs, so the cursor and the undo steps survive. */
export function writeBlocks(ed: Editor, blocks: DocBlock[], history = true) {
  const now = readBlocks(ed), same = (a?: DocBlock, b?: DocBlock) => !!a && !!b && a.id === b.id && a.html === b.html;
  let a = 0, z = 0;
  while (a < now.length && same(now[a], blocks[a])) a++;
  while (z < now.length - a && z < blocks.length - a && same(now[now.length - 1 - z], blocks[blocks.length - 1 - z])) z++;
  if (a === now.length && a === blocks.length) return;
  const doc = ed.state.doc, at = (i: number) => { let p = 0; for (let k = 0; k < i; k++) p += doc.child(k).nodeSize; return p; }, nodes = blocks.slice(a, blocks.length - z).flatMap((b) => { const i = now.findIndex((x) => same(x, b)); return i >= 0 ? [doc.child(i)] : parse(ed, b); });
  const tr = ed.state.tr, from = at(a), to = at(now.length - z);
  if (!nodes.length && !a && !z) nodes.push(ed.schema.nodes.paragraph!.create());
  if (nodes.length) tr.replaceWith(from, to, nodes); else tr.delete(from, to);
  ed.view.dispatch(tr.setMeta('addToHistory', history).setMeta('outside', true));
}
export { ChartColumn };
