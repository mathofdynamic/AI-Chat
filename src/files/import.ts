import { marked } from 'marked';
import { chartOf, shortId, isRtlText, newTab, readDoc, safeSrc, words, type Cell, type DeckData, type El, type FileData, type SheetData } from '../../shared/files';
import { addr, typed } from '../../shared/formula';
import { sendPicture } from './state';

export const OFFICE = /\.(docx|xlsx|pptx|csv|tsv)$/i;
export const CAN_OPEN = '.docx,.xlsx,.pptx,.csv,.tsv,.md,.txt,.html';
/** Reads a file from the user's computer into the app's own editable form. */
export async function openFile(f: File): Promise<{ title: string; data: FileData }> {
  const ext = f.name.split('.').pop()!.toLowerCase(), title = f.name.replace(/\.\w+$/, '');
  if (f.size > 40e6) throw new Error(`${f.name} is larger than 40 MB`);
  if (/^(doc|xls|ppt)$/.test(ext)) throw new Error(`${f.name} is in the old Office format. Save it as .${ext}x first.`);
  const data = ext === 'docx' ? await docx(f) : ext === 'xlsx' ? await xlsx(f) : ext === 'pptx' ? await pptx(f) : ext === 'csv' || ext === 'tsv' ? csv(await f.text(), title) : /^(md|txt|html|htm|markdown)$/.test(ext) ? plain(await f.text(), ext) : null;
  if (!data) throw new Error(`${f.name} is not a document, spreadsheet or presentation`);
  return { title, data };
}
const plain = (s: string, ext: string): FileData => readDoc(ext.startsWith('htm') ? s : ext === 'txt' ? s.split(/\n{2,}/).map((p) => `<p>${p.trim().replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n/g, '<br>')}</p>`).join('') : (marked.parse(s, { async: false }) as string));
async function docx(f: File): Promise<FileData> {
  const m: any = await import('mammoth'), lib = m.convertToHtml ? m : m.default;
  const r = await lib.convertToHtml({ arrayBuffer: await f.arrayBuffer() }, { styleMap: ["p[style-name='Title'] => h1:fresh", "p[style-name='Subtitle'] => p:fresh", 'u => u', 'strike => s'], convertImage: lib.images.imgElement(async (i: any) => ({ src: (await sendPicture(new Blob([await i.readAsArrayBuffer()], { type: i.contentType }))) ?? '' })) });
  // Pictures inside a paragraph become blocks of their own.
  return readDoc(r.value.replace(/<p>((?:(?!<\/p>)[\s\S])*?)(<img [^>]*>)((?:(?!<\/p>)[\s\S])*?)<\/p>/g, (_: string, a: string, i: string, z: string) => `${words(a) ? `<p>${a}</p>` : ''}${i}${words(z) ? `<p>${z}</p>` : ''}`), safeSrc);
}
function csv(text: string, title: string): SheetData {
  const s = text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n'), first = s.split('\n')[0]!, sep = ['\t', ';', ','].map((c) => [c, first.split(c).length] as const).sort((a, b) => b[1] - a[1])[0]![0], t = newTab(title.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Sheet 1');
  let r = 0, c = 0, v = '', q = false;
  const put = () => { const y = typed(v); if (y !== undefined) t.cells[addr(r, c)] = typeof y === 'object' ? { v: y.v!, f: y.f } : { v: y }; v = ''; };
  for (let i = 0; i < s.length; i++) { const x = s[i]!; if (q) { if (x === '"' && s[i + 1] === '"') { v += '"'; i++; } else if (x === '"') q = false; else v += x; } else if (x === '"' && !v) q = true; else if (x === sep) { put(); c++; } else if (x === '\n') { put(); r++; c = 0; } else v += x; }
  put();
  if (r > 60_000) throw new Error('This table is too long for the app: 60,000 rows at most');
  const top = Object.keys(t.cells).filter((a) => /^[A-Z]+1$/.test(a)); if (top.length > 1 && top.every((a) => typeof t.cells[a]!.v === 'string')) { t.freeze = 1; top.forEach((a) => Object.assign(t.cells[a]!, { b: true, bg: 'soft' })); }
  return { kind: 'sheet', dir: isRtlText(s.slice(0, 5000)) ? 'rtl' : 'ltr', tabs: [t] };
}
const fromExcel = (n?: string): string | undefined => { if (!n || n === 'General') return undefined; if (n === '@') return 'text'; if (n.includes('%')) return 'percent'; if (/[ymd]/i.test(n.replace(/"[^"]*"|\[[^\]]*\]/g, ''))) return 'date'; const s = n.match(/[$€£]/)?.[0]; if (s) return `currency:${{ $: 'USD', '€': 'EUR', '£': 'GBP' }[s]}`; const u = n.match(/"\s*([^"\d]{1,12})\s*"/)?.[1]?.trim(); if (u) return `currency:${u}`; return /^#,##0$|^0$/.test(n) ? 'integer' : /0/.test(n) ? 'number' : undefined; };
async function xlsx(f: File): Promise<SheetData> {
  const X = (await import('exceljs')).default, wb = new X.Workbook(); await wb.xlsx.load(await f.arrayBuffer());
  const d: SheetData = { kind: 'sheet', dir: 'ltr', tabs: [] };
  wb.eachSheet((ws) => {
    const t = newTab(ws.name), view = ws.views?.[0] as any; if (view?.rightToLeft) d.dir = 'rtl'; t.freeze = view?.state === 'frozen' ? Math.min(6, view.ySplit ?? 0) : 0;
    ws.columns?.forEach((c, i) => { if (c?.width) t.cols[i] = { w: Math.round(Math.min(640, Math.max(40, c.width * 7.4))) }; });
    ws.eachRow({ includeEmpty: false }, (row, r) => row.eachCell({ includeEmpty: false }, (c, i) => {
      if (r > 60_000 || i > 200) return; const v: any = c.value, o: Cell = {}; if (c.isMerged && c.master.address !== c.address) return;
      if (v instanceof Date) o.v = v.toISOString().slice(0, 10); else if (v && typeof v === 'object') { const fm = c.formula; if (fm) o.v = `=${fm}`; else if (v.richText) o.v = v.richText.map((x: any) => x.text).join(''); else if (v.text !== undefined) o.v = typeof v.text === 'object' ? (v.text.richText ?? []).map((x: any) => x.text).join('') : String(v.text); else if (v.error) o.v = v.error; } else if (v !== null && v !== undefined) o.v = v;
      const nf = fromExcel(c.numFmt); if (nf) o.f = nf; if (c.font?.bold) o.b = true; if (c.font?.italic) o.i = true; const fill = (c.fill as any)?.fgColor?.argb as string | undefined; if ((c.fill as any)?.pattern === 'solid' && fill && !/^FFFFFFFF$/i.test(fill)) o.bg = 'soft'; const h = c.alignment?.horizontal; if (h === 'center') o.a = 'center'; else if (h === 'right') o.a = 'end';
      if (Object.keys(o).length) t.cells[addr(r - 1, i - 1)] = o;
    }));
    const dv = (ws as any).dataValidations?.model ?? {}; for (const a in dv) { const x = dv[a], m = a.match(/^([A-Z]+)\d+/); if (x?.type === 'list' && /^".*"$/.test(x.formulae?.[0] ?? '') && m) { const i = [...m[1]!].reduce((n, q) => n * 26 + q.charCodeAt(0) - 64, 0) - 1; t.cols[i] = { ...t.cols[i], choices: x.formulae[0].slice(1, -1).split(',') }; } }
    d.tabs.push(t);
  });
  if (!d.tabs.length) throw new Error('This workbook has no sheets');
  return d;
}

/** PowerPoint: text, pictures, plain shapes and tables with their places. Animations and effects do not come along. */
async function pptx(f: File): Promise<DeckData> {
  const { unzipSync, strFromU8 } = await import('fflate'), z = unzipSync(new Uint8Array(await f.arrayBuffer())), read = (p: string) => (z[p] ? new DOMParser().parseFromString(strFromU8(z[p]!), 'application/xml') : null), all = (n: Element | Document | null, tag: string) => [...(n?.getElementsByTagName('*') ?? [])].filter((e) => e.localName === tag), kid = (n: Element | null | undefined, tag: string) => [...(n?.children ?? [])].find((e) => e.localName === tag);
  const rel = (p: string) => { const [, dir, name] = p.match(/^(.*)\/([^/]+)$/)!, m = new Map<string, string>(); all(read(`${dir}/_rels/${name}.rels`), 'Relationship').forEach((r) => { const parts = `${dir}/${r.getAttribute('Target')}`.split('/'), out: string[] = []; for (const x of parts) if (x === '..') out.pop(); else if (x && x !== '.') out.push(x); m.set(r.getAttribute('Id')!, r.getAttribute('Target')!.startsWith('/') ? r.getAttribute('Target')!.slice(1) : out.join('/')); }); return m; };
  const pres = read('ppt/presentation.xml'), size = all(pres, 'sldSz')[0], k = 1280 / (Number(size?.getAttribute('cx')) || 12192000), ky = 720 / (Number(size?.getAttribute('cy')) || 6858000), prel = rel('ppt/presentation.xml');
  const scheme = Object.fromEntries([...(all(read(Object.keys(z).find((p) => /theme\/theme1\.xml$/.test(p)) ?? ''), 'clrScheme')[0]?.children ?? [])].map((c) => [c.localName, c.firstElementChild?.getAttribute('lastClr') ?? c.firstElementChild?.getAttribute('val') ?? '000000'])), ALIAS: Record<string, string> = { tx1: 'dk1', tx2: 'dk2', bg1: 'lt1', bg2: 'lt2' };
  const paint = (n?: Element | null) => { const s = kid(n, 'solidFill')?.firstElementChild; if (!s) return undefined; const v = s.getAttribute('val') ?? '', h = s.localName === 'srgbClr' ? v : scheme[ALIAS[v] ?? v] ?? s.getAttribute('lastClr'); return h && /^[0-9a-f]{6}$/i.test(h) ? `#${h.toLowerCase()}` : undefined; };
  const sent = new Map<string, Promise<string | undefined>>(), d: DeckData = { kind: 'deck', dir: 'ltr', theme: 'ink', slides: [] };
  const spots = (p: string) => { const m = new Map<string, Element>(); all(read(p), 'sp').forEach((s) => { const ph = all(s, 'ph')[0], x = all(s, 'xfrm')[0]; if (ph && x) for (const q of [ph.getAttribute('idx') && `i${ph.getAttribute('idx')}`, `t${ph.getAttribute('type') ?? 'body'}`]) if (q && !m.has(q)) m.set(q, x); }); return m; };
  for (const s of all(pres, 'sldId')) {
    const path = prel.get(s.getAttribute('r:id') ?? ''), x = path && read(path); if (!path || !x) continue;
    const r = rel(path), lay = [...r.values()].find((p) => /slideLayouts\//.test(p)), layout = lay ? spots(lay) : new Map<string, Element>(), mast = lay ? [...rel(lay).values()].find((p) => /slideMasters\//.test(p)) : undefined, master = mast ? spots(mast) : new Map<string, Element>(), els: El[] = [];
    const walk = async (n: Element, T: { x: number; y: number; kx: number; ky: number }) => {
      for (const e of n.children) {
        const xf = all(e.localName === 'graphicFrame' ? e : kid(e, 'spPr') ?? kid(e, 'grpSpPr') ?? null, 'xfrm')[0] ?? kid(e, 'xfrm'), ph = all(kid(e, 'nvSpPr') ?? null, 'ph')[0], kinds = ph && [ph.getAttribute('idx') && `i${ph.getAttribute('idx')}`, `t${ph.getAttribute('type') ?? 'body'}`, 'tbody'].filter(Boolean) as string[], from = xf ?? kinds?.map((q) => layout.get(q) ?? master.get(q)).find(Boolean), off = kid(from, 'off'), ext = kid(from, 'ext'), num = (q: Element | undefined, a: string) => Number(q?.getAttribute(a)) || 0;
        const box = { id: shortId('e'), x: Math.round(T.x + num(off, 'x') * T.kx), y: Math.round(T.y + num(off, 'y') * T.ky), w: Math.round(num(ext, 'cx') * T.kx) || 400, h: Math.round(num(ext, 'cy') * T.ky) };
        if (e.localName === 'grpSp') { const c0 = kid(from, 'chOff'), c1 = kid(from, 'chExt'), gx = num(c1, 'cx') ? num(ext, 'cx') / num(c1, 'cx') : 1, gy = num(c1, 'cy') ? num(ext, 'cy') / num(c1, 'cy') : 1; await walk(e, { x: box.x - num(c0, 'x') * T.kx * gx, y: box.y - num(c0, 'y') * T.ky * gy, kx: T.kx * gx, ky: T.ky * gy }); continue; }
        if (e.localName === 'pic') { const id = all(e, 'blip')[0]?.getAttribute('r:embed'), p = id ? r.get(id) : undefined; if (p && z[p]) { const type = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', svg: 'image/svg+xml', webp: 'image/webp', bmp: 'image/bmp' }[p.split('.').pop()!.toLowerCase()]; if (type) { const src = await (sent.get(p) ?? sent.set(p, sendPicture(new Blob([z[p] as BlobPart], { type }))).get(p)!); els.push({ ...box, type: 'image', fit: 'cover', ...(src && { src }), alt: all(e, 'cNvPr')[0]?.getAttribute('descr') ?? '' }); } } continue; }
        if (e.localName === 'graphicFrame') { const rows = all(e, 'tr').map((q) => all(q, 'tc').map((c) => all(c, 't').map((y) => y.textContent).join(''))); if (rows.length) els.push({ ...box, h: box.h || rows.length * 40, type: 'table', columns: rows[0]!, rows: rows.slice(1), size: 16 });
          const cp = r.get(all(e, 'chart')[0]?.getAttribute('r:id') ?? ''), cx = cp ? read(cp) : null, plot = cx && [...(all(cx, 'plotArea')[0]?.children ?? [])].find((q) => /Chart$/.test(q.localName));
          if (plot) { const pts = (n?: Element) => all(n ?? null, 'pt').sort((a, b) => Number(a.getAttribute('idx')) - Number(b.getAttribute('idx'))).map((q) => all(q, 'v')[0]?.textContent ?? ''), ser = [...plot.children].filter((q) => q.localName === 'ser'), bar = all(plot, 'barDir')[0]?.getAttribute('val') === 'bar', stack = /tacked/.test(all(plot, 'grouping')[0]?.getAttribute('val') ?? ''), spec = chartOf({ type: ({ lineChart: 'line', areaChart: 'area', pieChart: 'pie', doughnutChart: 'donut' } as Record<string, string>)[plot.localName] ?? (bar ? 'bar' : stack ? 'stacked' : 'column'), title: all(all(cx, 'title')[0] ?? null, 't').map((q) => q.textContent).join(''), labels: pts(kid(ser[0], 'cat')), series: ser.map((q) => ({ name: all(kid(q, 'tx') ?? null, 'v')[0]?.textContent ?? '', values: pts(kid(q, 'val')).map(Number) })) }); if (spec) els.push({ ...box, type: 'chart', chart: spec }); }
          continue; }
        if (e.localName !== 'sp' && e.localName !== 'cxnSp') continue;
        const sp = kid(e, 'spPr'), geo = all(sp ?? null, 'prstGeom')[0]?.getAttribute('prst') ?? 'rect', fill = paint(sp), ln = kid(sp, 'ln'), stroke = paint(ln), body = kid(e, 'txBody'), type = ph?.getAttribute('type') ?? '', isTitle = /title/i.test(type), paras = body ? all(body, 'p') : [];
        if (/^(dt|ftr|sldNum)$/.test(type)) continue;
        if (geo === 'line' || e.localName === 'cxnSp' || /Connector/.test(geo)) { els.push({ ...box, type: 'shape', shape: all(ln ?? null, 'tailEnd').length ? 'arrow' : 'line', stroke: stroke ?? 'ink', sw: Math.max(1, Math.round((Number(ln?.getAttribute('w')) || 12700) / 9525)) }); continue; }
        if (fill || stroke) els.push({ ...box, type: 'shape', shape: geo === 'ellipse' ? 'ellipse' : geo === 'roundRect' ? 'round' : 'rect', ...(fill && { fill }), ...(stroke && { stroke, sw: Math.max(1, Math.round((Number(ln?.getAttribute('w')) || 12700) / 9525)) }) });
        const text = paras.map((p) => { const pp = kid(p, 'pPr'), t = [...p.children].map((q) => { if (q.localName === 'br') return '\n'; if (q.localName !== 'r' && q.localName !== 'fld') return ''; const v = kid(q, 't')?.textContent ?? '', rp = kid(q, 'rPr'); return v.trim() && rp?.getAttribute('b') === '1' && !isTitle && paras.length > 1 ? `**${v.trim()}**${/\s$/.test(v) ? ' ' : ''}` : v; }).join(''); const dot = kid(pp, 'buChar') || kid(pp, 'buAutoNum') || (ph && !isTitle && !/subTitle/.test(type) && !kid(pp, 'buNone')); return dot && t.trim() ? `- ${t}` : t; }).join('\n').trim();
        if (!text) continue;
        const rp = all(body!, 'rPr')[0] ?? all(body!, 'endParaRPr')[0], sz = Number(rp?.getAttribute('sz')) || (isTitle ? 3600 : /subTitle/.test(type) ? 2200 : 1800), al = all(body!, 'pPr')[0]?.getAttribute('algn'), an = all(body!, 'bodyPr')[0]?.getAttribute('anchor'), rtl = all(body!, 'pPr')[0]?.getAttribute('rtl') === '1' || isRtlText(text);
        els.push({ ...box, h: box.h || 60, type: 'text', text, size: Math.round((sz / 100) * (4 / 3)), color: paint(rp) ?? 'ink', ...(isTitle && { font: 'head', weight: 600 }), ...(rp?.getAttribute('b') === '1' && { weight: 650 }), align: al === 'ctr' ? 'center' : (al === 'r') !== rtl ? 'end' : 'start', valign: an === 'ctr' ? 'middle' : an === 'b' ? 'bottom' : 'top', lh: 1.2 });
      }
    };
    const tree = all(x, 'spTree')[0]; if (tree) await walk(tree, { x: 0, y: 0, kx: k, ky });
    const noteP = [...r.values()].find((p) => /notesSlides\//.test(p)), notes = noteP ? all(read(noteP), 'sp').filter((q) => all(q, 'ph')[0]?.getAttribute('type') === 'body').flatMap((q) => all(q, 'p').map((p) => all(p, 't').map((t) => t.textContent).join(''))).join('\n').trim() : '';
    d.slides.push({ id: shortId('e'), layout: 'free', bg: paint(all(x, 'bgPr')[0]) ?? 'bg', elements: els, ...(notes && { notes }) });
  }
  if (!d.slides.length) throw new Error('This presentation has no slides that can be read');
  if (isRtlText(d.slides.flatMap((s) => s.elements.map((e) => (e.type === 'text' ? e.text : ''))).join(' '))) d.dir = 'rtl';
  return d;
}
