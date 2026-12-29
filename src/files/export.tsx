import { renderToStaticMarkup } from 'react-dom/server.browser';
import { createRoot } from 'react-dom/client';
import { color, H, palette, themeOf, W } from '../../shared/deck';
import { chartOf, type ChartSpec, type DeckData, type DocData, type FileData, type SheetData } from '../../shared/files';
import { addr, Calc, cellsIn, colName, ISO, isFormula, parseAddr, parseRange, show, usedBox } from '../../shared/formula';
import { Chart, PAGE_LOOK } from './Chart';
import { ICON } from './icons';
import { lines } from './rich';
import { SlideView } from './Slide';
import { chartData } from './Sheet';
import { cleanHtml } from './Thumb';

const RTL = /[\u0590-\u08ff\ufb1d-\ufefc]/;
/** On screen Persian text gets its digits from a font. Other programs do not have it, so there the digits themselves are Persian. Codes and Latin words keep theirs. */
const faDigits = (s: string) => s.replace(/[A-Za-z0-9_./:@-]*[A-Za-z_@][A-Za-z0-9_./:@-]*|\d+(?:[.,]\d+)*/g, (m) => (/[A-Za-z_@]/.test(m) ? m : m.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d]!).replace(/,/g, '٬').replace(/\./g, '٫')));
const save = (b: Blob, name: string) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 20_000); };
const TYPE = { doc: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', sheet: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', deck: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' };
export async function exportFile(title: string, d: FileData, how: 'office' | 'pdf' | 'csv') {
  const name = title.replace(/[\\/:*?"<>|\n]+/g, ' ').trim().slice(0, 120) || 'file';
  if (how === 'csv' && d.kind === 'sheet') return save(new Blob(['\ufeff', csv(d, 0)], { type: 'text/csv' }), `${name}.csv`);
  if (how === 'pdf') return print(name, d);
  const bytes = d.kind === 'doc' ? await toDocx(name, d) : d.kind === 'sheet' ? await toXlsx(d) : await toPptx(name, d);
  save(new Blob([bytes as BlobPart], { type: TYPE[d.kind] }), `${name}.${d.kind === 'doc' ? 'docx' : d.kind === 'sheet' ? 'xlsx' : 'pptx'}`);
}
export function csv(d: SheetData, tab: number) { const t = d.tabs[tab]!, u = usedBox(t), c = new Calc(d); return Array.from({ length: u.rows }, (_, r) => Array.from({ length: u.cols }, (_, i) => { const v = c.value(t, addr(r, i)), f = t.cells[addr(r, i)]?.f ?? t.cols[i]?.f, s = typeof v === 'number' && f !== 'date' ? String(v) : show(v, f === 'date' ? 'date' : undefined); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(',')).join('\r\n'); }

/* ---------- pictures ---------- */
async function raster(svg: string, w: number, h: number, scale = 2): Promise<Uint8Array> {
  const img = new Image(); img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`; await img.decode();
  const c = document.createElement('canvas'); c.width = Math.round(w * scale); c.height = Math.round(h * scale); c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return new Uint8Array(await (await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('A chart could not be drawn'))), 'image/png'))).arrayBuffer());
}
interface Pic { bytes: Uint8Array; type: 'png' | 'jpg' | 'gif'; w: number; h: number }
const seen = new Map<string, Promise<Pic | null>>();
/** Loads a picture in a form every Office version reads. */
const picture = (src: string) => seen.get(src) ?? seen.set(src, (async () => {
  try {
    const blob = await (await fetch(src)).blob(), bytes = new Uint8Array(await blob.arrayBuffer()), img = await createImageBitmap(blob), { width: w, height: h } = img, type = bytes[0] === 0x89 ? 'png' : bytes[0] === 0xff ? 'jpg' : bytes[0] === 0x47 ? 'gif' : null;
    if (type) return { bytes, type, w, h } as Pic;
    const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d')!.drawImage(img, 0, 0);
    return { bytes: new Uint8Array(await (await new Promise<Blob>((ok) => c.toBlob((b) => ok(b!), 'image/png'))).arrayBuffer()), type: 'png', w, h } as Pic;
  } catch { return null; }
})()).get(src)!;
const base64 = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
const hex = (c?: string | null) => { const m = c?.match(/^#([0-9a-f]{6})/i); if (m) return m[1]!.toUpperCase(); const r = c?.match(/rgb\((\d+),\s*(\d+),\s*(\d+)/); return r ? [r[1], r[2], r[3]].map((x) => Number(x).toString(16).padStart(2, '0')).join('').toUpperCase() : undefined; };

/* ---------- Word ---------- */
export async function toDocx(title: string, d: DocData): Promise<Uint8Array> {
  const D = await import('docx'), rtl = d.dir === 'rtl', root = document.createElement('div'), out: any[] = [], serif = d.font === 'serif', family = serif ? 'Georgia' : 'Calibri', font = { ascii: family, hAnsi: family, cs: serif ? 'Times New Roman' : 'Segoe UI', eastAsia: family }, numbering: any[] = [];
  root.innerHTML = cleanHtml(d.blocks.map((b) => b.html).join(''));
  type Look = { bold?: boolean; italics?: boolean; underline?: object; strike?: boolean; color?: string; highlight?: string; size?: number; font?: string; code?: boolean };
  const inline = (n: Node, look: Look = {}): any[] => [...n.childNodes].flatMap((c): any[] => {
    if (c.nodeType === 3) { const t = (c.nodeValue ?? '').replace(/\s+/g, ' '); if (!t) return []; const { code, ...l } = look; return [new D.TextRun({ text: rtl && !look.code ? faDigits(t) : t, rightToLeft: RTL.test(t) || (rtl && !/[a-z]/i.test(t)), ...(l as any), ...(code && { font: 'Consolas' }) })]; }
    if (!(c instanceof HTMLElement)) return [];
    const t = c.tagName, s: Look = { ...look };
    if (t === 'BR') return [new D.TextRun({ break: 1 })];
    if (/^(UL|OL|TABLE|P|FIGURE|IMG)$/.test(t)) return t === 'P' ? inline(c, s) : [];
    if (/^(STRONG|B)$/.test(t)) s.bold = true; if (/^(EM|I)$/.test(t)) s.italics = true; if (t === 'U') s.underline = {}; if (t === 'S') s.strike = true; if (t === 'MARK') s.highlight = 'yellow'; if (t === 'CODE') s.code = true;
    const col = hex(c.style.color); if (col) s.color = col; const fs = c.style.fontSize.match(/^([\d.]+)px/); if (fs) s.size = Math.round(Number(fs[1]) * 1.5);
    if (t === 'A' && c.getAttribute('href')) return [new D.ExternalHyperlink({ link: c.getAttribute('href')!, children: inline(c, { ...s, color: '1D4ED8', underline: {} }) })];
    return inline(c, s);
  });
  // In a right-to-left paragraph Word swaps left and right, so "end" is written for the side the reader sees.
  const align = (e: HTMLElement) => { const a = e.style.textAlign; return a === 'center' ? D.AlignmentType.CENTER : a === 'justify' ? D.AlignmentType.BOTH : a === 'right' ? (rtl ? D.AlignmentType.START : D.AlignmentType.END) : a === 'left' ? (rtl ? D.AlignmentType.END : D.AlignmentType.START) : undefined; };
  const para = (e: HTMLElement, o: any = {}, look: Look = {}) => new D.Paragraph({ children: inline(e, look), bidirectional: rtl, ...(align(e) && { alignment: align(e) }), ...o });
  const none = { style: D.BorderStyle.NONE, size: 0, color: 'auto' }, thin = { style: D.BorderStyle.SINGLE, size: 4, color: 'D5D9E0' };
  const PW = d.paper === 'letter' ? 12240 : 11906, PH = d.paper === 'letter' ? 15840 : 16838, EDGE = 1260, room = PW - EDGE * 2, px = room / 15;
  const list = (e: HTMLElement, level: number, ref: string): any[] => [...e.children].filter((x): x is HTMLElement => x.tagName === 'LI').flatMap((li) => {
    const task = li.getAttribute('data-type') === 'taskItem', body = [...li.querySelectorAll<HTMLElement>(':scope > p, :scope > div > p')], first = body[0] ?? li, marks = task ? [new D.TextRun({ text: li.getAttribute('data-checked') === 'true' ? '☒ ' : '☐ ', font: 'Segoe UI Symbol' })] : [];
    const me = new D.Paragraph({ children: [...marks, ...inline(first)], bidirectional: rtl, spacing: { after: 60 }, ...(task ? { indent: { start: 360 * (level + 1), hanging: 360 } } : { numbering: { reference: ref, level } }) } as any);
    return [me, ...body.slice(1).map((p) => para(p, { indent: { start: 720 * (level + 1) } })), ...[...li.querySelectorAll<HTMLElement>(':scope > ul, :scope > ol, :scope > div > ul, :scope > div > ol')].flatMap((s) => list(s, Math.min(level + 1, 7), s.tagName === 'OL' ? order() : 'dots'))];
  });
  const order = () => { const reference = `n${numbering.length}`; numbering.push({ reference, levels: Array.from({ length: 8 }, (_, level) => ({ level, format: level % 2 ? D.LevelFormat.LOWER_LETTER : D.LevelFormat.DECIMAL, text: `%${level + 1}.`, alignment: D.AlignmentType.START, style: { paragraph: { indent: { start: 720 * (level + 1) - 260, hanging: 360 } } } })) }); return reference; };
  let next = false;
  const put = (x: any) => out.push(x);
  const block = async (e: HTMLElement, into: (x: any) => void): Promise<void> => {
    const t = e.tagName, brk = next ? { pageBreakBefore: true } : {};
    if (/^H[1-4]$/.test(t)) { next = false; return into(para(e, { heading: [D.HeadingLevel.HEADING_1, D.HeadingLevel.HEADING_2, D.HeadingLevel.HEADING_3, D.HeadingLevel.HEADING_4][Number(t[1]) - 1], ...brk })); }
    if (t === 'HR') { if (e.hasAttribute('data-page')) { next = true; return; } return into(new D.Paragraph({ children: [], border: { bottom: { ...thin, space: 1 } }, spacing: { after: 200 } })); }
    if (next && t !== 'P') { into(new D.Paragraph({ children: [], pageBreakBefore: true, spacing: { after: 0, line: 20 } })); next = false; }
    if (t === 'UL' || t === 'OL') { list(e, 0, t === 'OL' ? order() : 'dots').forEach(into); return; }
    if (t === 'IMG') { const src = e.getAttribute('src'), p = src ? await picture(src) : null; if (!p) return; const w = Math.min(p.w, px) * 1 && (px * (parseFloat(e.getAttribute('data-width') ?? '100') || 100)) / 100; return into(new D.Paragraph({ alignment: D.AlignmentType.CENTER, spacing: { before: 120, after: 160 }, children: [new D.ImageRun({ type: p.type, data: p.bytes, transformation: { width: Math.round(w), height: Math.round((w * p.h) / p.w) }, altText: { name: e.getAttribute('alt') || 'Picture', title: '', description: e.getAttribute('alt') ?? '' } })] })); }
    if (t === 'FIGURE') { let s: ChartSpec | null = null; try { s = chartOf(JSON.parse(e.dataset.chart!)); } catch { /* skip */ } if (!s) return; const data = await raster(renderToStaticMarkup(<Chart spec={s} w={626} h={330} rtl={rtl} look={{ ...PAGE_LOOK, font: 'Segoe UI, system-ui, sans-serif' }} />), 626, 330, 3); return into(new D.Paragraph({ alignment: D.AlignmentType.CENTER, spacing: { before: 160, after: 200 }, children: [new D.ImageRun({ type: 'png', data, transformation: { width: Math.round(px), height: Math.round((px * 330) / 626) }, altText: { name: s.title || 'Chart', title: '', description: s.title ?? '' } })] })); }
    if (t === 'TABLE') {
      const rows = [...e.querySelectorAll('tr')], n = Math.max(1, ...rows.map((r) => [...r.children].reduce((a, c) => a + ((c as HTMLTableCellElement).colSpan || 1), 0)));
      const made = await Promise.all(rows.map(async (r, i) => { const head = [...r.children].every((c) => c.tagName === 'TH'); return new D.TableRow({ tableHeader: head && i === 0, cantSplit: true, children: await Promise.all([...r.children].map(async (c) => { const el = c as HTMLTableCellElement, kids: any[] = [], own = [...el.children].filter((x) => /^(P|UL|OL|H\d|IMG)$/.test(x.tagName)); if (own.length) for (const x of own) await block(x as HTMLElement, (y) => kids.push(y)); if (!kids.length) kids.push(new D.Paragraph({ bidirectional: rtl, children: inline(el, el.tagName === 'TH' ? { bold: true } : {}), spacing: { after: 0 } })); return new D.TableCell({ children: kids, columnSpan: el.colSpan || 1, rowSpan: el.rowSpan || 1, width: { size: Math.floor((room / n) * (el.colSpan || 1)), type: D.WidthType.DXA }, margins: { top: 80, bottom: 80, left: 120, right: 120 }, ...(el.tagName === 'TH' && { shading: { type: D.ShadingType.CLEAR, fill: 'F2F4F8', color: 'auto' } }) }); })) }); }));
      into(new D.Table({ rows: made, width: { size: room, type: D.WidthType.DXA }, columnWidths: Array.from({ length: n }, () => Math.floor(room / n)), visuallyRightToLeft: rtl, borders: { top: thin, bottom: thin, left: none, right: none, insideHorizontal: thin, insideVertical: none } }));
      return into(new D.Paragraph({ children: [], spacing: { after: 120 } }));
    }
    if (t === 'ASIDE') { const kids: any[] = [], tone = { good: 'E9F6EF', warn: 'FDF3DF' }[e.dataset.tone ?? ''] ?? 'EAF0FF'; for (const x of e.children) await block(x as HTMLElement, (y) => kids.push(y)); if (!kids.length) kids.push(new D.Paragraph({ children: inline(e) })); into(new D.Table({ width: { size: room, type: D.WidthType.DXA }, columnWidths: [room], visuallyRightToLeft: rtl, borders: { top: none, bottom: none, left: none, right: none, insideHorizontal: none, insideVertical: none }, rows: [new D.TableRow({ children: [new D.TableCell({ children: kids, shading: { type: D.ShadingType.CLEAR, fill: tone, color: 'auto' }, margins: { top: 140, bottom: 60, left: 220, right: 220 } })] })] })); return into(new D.Paragraph({ children: [], spacing: { after: 80 } })); }
    if (t === 'BLOCKQUOTE') { for (const x of e.children.length ? e.children : [e]) into(para(x as HTMLElement, { indent: { start: 480, end: 480 } }, { italics: true, color: '565D6B' })); return; }
    if (t === 'PRE') { for (const l of (e.textContent ?? '').replace(/\n$/, '').split('\n')) into(new D.Paragraph({ children: [new D.TextRun({ text: l, font: 'Consolas', size: 19 })], shading: { type: D.ShadingType.CLEAR, fill: 'F4F5F7', color: 'auto' }, spacing: { after: 0 } })); return into(new D.Paragraph({ children: [], spacing: { after: 80 } })); }
    next = false;
    return into(para(e, { ...brk, spacing: { after: e.hasAttribute('data-lead') ? 280 : 150, line: 300 } }, e.hasAttribute('data-lead') ? { size: 26, color: '565D6B' } : {}));
  };
  for (const e of [...root.children] as HTMLElement[]) await block(e, put);
  const h = (size: number, before: number, after: number) => ({ run: { size, sizeComplexScript: size, bold: true, boldComplexScript: true, color: '0B0D12', font }, paragraph: { spacing: { before, after }, keepNext: true } });
  const doc = new D.Document({
    title, creator: 'AI Chat', styles: { default: { document: { run: { font, size: 22, sizeComplexScript: 22, color: '1B1F27' }, paragraph: { spacing: { after: 150, line: 300 } } }, heading1: h(44, 0, 160), heading2: h(29, 360, 110), heading3: h(24, 260, 80), heading4: h(22, 200, 60) } },
    numbering: { config: [{ reference: 'dots', levels: Array.from({ length: 8 }, (_, level) => ({ level, format: D.LevelFormat.BULLET, text: level % 2 ? '◦' : '•', alignment: D.AlignmentType.START, style: { paragraph: { indent: { start: 720 * (level + 1) - 260, hanging: 300 } } } })) }, ...numbering] },
    sections: [{ properties: { page: { size: { width: PW, height: PH }, margin: { top: EDGE, bottom: EDGE, left: EDGE, right: EDGE } } }, ...(d.numbers && { footers: { default: new D.Footer({ children: [new D.Paragraph({ alignment: D.AlignmentType.CENTER, children: [new D.TextRun({ children: [D.PageNumber.CURRENT], size: 18, color: '767D8C' })] })] }) } }), children: out }],
  });
  return new Uint8Array(await (await D.Packer.toBlob(doc)).arrayBuffer());
}

/* ---------- Excel ---------- */
const TONE: Record<string, [string, string]> = { good: ['DFF3E8', '0B7D4E'], warn: ['FCEFD3', '8A5200'], bad: ['FBE1E1', 'B42323'], accent: ['DCE7FF', '1D4ED8'] }, FILL: Record<string, string> = { soft: 'E9EFFF', surface: 'F2F4F8', good: 'DFF3E8', warn: 'FCEFD3', bad: 'FBE1E1', accent: 'BFD2FF' }, INK: Record<string, string> = { muted: '6B7280', accent: '1D4ED8', good: '0B7D4E', warn: '8A5200', bad: 'B42323' };
export const excelFormat = (f?: string) => { if (!f) return undefined; const [k, a] = f.split(/:(.*)/s), s = { USD: '$', EUR: '€', GBP: '£', JPY: '¥', INR: '₹', TRY: '₺' }[(a || 'USD').toUpperCase()]; return k === 'integer' ? '#,##0' : k === 'number' ? `#,##0${a === undefined ? '.##' : Number(a) ? `.${'0'.repeat(Number(a))}` : ''}` : k === 'percent' ? `0${a === '0' ? '' : '.#'}%` : k === 'date' ? 'd mmm yyyy' : k === 'currency' ? (s ? `"${s}"#,##0.00` : `#,##0" ${(a ?? '').replace(/"/g, '')}"`) : k === 'text' ? '@' : undefined; };
export async function toXlsx(d: SheetData): Promise<Uint8Array> {
  const X = (await import('exceljs')).default, wb = new X.Workbook(), calc = new Calc(d);
  wb.creator = 'AI Chat'; wb.calcProperties.fullCalcOnLoad = true;
  for (const t of d.tabs) {
    const ws = wb.addWorksheet(t.name, { views: [{ state: t.freeze ? 'frozen' : 'normal', ySplit: t.freeze, rightToLeft: d.dir === 'rtl' } as any], pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 } }), u = usedBox(t);
    for (let c = 0; c < Math.max(u.cols, ...Object.keys(t.cols).map((k) => +k + 1), 1); c++) ws.getColumn(c + 1).width = Math.max(6, (t.cols[c]?.w ?? 110) / 7.4);
    for (const a in t.cells) {
      const c = t.cells[a]!, [r, col] = parseAddr(a)!, x = ws.getCell(a), v = c.v, f = r < t.freeze && typeof v === 'string' && !isFormula(v) ? undefined : c.f ?? t.cols[col]?.f;
      if (isFormula(v)) { const z = calc.value(t, a); x.value = { formula: v.slice(1), result: (z !== null && typeof z === 'object' ? { error: /^#(N\/A|REF!|NAME\?|DIV\/0!|NULL!|VALUE!|NUM!)$/.test(z.code) ? z.code : '#VALUE!' } : z ?? undefined) as any }; } else if (v !== undefined) x.value = typeof v === 'string' && ISO.test(v) ? new Date(`${v}T00:00:00Z`) : (v as any);
      const nf = excelFormat(f) ?? (typeof v === 'string' && ISO.test(v) ? 'd mmm yyyy' : undefined); if (nf) x.numFmt = nf;
      if (c.b || c.i || c.u || c.fg) x.font = { name: 'Calibri', size: 11, ...(c.b && { bold: true }), ...(c.i && { italic: true }), ...(c.u && { underline: true }), ...(c.fg && { color: { argb: `FF${INK[c.fg] ?? hex(c.fg) ?? '0B0D12'}` } }) };
      if (c.bg) x.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${FILL[c.bg] ?? hex(c.bg) ?? 'F2F4F8'}` } };
      if (c.a || c.wrap) x.alignment = { ...(c.a && { horizontal: c.a === 'center' ? 'center' : (c.a === 'end') !== (d.dir === 'rtl') ? 'right' : 'left' }), ...(c.wrap && { wrapText: true }) };
    }
    for (const [i, c] of Object.entries(t.cols)) if (c.choices?.length) { const list = c.choices.join(','), n = colName(+i); if (list.length < 250 && !c.choices.some((q) => /[",]/.test(q))) (ws as any).dataValidations.add(`${n}${t.freeze + 1}:${n}${Math.max(u.rows + 200, 300)}`, { type: 'list', allowBlank: true, formulae: [`"${list}"`] }); }
    for (const h of t.rules) { const [bg, fg] = TONE[h.tone]!, op = { '<': 'lessThan', '>': 'greaterThan', '=': 'equal', '<>': 'notEqual', '<=': 'lessThanOrEqual', '>=': 'greaterThanOrEqual' }[h.test]; ws.addConditionalFormatting({ ref: h.range, rules: [{ type: 'cellIs', operator: op as any, priority: 1, formulae: [typeof h.value === 'number' ? h.value : `"${String(h.value).replace(/"/g, '""')}"`], style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: `FF${bg}` } }, font: { color: { argb: `FF${fg}` } } } as any }] }); }
  }
  const bytes = new Uint8Array((await wb.xlsx.writeBuffer()) as ArrayBuffer);
  return d.tabs.some((t) => t.charts.length) ? withCharts(bytes, d, calc) : bytes;
}
const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Adds real Excel charts, tied to their cells. The library that writes the workbook cannot do this, so the parts are written here. */
async function withCharts(bytes: Uint8Array, d: SheetData, calc: Calc): Promise<Uint8Array> {
  const { unzipSync, zipSync, strToU8, strFromU8 } = await import('fflate'), z = unzipSync(bytes), colors = PAGE_LOOK.colors.map((c) => c.slice(1).toUpperCase());
  let n = 0, types = '';
  d.tabs.forEach((t, ti) => {
    if (!t.charts.length) return;
    const sheet = `xl/worksheets/sheet${ti + 1}.xml`, rels = `xl/worksheets/_rels/sheet${ti + 1}.xml.rels`, dr = ti + 1, q = `'${t.name.replace(/'/g, "''")}'`, abs = (r: string) => { const b = parseRange(r)!; return `${q}!$${colName(b.c0)}$${b.r0 + 1}:$${colName(b.c1)}$${b.r1 + 1}`; };
    const mark = (px: number, axis: 'c' | 'r') => { if (axis === 'r') return [Math.floor(px / 30), Math.round((px % 30) * 6350)]; let c = 0, left = px; while (left > (t.cols[c]?.w ?? 110) && c < 200) { left -= t.cols[c]?.w ?? 110; c++; } return [c, Math.round(left * 9525)]; };
    let anchors = '', drels = '';
    t.charts.forEach((c, i) => {
      n++;
      const spec = chartData(d, t, c, calc), round = c.type === 'pie' || c.type === 'donut', line = c.type === 'line' || c.type === 'area', firstLabel = parseRange(c.labels)!, dated = typeof calc.value(t, addr(firstLabel.r0, firstLabel.c0)) === 'number' && (t.cells[addr(firstLabel.r0, firstLabel.c0)]?.f ?? t.cols[firstLabel.c0]?.f) === 'date', cat = dated ? `<c:cat><c:numRef><c:f>${xml(abs(c.labels))}</c:f><c:numCache><c:formatCode>d mmm yyyy</c:formatCode><c:ptCount val="${spec.labels.length}"/>${cellsIn(firstLabel).map((a, p) => `<c:pt idx="${p}"><c:v>${Number(calc.value(t, a)) || 0}</c:v></c:pt>`).join('')}</c:numCache></c:numRef></c:cat>` : `<c:cat><c:strRef><c:f>${xml(abs(c.labels))}</c:f><c:strCache><c:ptCount val="${spec.labels.length}"/>${spec.labels.map((l, p) => `<c:pt idx="${p}"><c:v>${xml(l)}</c:v></c:pt>`).join('')}</c:strCache></c:strRef></c:cat>`, fill = (k: number) => `<a:solidFill><a:srgbClr val="${colors[k % 6]}"/></a:solidFill>`;
      const ser = c.series.slice(0, round ? 1 : 20).map((s, k) => `<c:ser><c:idx val="${k}"/><c:order val="${k}"/><c:tx><c:v>${xml(s.name || c.title || `Series ${k + 1}`)}</c:v></c:tx><c:spPr>${c.type === 'line' ? `<a:ln w="28575" cap="rnd">${fill(k)}<a:round/></a:ln>` : round ? '' : fill(k)}</c:spPr>${round ? spec.labels.map((_, p) => `<c:dPt><c:idx val="${p}"/><c:bubble3D val="0"/><c:spPr>${fill(p)}</c:spPr></c:dPt>`).join('') : c.type === 'line' ? '<c:marker><c:symbol val="none"/></c:marker>' : c.type === 'area' ? '' : '<c:invertIfNegative val="0"/>'}${cat}<c:val><c:numRef><c:f>${xml(abs(s.range))}</c:f><c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${spec.series[k]!.values.length}"/>${spec.series[k]!.values.map((v, p) => `<c:pt idx="${p}"><c:v>${spec.unit === '%' ? v / 100 : v}</c:v></c:pt>`).join('')}</c:numCache></c:numRef></c:val>${c.type === 'line' ? '<c:smooth val="0"/>' : ''}</c:ser>`).join('');
      const ax = '<c:axId val="111"/><c:axId val="222"/>', bar = c.type === 'bar', body = round ? (c.type === 'pie' ? `<c:pieChart><c:varyColors val="1"/>${ser}<c:firstSliceAng val="0"/></c:pieChart>` : `<c:doughnutChart><c:varyColors val="1"/>${ser}<c:firstSliceAng val="0"/><c:holeSize val="60"/></c:doughnutChart>`) : c.type === 'line' ? `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${ser}<c:marker val="1"/>${ax}</c:lineChart>` : c.type === 'area' ? `<c:areaChart><c:grouping val="standard"/><c:varyColors val="0"/>${ser}${ax}</c:areaChart>` : `<c:barChart><c:barDir val="${bar ? 'bar' : 'col'}"/><c:grouping val="${c.type === 'stacked' ? 'stacked' : 'clustered'}"/><c:varyColors val="0"/>${ser}<c:gapWidth val="60"/>${c.type === 'stacked' ? '<c:overlap val="100"/>' : ''}${ax}</c:barChart>`;
      const axes = round ? '' : `<c:catAx><c:axId val="111"/><c:scaling><c:orientation val="${bar ? 'maxMin' : 'minMax'}"/></c:scaling><c:delete val="0"/><c:axPos val="${bar ? 'l' : 'b'}"/><c:numFmt formatCode="${dated ? 'd mmm yyyy' : 'General'}" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/><c:crossAx val="222"/><c:crosses val="autoZero"/></c:catAx><c:valAx><c:axId val="222"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="${bar ? 'b' : 'l'}"/><c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="E3E6EC"/></a:solidFill></a:ln></c:spPr></c:majorGridlines><c:numFmt formatCode="General" sourceLinked="1"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln><a:noFill/></a:ln></c:spPr><c:crossAx val="111"/><c:crosses val="${bar ? 'max' : 'autoZero'}"/>${line ? '<c:crossBetween val="midCat"/>' : '<c:crossBetween val="between"/>'}</c:valAx>`;
      z[`xl/charts/chart${n}.xml`] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><c:roundedCorners val="0"/><c:chart>${c.title ? `<c:title><c:tx><c:rich><a:bodyPr/><a:p><a:pPr><a:defRPr sz="1300" b="1"/></a:pPr><a:r><a:rPr lang="en-US" sz="1300" b="1"/><a:t>${xml(c.title)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>` : ''}<c:autoTitleDeleted val="${c.title ? 0 : 1}"/><c:plotArea><c:layout/>${body}${axes}</c:plotArea>${round || c.series.length > 1 ? `<c:legend><c:legendPos val="${round ? 'r' : 'b'}"/><c:overlay val="0"/></c:legend>` : ''}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart><c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln w="6350"><a:solidFill><a:srgbClr val="DDE1E8"/></a:solidFill></a:ln></c:spPr></c:chartSpace>`);
      types += `<Override PartName="/xl/charts/chart${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`;
      drels += `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart${n}.xml"/>`;
      const [c0, o0] = mark(c.x, 'c'), [r0, p0] = mark(c.y, 'r');
      anchors += `<xdr:oneCellAnchor><xdr:from><xdr:col>${c0}</xdr:col><xdr:colOff>${o0}</xdr:colOff><xdr:row>${r0}</xdr:row><xdr:rowOff>${p0}</xdr:rowOff></xdr:from><xdr:ext cx="${Math.round(c.w * 9525)}" cy="${Math.round(c.h * 9525)}"/><xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${i + 2}" name="Chart ${i + 1}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="rId${i + 1}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:oneCellAnchor>`;
    });
    z[`xl/drawings/drawing${dr}.xml`] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${anchors}</xdr:wsDr>`);
    z[`xl/drawings/_rels/drawing${dr}.xml.rels`] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${drels}</Relationships>`);
    types += `<Override PartName="/xl/drawings/drawing${dr}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`;
    const rel = `<Relationship Id="rIdDraw" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing${dr}.xml"/>`;
    z[rels] = strToU8(z[rels] ? strFromU8(z[rels]!).replace('</Relationships>', `${rel}</Relationships>`) : `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rel}</Relationships>`);
    // The drawing has a fixed place in the order of a sheet's parts: after the page setup, before any tables.
    const s = strFromU8(z[sheet]!), tag = '<drawing r:id="rIdDraw"/>', at = s.search(/<(legacyDrawing|tableParts|extLst)\b|<\/worksheet>/);
    z[sheet] = strToU8((/xmlns:r=/.test(s) ? s : s.replace('<worksheet ', '<worksheet xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ')).replace(s.slice(at), `${tag}${s.slice(at)}`));
  });
  z['[Content_Types].xml'] = strToU8(strFromU8(z['[Content_Types].xml']!).replace('</Types>', `${types}</Types>`));
  return zipSync(z);
}

/* ---------- PowerPoint ---------- */
export async function toPptx(title: string, d: DeckData): Promise<Uint8Array> {
  const P = (await import('pptxgenjs')).default, p = new P(), t = themeOf(d), rtl = d.dir === 'rtl', I = (n: number) => n / 96, pt = (n: number) => Math.round(n * 0.75 * 10) / 10, head = t.head === 'newsreader' && !rtl ? 'Georgia' : 'Segoe UI', tx = (v: string) => (rtl ? faDigits(v) : v), body = 'Segoe UI', col = (c?: string, f = 'ink') => (color(t, c) ?? color(t, f)!).slice(1, 7).toUpperCase(), clear = (o?: number) => (o === undefined || o >= 1 ? {} : { transparency: Math.round((1 - o) * 100) });
  p.defineLayout({ name: 'WIDE', width: W / 96, height: H / 96 }); p.layout = 'WIDE'; p.title = title; p.author = 'AI Chat'; p.rtlMode = rtl; p.theme = { headFontFace: head, bodyFontFace: body };
  for (const s of d.slides) {
    const x = p.addSlide(); x.background = { color: col(s.bg, 'bg') }; if (s.notes) x.addNotes(s.notes);
    for (const e of s.elements) {
      const box = { x: I(e.x), y: I(e.y), w: I(e.w), h: I(e.h) };
      if (e.type === 'text') {
        const L = lines(e.text), side = e.align === 'center' ? 'center' : (e.align === 'end') !== rtl ? 'right' : 'left', bold = (e.weight ?? 400) >= 600;
        const run = L.flatMap((l, li) => (l.runs.length ? l.runs : [{ text: ' ' } as any]).map((r, k, all) => ({ text: tx(r.text), options: { bold: bold || !!r.b, italic: !!r.i, ...(r.b && e.strong && { color: col(e.strong) }), ...(k === 0 && l.kind !== 'p' && { bullet: l.kind === 'ol' ? { type: 'number' as const, startAt: l.n } : { indent: pt(e.size) } }), ...(k === all.length - 1 && li < L.length - 1 && { breakLine: true }), ...(rtl && { rtlMode: true, lang: 'fa-IR' }) } })));
        x.addText(run as any, { ...box, margin: 0, fontFace: e.font === 'head' ? head : body, fontSize: pt(e.size), color: col(e.color), align: side as any, valign: e.valign, lineSpacingMultiple: Math.max(0.8, (e.lh ?? 1.3) * 0.82), charSpacing: Math.round((e.track ?? 0) * pt(e.size) * 10) / 10, fit: 'shrink', wrap: true, ...clear(e.opacity), ...(e.fill && { fill: { color: col(e.fill) } }), ...(rtl && { rtlMode: true }) } as any);
      } else if (e.type === 'shape') {
        if (e.shape === 'line' || e.shape === 'arrow') x.addShape('line', { ...box, line: { color: col(e.stroke), width: pt(e.sw ?? 2), ...clear(e.opacity), ...(e.shape === 'arrow' && { [rtl ? 'beginArrowType' : 'endArrowType']: 'triangle' }) } } as any);
        else x.addShape((e.shape === 'ellipse' ? 'ellipse' : e.shape === 'round' || e.radius ? 'roundRect' : 'rect') as any, { ...box, ...(e.fill ? { fill: { color: col(e.fill), ...clear(e.opacity) } } : { fill: { type: 'none' } as any }), ...(e.stroke && { line: { color: col(e.stroke), width: pt(e.sw ?? 2), ...clear(e.opacity) } }), ...((e.shape === 'round' || e.radius) && { rectRadius: Math.min(0.5, I(e.radius ?? 16) ) }) } as any);
      } else if (e.type === 'image') {
        const q = e.src ? await picture(e.src) : null;
        if (!q) { if (!e.src) x.addShape('rect', { ...box, fill: { color: col('surface') } }); continue; }
        // The frame is cut here, so the picture looks the same in every version of PowerPoint.
        const c = document.createElement('canvas'), k = Math.min(2, Math.max(q.w / e.w, q.h / e.h, 1)), g = c.getContext('2d')!, im = await createImageBitmap(new Blob([q.bytes as BlobPart])), cover = e.fit !== 'contain', z = (cover ? Math.max : Math.min)((e.w * k) / q.w, (e.h * k) / q.h);
        c.width = Math.round(e.w * k); c.height = Math.round(e.h * k); if (e.radius) { g.beginPath(); g.roundRect(0, 0, c.width, c.height, e.radius * k); g.clip(); } g.drawImage(im, (c.width - q.w * z) / 2, (c.height - q.h * z) / 2, q.w * z, q.h * z);
        x.addImage({ data: c.toDataURL(q.type === 'jpg' && !e.radius && cover ? 'image/jpeg' : 'image/png', 0.92), ...box, altText: e.alt ?? '', ...clear(e.opacity) });
      } else if (e.type === 'icon') { const Icon = ICON[e.name] ?? ICON.star!; x.addImage({ data: `image/png;base64,${base64(await raster(renderToStaticMarkup(<Icon width={e.w} height={e.h} color={color(t, e.color) ?? t.accent} strokeWidth={1.7} />), e.w, e.h, 4))}`, ...box, altText: e.name }); } else if (e.type === 'chart') {
        const c = e.chart, round = c.type === 'pie' || c.type === 'donut', flat = c.type === 'bar', kind = { column: 'bar', bar: 'bar', stacked: 'bar', line: 'line', area: 'area', pie: 'pie', donut: 'doughnut' }[c.type], fmt = c.unit === '%' ? '0.#"%"' : c.unit && c.unit.length < 3 ? `"${c.unit}"#,##0.##` : '#,##0.##', one = c.series.length === 1;
        x.addChart(kind as any, c.series.slice(0, round ? 1 : 20).map((q, i) => ({ name: q.name || c.title || `Series ${i + 1}`, labels: c.labels, values: q.values })), { ...box, barDir: flat ? 'bar' : 'col', barGrouping: c.type === 'stacked' ? 'stacked' : 'clustered', barGapWidthPct: 45, chartColors: (round ? palette(t).slice(0, Math.max(2, c.labels.length)) : palette(t).slice(0, Math.max(1, c.series.length))).map((q) => q.slice(1)), showTitle: !!c.title, title: c.title ?? '', titleColor: t.ink.slice(1), titleFontSize: 15, titleFontFace: body, showLegend: round || !one, legendPos: round ? 'r' : 'b', legendColor: t.muted.slice(1), legendFontSize: 12, legendFontFace: body, catAxisLabelColor: t.muted.slice(1), valAxisLabelColor: t.muted.slice(1), catAxisLabelFontSize: 12, valAxisLabelFontSize: 12, catAxisLabelFontFace: body, valAxisLabelFontFace: body, valGridLine: { color: t.line.slice(1), size: 0.75 }, catGridLine: { style: 'none' }, valAxisLineShow: false, valAxisLabelFormatCode: fmt, dataLabelFormatCode: round ? '0%' : fmt, showValue: !round && one && c.labels.length < 9, showPercent: round, dataLabelColor: round ? t.onAccent.slice(1) : t.ink.slice(1), dataLabelFontSize: 12, ...(!round && { dataLabelPosition: c.type === 'line' ? 't' : 'outEnd' }), ...(flat && { catAxisOrientation: 'maxMin', valAxisOrientation: 'minMax' }), ...(rtl && !flat && !round && { catAxisOrientation: 'maxMin' }), holeSize: 60, lineSize: 3, lineDataSymbolSize: 7 } as any);
      } else if (e.type === 'table') { const n = Math.max(1, e.columns.length, ...e.rows.map((r) => r.length)), cell = (v: string, h: boolean, i: number) => ({ text: tx(v), options: { bold: h || i === 0, color: h ? t.muted.slice(1) : t.ink.slice(1), align: (rtl ? 'right' : 'left') as any, border: [{ type: 'none' }, { type: 'none' }, { type: 'solid', pt: 0.75, color: t.line.slice(1) }, { type: 'none' }], ...(rtl && { rtlMode: true }) } }), pad = (r: string[]) => { const q = [...r, ...Array(n - r.length).fill('')]; return rtl ? q.map((v, i) => [v, i] as const).reverse() : q.map((v, i) => [v, i] as const); }; x.addTable([...(e.columns.length ? [pad(e.columns).map(([v, i]) => cell(v, true, i))] : []), ...e.rows.map((r) => pad(r).map(([v, i]) => cell(v, false, i)))] as any, { x: box.x, y: box.y, w: box.w, fontFace: body, fontSize: pt(e.size), valign: 'middle', rowH: box.h / (e.rows.length + (e.columns.length ? 1 : 0)), margin: [0.05, 0.08, 0.05, 0.08] } as any); }
    }
  }
  return new Uint8Array((await p.write({ outputType: 'arraybuffer' })) as ArrayBuffer);
}

/* ---------- PDF: the browser's own print, which keeps text as text ---------- */
async function print(title: string, d: FileData) {
  document.getElementById('print')?.remove();
  const root = document.createElement('div'), css = document.createElement('style'), was = document.title; root.id = 'print'; document.body.appendChild(root); document.head.appendChild(css);
  const r = createRoot(root), size = d.kind === 'deck' ? '1280px 720px' : d.kind === 'sheet' ? 'A4 landscape' : d.paper === 'letter' ? 'letter' : 'A4', roots: ReturnType<typeof createRoot>[] = [];
  css.textContent = `@page { size: ${size}; margin: ${d.kind === 'deck' ? '0' : d.kind === 'sheet' ? '12mm' : '22mm'}; ${d.kind === 'doc' && d.numbers ? '@bottom-center { content: counter(page); font: 9pt system-ui; color: #767d8c; }' : ''} }`;
  if (d.kind === 'deck') r.render(<>{d.slides.map((s) => <SlideView key={s.id} s={s} deck={d} width={1280} />)}</>);
  else if (d.kind === 'doc') { r.render(<div className={`fd-text font-${d.font}${d.dir === 'rtl' ? ' fa' : ''}`} dir={d.dir} dangerouslySetInnerHTML={{ __html: cleanHtml(d.blocks.map((b) => b.html).join('')) }} />); await new Promise((ok) => setTimeout(ok, 50)); root.querySelectorAll<HTMLElement>('figure[data-chart]').forEach((f) => { const s = chartOf(JSON.parse(f.dataset.chart!)); if (s) { const q = createRoot(f); q.render(<Chart spec={s} w={626} h={330} rtl={d.dir === 'rtl'} />); roots.push(q); } }); } else { const calc = new Calc(d); r.render(<div className={`pr-sheets${d.dir === 'rtl' ? ' fa' : ''}`} dir={d.dir}>{d.tabs.map((t) => { const u = usedBox(t), b = { r0: 0, c0: 0, r1: u.rows - 1, c1: u.cols - 1 }; return <section key={t.id}><h2>{t.name}</h2>{u.rows > 0 && <table><tbody>{Array.from({ length: b.r1 + 1 }, (_, i) => <tr key={i}>{cellsIn({ r0: i, r1: i, c0: 0, c1: b.c1 }).map((a, c) => { const x = t.cells[a], v = calc.value(t, a), f = i < t.freeze ? undefined : x?.f ?? t.cols[c]?.f; return <td key={a} data-bg={x?.bg} style={{ fontWeight: x?.b ? 600 : undefined, textAlign: x?.a ?? (typeof v === 'number' ? 'end' : 'start') }}>{f === 'checkbox' && v !== null ? (v === true ? '☑' : '☐') : show(v, f, d.dir === 'rtl')}</td>; })}</tr>)}</tbody></table>}{t.charts.map((c) => <Chart key={c.id} spec={chartData(d, t, c, calc)} w={c.w} h={c.h} rtl={d.dir === 'rtl'} />)}</section>; })}</div>); }
  await new Promise((ok) => setTimeout(ok, 120)); await document.fonts.ready; await Promise.all([...root.querySelectorAll('img')].map((i) => i.decode().catch(() => {})));
  document.title = title;
  const done = () => { document.title = was; roots.forEach((q) => q.unmount()); r.unmount(); root.remove(); css.remove(); };
  addEventListener('afterprint', () => setTimeout(done, 300), { once: true });
  if (!(window as any).__keepPrint) window.print();
}
