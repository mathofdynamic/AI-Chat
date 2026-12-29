/** Documents, spreadsheets and presentations: their shape, how a model writes them, how they change, and how two edits meet. */
import { marked } from 'marked';
import { cleanEl, color, layout, themeOf, THEMES, type SlideIdea } from './deck';
import { addr, colIndex, colName, isFormula, mapRefs, parseAddr, parseRange, cellsIn, usedBox } from './formula';

export type FileKind = 'doc' | 'sheet' | 'deck';
export const KIND: Record<FileKind, { name: string; fa: string; fence: string; ext: string }> = {
  doc: { name: 'Document', fa: 'سند', fence: 'document', ext: 'docx' },
  sheet: { name: 'Spreadsheet', fa: 'صفحه‌گسترده', fence: 'spreadsheet', ext: 'xlsx' },
  deck: { name: 'Presentation', fa: 'ارائه', fence: 'presentation', ext: 'pptx' },
};
export interface ChartSpec { type: 'column' | 'bar' | 'stacked' | 'line' | 'area' | 'pie' | 'donut'; title?: string; labels: string[]; series: { name: string; values: number[] }[]; unit?: string }

export interface DocBlock { id: string; html: string }
export interface DocData { kind: 'doc'; dir: 'ltr' | 'rtl'; paper: 'a4' | 'letter'; font: 'sans' | 'serif'; numbers: boolean; blocks: DocBlock[] }

export interface Cell { v?: string | number | boolean; f?: string; b?: boolean; i?: boolean; u?: boolean; a?: 'start' | 'center' | 'end'; bg?: string; fg?: string; wrap?: boolean }
export interface SheetChart { id: string; type: ChartSpec['type']; title: string; labels: string; series: { name: string; range: string }[]; x: number; y: number; w: number; h: number }
export interface Highlight { id: string; range: string; test: '<' | '>' | '=' | '<>' | '<=' | '>='; value: string | number; tone: 'good' | 'warn' | 'bad' | 'accent' }
export interface SheetCol { w?: number; f?: string; choices?: string[] }
export interface SheetTab { id: string; name: string; cols: Record<string, SheetCol>; cells: Record<string, Cell>; freeze: number; charts: SheetChart[]; rules: Highlight[] }
export interface SheetData { kind: 'sheet'; dir: 'ltr' | 'rtl'; tabs: SheetTab[] }

interface Box { id: string; x: number; y: number; w: number; h: number; opacity?: number; /** Part of the background: clicks go through it. */ deco?: boolean }
export type El =
  | (Box & { type: 'text'; text: string; size: number; weight?: number; font?: 'head' | 'body'; color?: string; strong?: string; align: 'start' | 'center' | 'end'; valign: 'top' | 'middle' | 'bottom'; lh?: number; track?: number; fill?: string; radius?: number })
  | (Box & { type: 'shape'; shape: 'rect' | 'round' | 'ellipse' | 'line' | 'arrow'; fill?: string; stroke?: string; sw?: number; radius?: number })
  | (Box & { type: 'image'; src?: string; alt?: string; fit?: 'cover' | 'contain'; radius?: number })
  | (Box & { type: 'chart'; chart: ChartSpec })
  | (Box & { type: 'table'; columns: string[]; rows: string[][]; size: number })
  | (Box & { type: 'icon'; name: string; color?: string });
export interface Slide { id: string; layout?: string; bg?: string; elements: El[]; notes?: string }
export interface DeckData { kind: 'deck'; dir: 'ltr' | 'rtl'; theme: string; accent?: string; slides: Slide[] }
export type FileData = DocData | SheetData | DeckData;

export interface FileMeta { id: string; kind: FileKind; title: string; projectId: string | null; threadId: string | null; version: number; created: number; updated: number; open: number }
export interface FileVersion { id: string; title: string; note: string; by: 'you' | 'ai'; created: number }
/** The exact spot a comment is about. Which fields are used depends on the kind of file. */
export interface Anchor {
  whole?: boolean;
  /** Blocks of a document, or elements of a slide. */
  units?: string[]; quote?: string; tab?: string; range?: string; slide?: string;
  /** A drawn area: on a slide in slide units, in a document as shares (0 to 1) of the blocks it covers. */
  rect?: { x: number; y: number; w: number; h: number };
  label: string;
}
export interface FileComment { id: string; fileId: string; anchor: Anchor; text: string; state: 'open' | 'working' | 'done' | 'failed'; reply: string; versionBefore?: string; created: number }

const ALPHA = 'abcdefghijklmnopqrstuvwxyz0123456789';
export const shortId = (p = '') => { const b = crypto.getRandomValues(new Uint8Array(6)); return p + Array.from(b, (x) => ALPHA[x % 36]).join(''); };
const RTL = /[\u0590-\u08ff\ufb1d-\ufefc]/g;
export const isRtlText = (s: string) => { const r = s.match(RTL)?.length ?? 0; return r > 2 && r > (s.match(/[a-z]/gi)?.length ?? 0) * 0.5; };
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const words = (html: string) => html.replace(/<figure data-chart="[^"]*"[^>]*>\s*<\/figure>/g, ' ').replace(/<\/(p|h\d|li|td|th|tr|blockquote|div)>|<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

export const emptyFile = (kind: FileKind, rtl = false): FileData => {
  const dir = rtl ? 'rtl' : 'ltr';
  if (kind === 'doc') return { kind, dir, paper: 'a4', font: 'sans', numbers: true, blocks: [{ id: shortId('b'), html: '<p></p>' }] };
  if (kind === 'sheet') return { kind, dir, tabs: [newTab(rtl ? 'برگهٔ ۱' : 'Sheet 1')] };
  return { kind, dir, theme: 'ink', slides: [layout({ layout: 'title', title: rtl ? 'عنوان ارائه' : 'Presentation title', subtitle: rtl ? 'یک جمله که موضوع را روشن می‌کند' : 'One line that says what it is about' }, THEMES[0]!, rtl, 0, () => shortId('e'))] };
};
export const newTab = (name: string): SheetTab => ({ id: shortId('t'), name, cols: {}, cells: {}, freeze: 0, charts: [], rules: [] });

/* ---------- reading what a model wrote ---------- */
/** JSON lines, forgiving: an object may span lines, a broken line is skipped, a half-written last line waits. */
export function jsonLines(src: string): any[] {
  const out: any[] = [];
  let hold = '';
  for (const raw of src.split('\n')) {
    const line = raw.trim();
    if (!hold && !/^[[{]/.test(line)) continue;
    // A new line that opens on its own while the held one never closes means the held one was broken.
    const joined = hold ? `${hold}\n${raw}` : line;
    let v = tryJson(joined);
    if (v === undefined && hold && /^[[{]/.test(line)) { const alone = tryJson(line); if (alone !== undefined && /^\{"(op|layout|sheet|row|chart|theme|highlight)"/.test(line)) v = alone; }
    if (v !== undefined) { out.push(v); hold = ''; } else hold = joined;
  }
  return out;
}
const tryJson = (s: string) => { const t = s.replace(/,\s*$/, ''); for (const x of [t, t.replace(/,\s*([\]}])/g, '$1')]) { try { return JSON.parse(x); } catch { /* not complete yet */ } } return undefined; };

const VOID = /^(br|hr|img|input|col|wbr)$/i;
/** Top-level pieces of a run of HTML. Loose words become paragraphs. An unfinished last piece is included. */
export function splitHtml(html: string): string[] {
  let src = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|iframe|object|template|noscript)\b[\s\S]*?(<\/\1>|$)/gi, '').replace(/<!doctype[^>]*>/gi, '').replace(/<(head|title)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<\/?(html|body|article|main|section|div|header|footer)\b[^>]*>/gi, '\n');
  src = src.replace(/<chart>([\s\S]*?)<\/chart>/gi, (_, j: string) => { const c = chartOf(tryJson(j.trim())); return c ? `<figure data-chart="${esc(JSON.stringify(c))}"></figure>` : ''; }).replace(/<chart>[\s\S]*$/i, '');
  const out: string[] = [], re = /<(\/?)([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/g;
  let depth = 0, start = 0, loose = 0, m: RegExpExecArray | null;
  const words = (to: number) => { const t = src.slice(loose, to).replace(/<[^>]*$/, '').trim(); if (t) out.push(`<p>${t}</p>`); };
  const INLINE = /^(b|i|u|s|em|strong|a|span|code|mark|sub|sup|br|small|del|ins)$/i;
  while ((m = re.exec(src))) {
    const [whole, close, tag] = m as unknown as [string, string, string];
    if (depth === 0) { if (close || INLINE.test(tag)) continue; words(m.index); start = m.index; }
    if (!close && !VOID.test(tag) && !/\/\s*>$/.test(whole)) depth++;
    else if (close && !VOID.test(tag)) depth = Math.max(0, depth - 1);
    if (depth === 0) { out.push(src.slice(start, re.lastIndex)); loose = re.lastIndex; }
  }
  if (depth > 0) out.push(src.slice(start).replace(/<[^>]*$/, '')); else words(src.length);
  return out;
}
export const chartOf = (c: any): ChartSpec | null => {
  if (!c || typeof c !== 'object' || !Array.isArray(c.labels) || !Array.isArray(c.series)) return null;
  const type = ['column', 'bar', 'stacked', 'line', 'area', 'pie', 'donut'].includes(c.type) ? c.type : 'column';
  const series = c.series.map((x: any, i: number) => (Array.isArray(x) ? { name: `Series ${i + 1}`, values: x } : { name: String(x?.name ?? ''), values: x?.values ?? x?.data ?? [] })).map((x: any) => ({ name: x.name, values: (Array.isArray(x.values) ? x.values : []).map((v: unknown) => Number(v) || 0) }));
  return series.length ? { type, labels: c.labels.map(String), series, ...(c.title && { title: String(c.title) }), ...(c.unit && { unit: String(c.unit) }) } : null;
};
export interface Resolve { (ref: string): string | undefined }
const images = (html: string, find: Resolve) => html.replace(/(<img\b[^>]*?\bsrc=)(["'])(.*?)\2/gi, (_, a: string, q: string, src: string) => { const u = find(src); return u ? `${a}${q}${u}${q}` : a.replace(/src=$/, '').concat('data-empty="1"'); });

export function readDoc(src: string, find: Resolve = safeSrc): DocData {
  const html = /<(h[1-6]|p|ul|ol|table|blockquote|aside)\b/i.test(src) ? src : (marked.parse(src, { async: false, gfm: true }) as string), parts = splitHtml(images(html, find));
  return { kind: 'doc', dir: isRtlText(words(html)) ? 'rtl' : 'ltr', paper: 'a4', font: 'sans', numbers: true, blocks: (parts.length ? parts : ['<p></p>']).map((h) => ({ id: shortId('b'), html: h })) };
}
/** Pictures may come from this app's own uploads or be drawn as SVG. Anything else stays an empty frame. */
export const safeSrc: Resolve = (src) => (/^\/api\/uploads\/[a-z0-9]{16}$/.test(src) || /^data:image\/(png|jpeg|webp|gif);base64,/.test(src) ? src : undefined);

const val = (x: unknown): Cell['v'] => (x === null || x === undefined || x === '' ? undefined : typeof x === 'number' || typeof x === 'boolean' ? x : String(x));
const FMT = /^(text|number(:\d)?|integer|currency:.+|percent(:\d)?|date|checkbox)$/;
const fmtOf = (f: unknown) => (typeof f === 'string' && FMT.test(f) ? f : f === 'currency' ? 'currency:USD' : undefined);
const setCell = (t: SheetTab, a: string, p: Partial<Cell>) => { const n: any = { ...t.cells[a], ...p }; for (const k in n) if (n[k] === undefined || n[k] === false && k !== 'v' || n[k] === null) delete n[k]; if (Object.keys(n).length) t.cells[a] = n; else delete t.cells[a]; };
function putRow(t: SheetTab, r: number, row: unknown[], style?: string) { row.forEach((x, c) => { const v = val(x && typeof x === 'object' ? (x as any).v ?? (x as any).value : x); if (v !== undefined || style) setCell(t, addr(r, c), { ...(v !== undefined && { v }), ...(style === 'total' && { b: true, bg: 'soft' }), ...(style === 'header' && { b: true, bg: 'soft' }), ...(style === 'section' && { b: true, bg: 'surface' }) }); }); }
const addChart = (t: SheetTab, o: any) => {
  const type = o.chart && typeof o.chart === 'string' ? o.chart : o.type, series = (Array.isArray(o.series) ? o.series : [{ name: o.title ?? '', range: o.values ?? o.range }]).filter((s: any) => parseRange(String(s?.range ?? ''))).map((s: any) => ({ name: String(s.name ?? ''), range: String(s.range).replace(/\$/g, '') }));
  if (!series.length || !parseRange(String(o.labels ?? ''))) return;
  const at = parseAddr(String(o.at ?? '')), used = usedBox(t), c = at ? at[1] : used.cols + 1, x = Array.from({ length: c }, (_, i) => t.cols[i]?.w ?? 110).reduce((a, b) => a + b, 0), n = t.charts.length;
  t.charts.push({ id: shortId('c'), type: ['column', 'bar', 'stacked', 'line', 'area', 'pie', 'donut'].includes(type) ? type : 'column', title: String(o.title ?? ''), labels: String(o.labels).replace(/\$/g, ''), series, x: x + 12, y: at ? Math.max(at[0], t.freeze) * 30 + 8 : t.freeze * 30 + 14 + n * 320, w: Number(o.w) || 460, h: Number(o.h) || 300 });
};
const addRule = (t: SheetTab, h: any) => { if (!h || !parseRange(String(h.range ?? ''))) return; const m = String(h.if ?? '').match(/^\s*(<>|<=|>=|<|>|=)?\s*(.*?)\s*$/)!; t.rules.push({ id: shortId('r'), range: String(h.range).replace(/\$/g, ''), test: (m[1] ?? '=') as Highlight['test'], value: m[2] !== '' && !Number.isNaN(Number(m[2])) ? Number(m[2]) : m[2]!, tone: ['good', 'warn', 'bad', 'accent'].includes(h.tone) ? h.tone : 'accent' }); };
function startTab(o: any, n: number): SheetTab {
  const t = newTab(String(o.sheet ?? o.name ?? `Sheet ${n + 1}`).replace(/[\\/?*[\]:]/g, ' ').slice(0, 31).trim() || `Sheet ${n + 1}`), cols = Array.isArray(o.columns) ? o.columns : [];
  cols.forEach((c: any, i: number) => {
    const d = typeof c === 'string' ? { name: c } : c ?? {}, f = fmtOf(d.format);
    t.cols[i] = { ...(d.width ? { w: Math.min(520, Math.max(48, Number(d.width) < 60 ? Number(d.width) * 8 : Number(d.width))) } : { w: Math.min(300, Math.max(96, String(d.name ?? '').length * 9 + 34)) }), ...(f && { f }), ...(Array.isArray(d.choices) && { choices: d.choices.map(String) }) };
    if (d.name) setCell(t, addr(0, i), { v: String(d.name), b: true, bg: 'soft' });
  });
  t.freeze = o.freeze === undefined ? (cols.length ? 1 : 0) : Math.max(0, Number(o.freeze) || 0);
  return t;
}
export function readSheet(src: string): SheetData {
  const d: SheetData = { kind: 'sheet', dir: 'ltr', tabs: [] };
  let t: SheetTab | undefined, r = 0;
  const late: [SheetTab, any][] = [];
  for (const o of jsonLines(src)) {
    if (!Array.isArray(o) && (o.sheet !== undefined || o.columns)) { t = startTab(o, d.tabs.length); d.tabs.push(t); r = Array.isArray(o.columns) && o.columns.length ? 1 : 0; if (Array.isArray(o.rows)) for (const row of o.rows) putRow(t, r++, row); continue; }
    if (!t) { t = newTab('Sheet 1'); d.tabs.push(t); }
    if (Array.isArray(o)) putRow(t, r++, o);
    else if (o.chart) late.push([t, typeof o.chart === 'object' ? o.chart : o]);
    else if (o.highlight) addRule(t, o.highlight);
    else if (Array.isArray(o.row)) putRow(t, r++, o.row, o.style);
    else if (o.cells) for (const a in o.cells) if (parseAddr(a)) setCell(t, a.toUpperCase(), { v: val(o.cells[a]) });
  }
  late.forEach(([tab, c]) => addChart(tab, c));
  if (!d.tabs.length) d.tabs.push(newTab('Sheet 1'));
  if (isRtlText(d.tabs.map((x) => `${x.name} ${Object.values(x.cells).map((c) => (typeof c.v === 'string' && !isFormula(c.v) ? c.v : '')).join(' ')}`).join(' '))) d.dir = 'rtl';
  return d;
}

const pictureOf = (find: Resolve) => (i: SlideIdea): SlideIdea => { const src = i.image ? find(String(i.image)) : undefined, { image: _i, ...rest } = i; return { ...rest, ...(src ? { image: src } : i.image ? { picture: i.picture ?? '' } : {}), ...(i.chart && { chart: chartOf(i.chart) ?? undefined }), ...(Array.isArray(i.elements) && { elements: i.elements.map((e: any) => (e?.type === 'image' && e.src ? { ...e, src: find(String(e.src)) } : e?.type === 'chart' ? { ...e, chart: chartOf(e.chart) ?? undefined } : e)) }) }; };
export function readDeck(src: string, find: Resolve = safeSrc): DeckData {
  const lines = jsonLines(src).flatMap((o) => (Array.isArray(o) ? o : Array.isArray(o.slides) ? [o, ...o.slides] : [o])).filter((o) => o && typeof o === 'object');
  const d: DeckData = { kind: 'deck', dir: isRtlText(lines.map((o) => `${o.title ?? ''} ${o.subtitle ?? ''} ${o.text ?? ''}`).join(' ')) ? 'rtl' : 'ltr', theme: 'ink', slides: [] };
  for (const o of lines) {
    if (o.theme && !o.layout && !o.title) { if (THEMES.some((t) => t.id === o.theme)) d.theme = o.theme; if (/^#[0-9a-f]{6}$/i.test(o.accent ?? '')) d.accent = o.accent; continue; }
    if (o.slides) continue;
    d.slides.push(layout(pictureOf(find)(o), themeOf(d), d.dir === 'rtl', d.slides.length, () => shortId('e')));
  }
  return d;
}
export const readFile = (kind: FileKind, src: string, find?: Resolve): FileData => (kind === 'doc' ? readDoc(src, find) : kind === 'sheet' ? readSheet(src) : readDeck(src, find));
/** Whether a draft has anything in it worth keeping. */
export const hasContent = (d: FileData) => (d.kind === 'doc' ? d.blocks.some((b) => words(b.html) || /<(img|figure|table)/.test(b.html)) : d.kind === 'deck' ? d.slides.length > 0 : d.tabs.some((t) => Object.keys(t.cells).length > 0));

/* ---------- what the model sees ---------- */
const forModel = (html: string) => html.replace(/<figure data-chart="([^"]*)"[^>]*>\s*<\/figure>/g, (_, j: string) => `<chart>${words(j)}</chart>`).replace(/src="data:[^"]*"/g, 'src="picture"');
export function toText(d: FileData, limit = 60_000, values?: (tab: SheetTab, ref: string) => string): string {
  let out = '';
  if (d.kind === 'doc') out = d.blocks.map((b) => `[${b.id}] ${forModel(b.html)}`).join('\n');
  if (d.kind === 'deck') out = `theme: ${d.theme}${d.accent ? `, accent ${d.accent}` : ''}\n${d.slides.map((x, i) => `[${x.id}] slide ${i + 1}, layout ${x.layout ?? 'free'}, background ${x.bg ?? 'bg'}\n${x.elements.filter((e) => !e.deco).map((e) => JSON.stringify(e.type === 'image' && e.src?.startsWith('data:') ? { ...e, src: 'picture' } : e)).join('\n')}${x.notes ? `\nnotes: ${x.notes}` : ''}`).join('\n\n')}`;
  if (d.kind === 'sheet') out = d.tabs.map((t) => {
    const u = usedBox(t), lines: string[] = [];
    for (let r = 0; r < u.rows; r++) { const row: string[] = []; for (let c = 0; c < u.cols; c++) { const a = addr(r, c), v = t.cells[a]?.v; if (v !== undefined) row.push(`${a}=${JSON.stringify(v)}${isFormula(v) && values ? ` → ${values(t, a)}` : ''}`); } if (row.length) lines.push(row.join(' | ')); }
    return `sheet "${t.name}" (${u.rows} rows, ${u.cols} columns)\ncolumns: ${Object.entries(t.cols).filter(([, c]) => c.f || c.choices).map(([i, c]) => `${colName(+i)} ${c.f ?? ''}${c.choices ? ` choices ${JSON.stringify(c.choices)}` : ''}`).join('; ') || 'no formats'}\n${lines.join('\n')}${t.charts.map((c) => `\nchart [${c.id}] ${JSON.stringify({ type: c.type, title: c.title, labels: c.labels, series: c.series })}`).join('')}${t.rules.map((h) => `\nhighlight ${h.range} if ${h.test}${h.value}`).join('')}`;
  }).join('\n\n');
  return out.length > limit ? `${out.slice(0, limit)}\n[cut: the file is longer than shown]` : out;
}
/** A file as plain words, for search and for lists. */
export function plainText(d: FileData, limit = 4000): string {
  if (d.kind === 'doc') return d.blocks.map((b) => words(b.html)).filter(Boolean).join('\n').slice(0, limit);
  if (d.kind === 'deck') return d.slides.map((x) => x.elements.map((e) => (e.type === 'text' ? e.text : e.type === 'table' ? [...e.columns, ...e.rows.flat()].join(' ') : '')).filter(Boolean).join('\n')).join('\n').slice(0, limit);
  return d.tabs.map((t) => `${t.name}\n${Object.values(t.cells).map((c) => (typeof c.v === 'string' && !isFormula(c.v) ? c.v : '')).filter(Boolean).join(' ')}`).join('\n').slice(0, limit);
}

/* ---------- changes ---------- */
/** Adds or removes rows or columns and moves every reference, chart and highlight along. */
export function shiftTab(d: SheetData, tabId: string, axis: 'row' | 'col', at: number, by: number): SheetData {
  const here = d.tabs.find((t) => t.id === tabId);
  if (!here || !by) return d;
  const move = (i: number) => (by > 0 ? (i >= at ? i + by : i) : i >= at - by ? i + by : i >= at ? -1 : i);
  /** A range that loses its first or last line shrinks to what is left. One that ends right where lines are added grows, so a total keeps counting everything. */
  const range = (ref: string, grow: boolean) => {
    const b = parseRange(ref);
    if (!b) return null;
    let a = axis === 'row' ? b.r0 : b.c0, z = axis === 'row' ? b.r1 : b.c1;
    const extra = grow && by > 0 && z > a && z === at - 1 ? by : 0;
    while (a <= z && move(a) < 0) a++;
    while (z >= a && move(z) < 0) z--;
    if (a > z) return null;
    const x = move(a), y = move(z) + extra;
    return axis === 'row' ? `${addr(x, b.c0)}:${addr(y, b.c1)}` : `${addr(b.r0, x)}:${addr(b.r1, y)}`;
  };
  const about = (tab: string | null, own: boolean) => (tab ? tab.toLowerCase() === here.name.toLowerCase() : own);
  /** Ranges first, held aside as text, then the single references that remain. */
  const fix = (v: string, own: boolean, after: boolean) => {
    const kept: string[] = [], pre = v.replace(/((?:'(?:[^']|'')+'|[\p{L}_][\p{L}\p{N}_.]*)!)?\$?[A-Za-z]{1,3}\$?\d+:\$?[A-Za-z]{1,3}\$?\d+/gu, (all, tab: string | undefined) => {
      const ours = about(tab ? tab.slice(0, -1).replace(/^'|'$/g, '') : null, own), next: string | null = ours ? range(all.slice(tab?.length ?? 0).replace(/\$/g, ''), after || !own) : null;
      kept.push(ours ? (next ? `${tab ?? ''}${next}` : '#REF!') : all);
      return `"\u0002${kept.length - 1}\u0002"`;
    });
    return mapRefs(pre, (r, c, _abs, tab) => { if (!about(tab, own)) return [r, c]; const n = move(axis === 'row' ? r : c); return n < 0 ? null : axis === 'row' ? [n, c] : [r, n]; }).replace(/"\u0002(\d+)\u0002"/g, (_, i) => kept[+i]!);
  };
  return { ...d, tabs: d.tabs.map((t) => {
    const own = t.id === tabId, cells: SheetTab['cells'] = {};
    for (const a in t.cells) { const p = parseAddr(a)!, c = t.cells[a]!, n = own ? move(axis === 'row' ? p[0] : p[1]) : 0; if (own && n < 0) continue; cells[own ? (axis === 'row' ? addr(n, p[1]) : addr(p[0], n)) : a] = isFormula(c.v) ? { ...c, v: fix(c.v, own, own && (axis === 'row' ? p[0] : p[1]) >= at) } : c; }
    if (!own) return { ...t, cells };
    const cols: SheetTab['cols'] = {};
    for (const i in t.cols) { const n = axis === 'col' ? move(+i) : +i; if (n >= 0) cols[n] = t.cols[i]!; }
    return { ...t, cells, cols, charts: t.charts.map((c) => ({ ...c, labels: range(c.labels, true) ?? c.labels, series: c.series.map((x) => ({ ...x, range: range(x.range, true) })).filter((x) => x.range) as SheetChart['series'] })).filter((c) => c.series.length), rules: t.rules.map((h) => ({ ...h, range: range(h.range, true)! })).filter((h) => h.range) };
  }) };
}

export interface Change { data: FileData; title?: string; units: string[]; count: number; skipped: number }
const attr = (s: string, n: string) => s.match(new RegExp(`\\b${n}\\s*=\\s*["']([^"']*)["']`))?.[1];
/** Applies what a model wrote to the current file. Changes that point at something missing are skipped and counted. */
export function applyEdits(d: FileData, src: string, find: Resolve = safeSrc): Change {
  const out: Change = { data: d, units: [], count: 0, skipped: 0 };
  const did = (...u: string[]) => { out.count++; out.units.push(...u); };
  if (d.kind === 'doc') {
    let blocks = [...d.blocks];
    const make = (html: string, keep?: string) => splitHtml(images(html, find)).map((h, i) => ({ id: i === 0 && keep ? keep : shortId('b'), html: h.replace(/^(<[a-z][\w-]*[^>]*?)\s+(?:id|data-b)=["']b[a-z0-9]{6}["']/i, '$1') }));
    for (const m of src.matchAll(/<(replace|insert|delete|title|paper|font)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1>)/gi)) {
      const op = m[1]!.toLowerCase(), a = m[2]!, body = m[3] ?? '';
      if (op === 'title') { out.title = words(body); did(); continue; }
      if (op === 'paper' || op === 'font') continue;
      if (op === 'insert') { const after = attr(a, 'after') ?? '', i = after === 'start' ? -1 : after === 'end' || !after ? blocks.length - 1 : blocks.findIndex((b) => b.id === after); if (i === -1 && after !== 'start' && after !== 'end' && after) { out.skipped++; continue; } const add = make(body); blocks.splice(i + 1, 0, ...add); if (add.length) did(...add.map((b) => b.id)); continue; }
      const ids = (attr(a, 'id') ?? attr(a, 'ids') ?? '').split(/[\s,]+/).filter((x) => blocks.some((b) => b.id === x));
      if (!ids.length) { out.skipped++; continue; }
      const i = blocks.findIndex((b) => b.id === ids[0]), add = op === 'delete' ? [] : make(body, ids[0]);
      if (op === 'replace' && !add.length) { out.skipped++; continue; }
      blocks = blocks.filter((b) => !ids.includes(b.id)); blocks.splice(i, 0, ...add); did(...add.map((b) => b.id));
    }
    out.data = { ...d, blocks: blocks.length ? blocks : [{ id: shortId('b'), html: '<p></p>' }] };
    return out;
  }
  let now: FileData = d;
  for (const o of jsonLines(src).flat()) {
    if (!o || typeof o !== 'object') continue;
    if (o.op === 'title' || (o.op === 'rename' && o.title)) { out.title = String(o.title ?? ''); did(); continue; }
    const n: { data: FileData; units: string[] } | null = now.kind === 'deck' ? deckOp(now, o, find) : sheetOp(now as SheetData, o);
    if (!n) { out.skipped++; continue; }
    now = n.data; did(...n.units);
  }
  out.data = now;
  return out;
}
function deckOp(d: DeckData, o: any, find: Resolve): { data: DeckData; units: string[] } | null {
  const at = (id: unknown) => d.slides.findIndex((x) => x.id === id), mint = () => shortId('e'), slides = [...d.slides], i = at(o.slide ?? o.id), idea = (x: any, k: number) => layout(pictureOf(find)(x), themeOf(d), d.dir === 'rtl', k, mint);
  const edit = (f: (x: Slide) => Slide | null, units: string[]) => { if (i < 0) return null; const n = f(slides[i]!); if (!n) return null; slides[i] = n; return { data: { ...d, slides }, units }; };
  const pic = (e: any) => (e && 'src' in e ? { ...e, src: e.src ? find(String(e.src)) : undefined } : e);
  switch (o.op) {
    case 'theme': { const theme = THEMES.some((t) => t.id === o.theme) ? o.theme : d.theme, { accent: _a, ...rest } = d; return { data: { ...rest, theme, ...(/^#[0-9a-f]{6}$/i.test(o.accent ?? '') ? { accent: o.accent } : o.theme ? {} : d.accent ? { accent: d.accent } : {}) }, units: [] }; }
    case 'set': return edit((x) => { const old = x.elements.find((e) => e.id === o.id); if (!old) return null; const p = pic(o.props ?? {}); if (p.chart) p.chart = chartOf({ ...(old as any).chart, ...p.chart }); const next = cleanEl({ ...old, ...p, id: old.id, type: old.type }, mint); return next && { ...x, elements: x.elements.map((e) => (e.id === o.id ? next : e)) }; }, [String(o.id)]);
    case 'add': { const e = pic(o.element); if (e?.chart) e.chart = chartOf(e.chart); const el = cleanEl({ ...e, id: mint() }, mint); return el && edit((x) => ({ ...x, elements: [...x.elements, el] }), [el.id]); }
    case 'remove': return edit((x) => (x.elements.some((e) => e.id === o.id) ? { ...x, elements: x.elements.filter((e) => e.id !== o.id) } : null), []);
    case 'background': return edit((x) => ({ ...x, bg: color(themeOf(d), String(o.color ?? 'bg')) ? String(o.color) : 'bg' }), []);
    case 'notes': return edit((x) => ({ ...x, notes: String(o.text ?? '') }), []);
    case 'rebuild': { if (i < 0 || !o.with) return null; const n = idea(o.with, i); slides[i] = { ...n, id: slides[i]!.id, notes: n.notes ?? slides[i]!.notes }; return { data: { ...d, slides }, units: slides[i]!.elements.filter((e) => !e.deco).map((e) => e.id) }; }
    case 'insert': { const k = o.after === 'start' ? 0 : o.after === 'end' || o.after === undefined ? slides.length : at(o.after) + 1; if (!o.with && !o.slide) return null; if (k === 0 && o.after !== 'start') return null; const n = idea(o.with ?? o.slide, k); slides.splice(k, 0, n); return { data: { ...d, slides }, units: [n.id] }; }
    case 'delete': if (i < 0 || slides.length < 2) return null; slides.splice(i, 1); return { data: { ...d, slides }, units: [] };
    case 'move': { if (i < 0) return null; const [x] = slides.splice(i, 1), k = o.after === 'start' ? 0 : slides.findIndex((y) => y.id === o.after) + 1; if (!k && o.after !== 'start') return null; slides.splice(k, 0, x!); return { data: { ...d, slides }, units: [x!.id] }; }
    default: return null;
  }
}
const STYLE: Record<string, string> = { bold: 'b', italic: 'i', underline: 'u', align: 'a', background: 'bg', bg: 'bg', color: 'fg', fg: 'fg', format: 'f', wrap: 'wrap' };
function sheetOp(d: SheetData, o: any): { data: SheetData; units: string[] } | null {
  if (o.op === 'addSheet') { const t = startTab({ ...o, sheet: o.sheet ?? o.name }, d.tabs.length); (Array.isArray(o.rows) ? o.rows : []).forEach((row: unknown[], i: number) => putRow(t, i + (o.columns?.length ? 1 : 0), row)); return { data: { ...d, tabs: [...d.tabs, t] }, units: [t.id] }; }
  const old = o.sheet === undefined && d.tabs.length === 1 ? d.tabs[0] : d.tabs.find((t) => t.name.toLowerCase() === String(o.sheet ?? '').toLowerCase() || t.id === o.sheet);
  if (!old) return null;
  const t: SheetTab = { ...old, cells: { ...old.cells }, cols: { ...old.cols }, charts: [...old.charts], rules: [...old.rules] }, done = (units: string[]) => ({ data: { ...d, tabs: d.tabs.map((x) => (x.id === t.id ? t : x)) }, units: units.map((u) => `${t.id}!${u}`) });
  const row = Math.max(0, Number(o.at) - 1);
  switch (o.op) {
    case 'set': { const list = Object.keys(o.cells ?? {}).filter((a) => parseAddr(a)); if (!list.length) return null; list.forEach((a) => { const x = o.cells[a]; setCell(t, a.toUpperCase().replace(/\$/g, ''), x && typeof x === 'object' ? { v: val(x.v ?? x.value) } : { v: val(x) }); }); return done(list.map((a) => a.toUpperCase())); }
    case 'format': { const b = parseRange(String(o.range ?? '')); if (!b) return null; const u = usedBox(t), p: any = {}; for (const k in STYLE) if (k in o) p[STYLE[k]!] = k === 'format' ? fmtOf(o[k]) : k === 'align' ? ({ left: 'start', right: 'end' } as any)[o[k]] ?? o[k] : o[k]; const list = cellsIn({ ...b, r1: Math.min(b.r1, Math.max(u.rows, b.r0) + 200) }).slice(0, 20_000); list.forEach((a) => setCell(t, a, p)); return done(list); }
    case 'insertRows': { if (!(row >= 0) || !Array.isArray(o.rows)) return null; const s = shiftTab(d, t.id, 'row', row, o.rows.length), n = s.tabs.find((x) => x.id === t.id)!, like = row > 0 ? row - 1 : row + o.rows.length, units: string[] = []; o.rows.forEach((r: unknown[], i: number) => (Array.isArray(r) ? r : []).forEach((x, c) => { const a = addr(row + i, c), base = n.cells[addr(like, c)], { v: _v, ...look } = base ?? {}; setCell(n, a, { ...(like >= n.freeze ? look : {}), v: val(x) }); units.push(`${t.id}!${a}`); })); return { data: s, units }; }
    case 'deleteRows': return row >= 0 ? { data: shiftTab(d, t.id, 'row', row, -Math.max(1, Number(o.count) || 1)), units: [] } : null;
    case 'insertColumn': { const c = colIndex(String(o.at ?? '')); if (!(c >= 0)) return null; const s = shiftTab(d, t.id, 'col', c, 1), n = s.tabs.find((x) => x.id === t.id)!, units: string[] = []; n.cols[c] = { w: 120, ...(fmtOf(o.format) && { f: fmtOf(o.format)! }) }; [o.name, ...(Array.isArray(o.values) ? o.values : [])].forEach((x, r) => { if (val(x) === undefined) return; const near = n.cells[addr(r, c + 1)] ?? n.cells[addr(r, c - 1)]; setCell(n, addr(r, c), { v: val(x), ...(near?.b && { b: true }), ...(near?.bg && { bg: near.bg }) }); units.push(`${t.id}!${addr(r, c)}`); }); return { data: s, units }; }
    case 'deleteColumn': { const c = colIndex(String(o.at ?? '')); return c >= 0 ? { data: shiftTab(d, t.id, 'col', c, -1), units: [] } : null; }
    case 'column': { const c = colIndex(String(o.at ?? '')); if (!(c >= 0)) return null; t.cols[c] = { ...t.cols[c], ...(o.width && { w: Math.min(520, Math.max(48, Number(o.width))) }), ...(fmtOf(o.format) && { f: fmtOf(o.format)! }), ...(Array.isArray(o.choices) && { choices: o.choices.map(String) }) }; return done([]); }
    case 'chart': { const n = t.charts.length; if (o.id) t.charts = t.charts.filter((c) => c.id !== o.id); addChart(t, o); return t.charts.length >= n || o.id ? done([]) : null; }
    case 'removeChart': t.charts = t.charts.filter((c) => c.id !== o.id); return done([]);
    case 'highlight': addRule(t, o); return done([]);
    case 'renameSheet': { const name = String(o.name ?? '').replace(/[\\/?*[\]:]/g, ' ').slice(0, 31).trim(); return name ? { data: renameTab(d, t.id, name), units: [] } : null; }
    case 'deleteSheet': return d.tabs.length > 1 ? { data: { ...d, tabs: d.tabs.filter((x) => x.id !== t.id) }, units: [] } : null;
    default: return null;
  }
}
/** A new name for a sheet, also inside every formula that mentions it. */
export function renameTab(d: SheetData, id: string, name: string): SheetData {
  const old = d.tabs.find((t) => t.id === id)?.name;
  if (!old || !name || d.tabs.some((t) => t.id !== id && t.name.toLowerCase() === name.toLowerCase())) return d;
  const q = /^[\p{L}_][\p{L}\p{N}_]*$/u.test(name) ? name : `'${name.replace(/'/g, "''")}'`, e = old.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), re = new RegExp(`(?:'${e.replace(/'/g, "''")}'|(?<![\\p{L}\\p{N}_.'])${e})!`, 'giu');
  return { ...d, tabs: d.tabs.map((t) => ({ ...t, name: t.id === id ? name : t.name, cells: Object.fromEntries(Object.entries(t.cells).map(([a, c]) => [a, isFormula(c.v) ? { ...c, v: c.v.replace(re, () => `${q}!`) } : c])) })) };
}

/* ---------- two edits at once ---------- */
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
/** Items with ids: takes what "mine" changed since "base", and everything else from "theirs". */
function mergeList<X extends { id: string }>(base: X[], mine: X[], theirs: X[], join?: (b: X, m: X, t: X) => X): X[] {
  const B = new Map(base.map((x) => [x.id, x])), M = new Map(mine.map((x) => [x.id, x])), out: X[] = [];
  for (const t of theirs) {
    const b = B.get(t.id), m = M.get(t.id);
    if (!m) { if (!b || !same(b, t)) out.push(t); continue; } // deleted by me, unless they changed it meanwhile
    out.push(!b || same(b, m) ? t : same(b, t) ? m : join ? join(b, m, t) : m);
  }
  mine.forEach((m, i) => {
    if (out.some((x) => x.id === m.id)) return;
    const b = B.get(m.id);
    if (b && same(b, m)) return; // deleted by them
    let at = 0;
    for (let k = i - 1; k >= 0; k--) { const j = out.findIndex((x) => x.id === mine[k]!.id); if (j >= 0) { at = j + 1; break; } }
    out.splice(at, 0, m);
  });
  // My new order wins when only I moved things.
  const order = (l: X[]) => l.map((x) => x.id).filter((id) => B.has(id) && M.has(id) && out.some((x) => x.id === id)).join();
  if (order(mine) !== order(base) && order(theirs) === order(base)) { const pos = new Map(mine.map((x, i) => [x.id, i])); let last = -1; const key = new Map(out.map((x) => { last = pos.get(x.id) ?? last + 0.001; return [x.id, last]; })); out.sort((a, b) => key.get(a.id)! - key.get(b.id)!); }
  return out;
}
function mergeMap<V>(base: Record<string, V>, mine: Record<string, V>, theirs: Record<string, V>): Record<string, V> {
  const out = { ...theirs };
  for (const k of new Set([...Object.keys(base), ...Object.keys(mine)])) if (!same(base[k], mine[k])) { if (mine[k] === undefined) delete out[k]; else out[k] = mine[k]!; }
  return out;
}
export function merge(base: FileData, mine: FileData, theirs: FileData): FileData {
  if (base.kind !== mine.kind || mine.kind !== theirs.kind) return theirs;
  const top = Object.fromEntries(Object.keys(theirs).map((k) => [k, same((base as any)[k], (mine as any)[k]) ? (theirs as any)[k] : (mine as any)[k]]));
  if (mine.kind === 'doc') return { ...(top as DocData), blocks: mergeList((base as DocData).blocks, mine.blocks, (theirs as DocData).blocks) };
  if (mine.kind === 'deck') return { ...(top as DeckData), slides: mergeList((base as DeckData).slides, mine.slides, (theirs as DeckData).slides, (b, m, t) => ({ ...t, ...(same(b.bg, m.bg) ? {} : { bg: m.bg }), ...(same(b.notes, m.notes) ? {} : { notes: m.notes }), elements: mergeList(b.elements, m.elements, t.elements) })) };
  return { ...(top as SheetData), tabs: mergeList((base as SheetData).tabs, mine.tabs, (theirs as SheetData).tabs, (b, m, t) => ({ ...t, name: same(b.name, m.name) ? t.name : m.name, freeze: same(b.freeze, m.freeze) ? t.freeze : m.freeze, cols: mergeMap(b.cols, m.cols, t.cols), cells: mergeMap(b.cells, m.cells, t.cells), charts: mergeList(b.charts, m.charts, t.charts), rules: mergeList(b.rules, m.rules, t.rules) })) };
}

/** Checks the outer shape of data sent by a browser. */
export function validFile(d: any): d is FileData {
  if (!d || typeof d !== 'object') return false;
  if (d.kind === 'doc') return Array.isArray(d.blocks) && d.blocks.every((b: any) => typeof b?.id === 'string' && typeof b.html === 'string');
  if (d.kind === 'deck') return Array.isArray(d.slides) && d.slides.every((x: any) => typeof x?.id === 'string' && Array.isArray(x.elements));
  return d.kind === 'sheet' && Array.isArray(d.tabs) && d.tabs.length > 0 && d.tabs.every((t: any) => typeof t?.id === 'string' && t.cells && typeof t.cells === 'object');
}
