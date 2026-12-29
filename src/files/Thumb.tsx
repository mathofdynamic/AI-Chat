import { memo, useMemo } from 'react';
import type { DeckData, DocData, FileData, SheetData } from '../../shared/files';
import { addr, colName, isFormula, show, usedBox, Calc } from '../../shared/formula';
import { chartOf } from '../../shared/files';
import { Chart } from './Chart';
import { SlideView } from './Slide';
import { createRoot } from 'react-dom/client';

/* Pictures of documents are drawn from their HTML after everything but plain, known tags has been taken out. */
const TAGS = new Set(['H1', 'H2', 'H3', 'H4', 'P', 'UL', 'OL', 'LI', 'STRONG', 'B', 'EM', 'I', 'U', 'S', 'A', 'SPAN', 'MARK', 'CODE', 'PRE', 'BR', 'HR', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD', 'BLOCKQUOTE', 'ASIDE', 'IMG', 'FIGURE', 'LABEL', 'DIV', 'COLGROUP', 'COL', 'SUB', 'SUP']);
export function cleanHtml(html: string): string {
  const d = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  for (const e of [...d.body.querySelectorAll('*')]) {
    if (!TAGS.has(e.tagName)) { if (/^(SCRIPT|STYLE|IFRAME|OBJECT|SVG|TEMPLATE)$/i.test(e.tagName)) e.remove(); else e.replaceWith(...e.childNodes); continue; }
    for (const a of [...e.attributes]) { const n = a.name, v = a.value; const ok = /^data-(lead|tone|page|type|checked|chart|width)$/.test(n) || (n === 'src' && /^(\/api\/uploads\/[a-z0-9]{16}$|data:image\/(png|jpeg|gif|webp);)/.test(v)) || n === 'alt' || n === 'colspan' || n === 'rowspan' || n === 'start' || (n === 'href' && /^(https?:|mailto:|tel:)/i.test(v)) || (n === 'style' && /^\s*((text-align\s*:\s*(left|right|center|justify)|color\s*:\s*(#[0-9a-f]{3,8}|rgb\([\d,\s]+\))|font-size\s*:\s*\d+(\.\d+)?(px|pt|em)|(min-)?width\s*:\s*[\d.]+(px|%))\s*;?\s*)+$/i.test(v)); if (!ok) e.removeAttribute(n); }
    if (e.tagName === 'IMG' && e.hasAttribute('data-width')) (e as HTMLElement).style.width = `${parseFloat(e.getAttribute('data-width')!)}%`;
  }
  return d.body.innerHTML;
}
const fillCharts = (el: HTMLElement | null, rtl: boolean) => el?.querySelectorAll<HTMLElement>('figure[data-chart]').forEach((f) => { if (f.childElementCount) return; try { const s = chartOf(JSON.parse(f.dataset.chart!)); if (s) createRoot(f).render(<Chart spec={s} w={626} h={330} rtl={rtl} />); } catch { /* not a chart */ } });
const DocThumb = ({ d, width, tall }: { d: DocData; width: number; tall: boolean }) => {
  const html = useMemo(() => cleanHtml(d.blocks.map((b) => b.html).join('')), [d.blocks]);
  return <div className={`th-doc${tall ? ' is-tall' : ''}`} style={{ '--k': width / 794 } as any}><div ref={(e) => fillCharts(e, d.dir === 'rtl')} key={html.length} className={`fd-text font-${d.font}${d.dir === 'rtl' ? ' fa' : ''}`} dir={d.dir} dangerouslySetInnerHTML={{ __html: html }} /></div>;
};
const SheetThumb = ({ d, width, tall }: { d: SheetData; width: number; tall: boolean }) => {
  const t = d.tabs[0]!, u = usedBox(t), rows = tall ? Math.min(40, Math.max(u.rows, 9)) : 16, cols = Math.min(tall ? 10 : 6, Math.max(u.cols, 4)), calc = useMemo(() => new Calc(d), [d]), W0 = Array.from({ length: cols }, (_, i) => t.cols[i]?.w ?? 110), sum = W0.reduce((a, b) => a + b, 34), k = Math.min(1, width / sum);
  return <div className={`th-sheet${d.dir === 'rtl' ? ' fa' : ''}`} dir={d.dir}><table style={{ width: Math.max(sum, width / k), transform: `scale(${k})`, transformOrigin: d.dir === 'rtl' ? '100% 0' : '0 0' }}><colgroup><col style={{ width: 34 }} />{W0.map((w, i) => <col key={i} style={{ width: w }} />)}</colgroup><thead><tr><th />{W0.map((_, i) => <th key={i}>{colName(i)}</th>)}</tr></thead><tbody>{Array.from({ length: rows }, (_, r) => <tr key={r}><th>{r + 1}</th>{W0.map((_, i) => { const c = t.cells[addr(r, i)], v = c ? (isFormula(c.v) ? calc.value(t, addr(r, i)) : calc.value(t, addr(r, i))) : null; return <td key={i} data-bg={c?.bg} style={{ fontWeight: c?.b ? 600 : undefined, textAlign: c?.a ?? (typeof v === 'number' ? 'end' : 'start') }}>{show(v, r < t.freeze ? undefined : c?.f ?? t.cols[i]?.f, d.dir === 'rtl')}</td>; })}</tr>)}</tbody></table></div>;
};
/** A small true picture of a file. */
export const Thumb = memo(function Thumb({ data, width, tall = false }: { data: FileData; width: number; tall?: boolean }) {
  if (data.kind === 'doc') return <DocThumb d={data} width={width} tall={tall} />;
  if (data.kind === 'sheet') return <SheetThumb d={data} width={width} tall={tall} />;
  const d = data as DeckData;
  return <div className="th-deck">{(tall ? d.slides : d.slides.slice(0, 1)).map((s) => <SlideView key={s.id} s={s} deck={d} width={width} />)}{!d.slides.length && <div className="th-none" />}</div>;
});
