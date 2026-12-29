import { describe, expect, it } from 'vitest';
import { fitSize, LAYOUTS, layout, textHeight, THEMES } from '../shared/deck';
import { applyEdits, emptyFile, hasContent, jsonLines, merge, plainText, readDeck, readDoc, readSheet, renameTab, shiftTab, splitHtml, toText, type DeckData, type DocData, type SheetData } from '../shared/files';
import { Calc, colIndex, colName, mapRefs, shifted, show, toSerial, typed } from '../shared/formula';
import { segments } from '../src/lib/segments';

const sheet = (cells: Record<string, unknown>, more: Record<string, Record<string, unknown>> = {}): SheetData => ({ kind: 'sheet', dir: 'ltr', tabs: [{ id: 't1', name: 'Main', cells }, ...Object.entries(more).map(([name, c], i) => ({ id: `x${i}`, name, cells: c }))].map((t) => ({ ...t, cols: {}, freeze: 1, charts: [], rules: [], cells: Object.fromEntries(Object.entries(t.cells).map(([k, v]) => [k, { v: v as any }])) })) });
const f = (formula: string, cells: Record<string, unknown> = {}, more = {}) => { const d = sheet({ ...cells, Z99: formula }, more), v = new Calc(d).value(d.tabs[0]!, 'Z99'); return v !== null && typeof v === 'object' ? String(v) : v; };

describe('formulas', () => {
  const c = { A1: 2, A2: 3, A3: 'x', A4: 5, B1: 'food', B2: 'rent', B3: 'food', B4: 'Food', C1: 10, C2: 20, C3: 30, C4: 40, D1: '2025-01-31', D2: '2025-03-01' };
  it.each<[string, unknown]>([
    ['=1+2*3', 7], ['=(1+2)*3', 9], ['=-2^2', 4], ['=2^3^2', 64], ['=10%*50', 5], ['=7-2-1', 4], ['="a"&"b"&1', 'ab1'], ['=1=1', true], ['=A1<A2', true], ['=1/0', '#DIV/0!'],
    ['=SUM(A1:A4)', 10], ['=AVERAGE(A1:A4)', 10 / 3], ['=SUM(A1,A2,5)', 10], ['=COUNT(A1:A4)', 3], ['=COUNTA(A1:A5)', 4], ['=MIN(C1:C4)&"-"&MAX(C1:C4)', '10-40'], ['=SUM(C:C)', 100],
    ['=SUMIF(B1:B4,"food",C1:C4)', 80], ['=SUMIFS(C1:C4,B1:B4,"food",C1:C4,">10")', 70], ['=COUNTIF(C1:C4,">=20")', 3], ['=COUNTIF(B1:B4,"*o*")', 3], ['=AVERAGEIF(B1:B4,"food",C1:C4)', 80 / 3],
    ['=IF(A1>1,"yes","no")', 'yes'], ['=IFERROR(1/0,"none")', 'none'], ['=IF(FALSE,1/0,4)', 4], ['=AND(A1=2,A2=3)', true], ['=OR(A1=9,A2=9)', false], ['=ROUND(2.345,2)', 2.35], ['=ROUND(-1.5,0)', -2], ['=MOD(-1,3)', 2],
    ['=VLOOKUP("rent",B1:C4,2,FALSE)', 20], ['=INDEX(C1:C4,MATCH("rent",B1:B4,0))', 20], ['=XLOOKUP("none",B1:B4,C1:C4,"?")', '?'], ['=SUMPRODUCT(C1:C2,A1:A2)', 80], ['=SUMPRODUCT((B1:B4="food")*C1:C4)', 80],
    ['=D2-D1', 29], ['=YEAR(D1)', 2025], ['=DATE(2025,3,1)=D2', true], ['=TEXT(1234.5,"#,##0.00")', '1,234.50'], ['=TEXT(D2,"mmm yyyy")', 'Mar 2025'], ['=PMT(0.05/12,12,-1000)', 85.607], ['=MEDIAN(C1:C4)', 25], ['=Other!A1*2', 14], ["='My data'!A1+1", 9],
    ['=NOPE(1)', '#NAME?'], ['=A3+1', '#VALUE!'], ['=SUM(', '#ERROR!'], ['=Z99', '#CYCLE!'], ['=SUM(A1;A2)', 5], ['=CONCATENATE("سود: ",A1)', 'سود: 2'],
  ])('%s', (s, want) => { const got = f(s, c, { Other: { A1: 7 }, 'My data': { A1: 8 } }); typeof want === 'number' ? expect(got).toBeCloseTo(want, 3) : expect(got).toBe(want); });
  it('finds circles of two cells', () => { const d = sheet({ A1: '=B1', B1: '=A1+1' }); expect(String(new Calc(d).value(d.tabs[0]!, 'A1'))).toBe('#CYCLE!'); });
  it('names columns', () => { for (const [n, i] of [['A', 0], ['Z', 25], ['AA', 26], ['ZZ', 701], ['AAA', 702]] as const) { expect(colName(i)).toBe(n); expect(colIndex(n)).toBe(i); } });
  it('moves references when copied', () => { expect(shifted('=A1+$B$2+C$3', 1, 1)).toBe('=B2+$B$2+D$3'); expect(shifted('=SUM(A1:A3)&"A1"', 0, 2)).toBe('=SUM(C1:C3)&"A1"'); expect(shifted('=A1', -1, 0)).toBe('=#REF!'); expect(mapRefs('=LOG10(A1)', (r, x) => [r + 1, x])).toBe('=LOG10(A2)'); });
  it('reads what people type', () => { expect(typed('1,200')).toBe(1200); expect(typed('12%')).toEqual({ v: 0.12, f: 'percent' }); expect(typed('$5')).toEqual({ v: 5, f: 'currency:USD' }); expect(typed('007')).toBe('007'); expect(typed('۱۲۵')).toBe(125); expect(typed('2025-02-01')).toEqual({ v: '2025-02-01', f: 'date' }); expect(typed('hello ')).toBe('hello '); });
  it('shows formats', () => { expect(show(1234.5, 'currency:USD')).toBe('$1,234.50'); expect(show(-1200, 'currency:تومان')).toBe('-1,200 تومان'); expect(show(0.125, 'percent')).toBe('12.5%'); expect(show(toSerial('2025-02-01'), 'date')).toBe('1 Feb 2025'); });
});

describe('reading a draft', () => {
  it('splits HTML into blocks, also when cut off', () => {
    expect(splitHtml('<h1>Hi</h1>\n<p>One <b>two</b></p> loose <ul><li>a<ul><li>b</li></ul></li></ul><hr>')).toEqual(['<h1>Hi</h1>', '<p>One <b>two</b></p>', '<p>loose</p>', '<ul><li>a<ul><li>b</li></ul></li></ul>', '<hr>']);
    expect(splitHtml('<div><h1>A</h1><p>half <b>of')).toEqual(['<h1>A</h1>', '<p>half <b>of']);
    expect(splitHtml('<p>a</p><script>alert(1)</script><p>b</p><scr')).toEqual(['<p>a</p>', '<p>b</p>']);
  });
  it('accepts Markdown, charts and only safe pictures', () => {
    expect(readDoc('# Title\n\nText **bold**\n\n| a | b |\n|---|---|\n| 1 | 2 |').blocks.map((b) => b.html.slice(0, 4))).toEqual(['<h1>', '<p>T', '<tab']);
    const d = readDoc('<p>x</p><chart>{"type":"bar","labels":["a"],"series":[{"name":"n","values":[1]}]}</chart><img src="https://evil.test/a.png" alt="team"><img src="image:1">', (s) => (s === 'image:1' ? '/api/uploads/abcdefghijklmnop' : undefined));
    expect(d.blocks[1]!.html).toContain('data-chart'); expect(d.blocks[2]!.html).not.toContain('evil'); expect(d.blocks[3]!.html).toContain('/api/uploads/abcdefghijklmnop');
  });
  it('reads JSON lines with mistakes in them', () => { expect(jsonLines('{"a":1}\nnoise\n{"b":\n 2}\n{"c":3,}\n{"d":')).toEqual([{ a: 1 }, { b: 2 }, { c: 3 }]); });
  it('recovers after a broken line', () => { expect(jsonLines('{"layout":"a"}\n{"layout":"b" "x"}\n{"layout":"c"}\n{"layout":"d"}').map((x) => x.layout)).toEqual(['a', 'c', 'd']); });
  it('reads a spreadsheet', () => {
    const d = readSheet('{"sheet":"Budget","columns":[{"name":"Item","width":20},{"name":"Cost","format":"currency:USD"},{"name":"Paid","choices":["Yes","No"]}]}\n["Rent",1200,"Yes"]\n["Food",300,"No"]\n{"row":["Total","=SUM(B2:B3)"],"style":"total"}\n{"chart":"donut","title":"Split","labels":"A2:A3","series":[{"name":"Cost","range":"B2:B3"}]}\n{"highlight":{"range":"B2:B3","if":">1000","tone":"warn"}}'), t = d.tabs[0]!;
    expect(new Calc(d).value(t, 'B4')).toBe(1500); expect(t.cols[1]!.f).toBe('currency:USD'); expect(t.cols[2]!.choices).toEqual(['Yes', 'No']); expect(t.charts).toHaveLength(1); expect(t.rules[0]).toMatchObject({ test: '>', value: 1000 }); expect(t.freeze).toBe(1);
  });
  const P = [{ title: 'First point', text: 'Some words that explain it well.', icon: 'leaf', value: '42%' }, { title: 'Second', text: 'More words.', value: '2024' }, { title: 'Third', text: 'And more words here.', value: '3x' }];
  it.each(THEMES.flatMap((t) => LAYOUTS.map((l) => [t.id, l] as const)))('%s / %s stays on the slide, both directions', (id, l) => {
    for (const rtl of [false, true]) {
      const s = layout({ layout: l, kicker: 'Part one', title: 'A title that says something useful', subtitle: 'With a line below it', text: 'Body text', points: P, quote: 'Words worth keeping', by: 'Someone', chart: { type: 'column', labels: ['a', 'b'], series: [{ name: 'x', values: [1, 2] }] }, table: { columns: ['a', 'b'], rows: [['1', '2']] }, ...(l === 'free' && { elements: [{ type: 'text', text: 'Own', x: 100, y: 300, w: 200, h: 40 }] }) }, THEMES.find((t) => t.id === id)!, rtl, 1, () => Math.random().toString(36).slice(2));
      // The serif headlines were measured in the browser at 0.80 to 0.85 of the usual width.
      const own = s.elements.filter((e) => !e.deco), tall = (e: any) => textHeight(e.text, e.size, e.w, e.lh, e.font === 'head' && (id === 'paper' ? 0.88 : true));
      expect(own.length).toBeGreaterThan(0);
      for (const e of own) { expect(e.x, JSON.stringify(e)).toBeGreaterThanOrEqual(-1); expect(e.y).toBeGreaterThanOrEqual(-1); expect(e.x + e.w, JSON.stringify(e)).toBeLessThanOrEqual(1281); expect(e.y + (e.type === 'text' ? tall(e) : e.h), JSON.stringify(e)).toBeLessThanOrEqual(722); }
      const texts = own.filter((e) => e.type === 'text') as any[];
      for (const a of texts) for (const b of texts) if (a.id < b.id && a.x < b.x + b.w && b.x < a.x + a.w) { const ah = tall(a), bh = tall(b); if (a.valign === 'top' && b.valign === 'top') expect(Math.min(a.y + ah, b.y + bh) - Math.max(a.y, b.y), `${l}: "${a.text}" over "${b.text}"`).toBeLessThanOrEqual(4); }
    }
  });
  it('fits long words and long text', () => { expect(fitSize('Internationalisation', 200, 300, 60, 10)).toBeLessThan(25); expect(textHeight('word '.repeat(80), fitSize('word '.repeat(80), 400, 200, 40, 10), 400)).toBeLessThanOrEqual(200); });
  it('reads a deck in either direction', () => { const d = readDeck('{"theme":"night","accent":"#ff0066"}\n{"layout":"title","title":"گزارش فروش پاییز"}\n{"layout":"bullets","title":"نتیجه‌ها","points":["رشد فروش","مشتری تازه"]}'); expect(d).toMatchObject({ theme: 'night', accent: '#ff0066', dir: 'rtl' }); expect(d.slides).toHaveLength(2); expect(plainText(d)).toContain('رشد فروش'); });
  it('knows an empty draft', () => { expect(hasContent(readDeck('sorry'))).toBe(false); expect(hasContent(readSheet(''))).toBe(false); expect(hasContent(readDoc(''))).toBe(false); });
});

describe('changes', () => {
  const doc: DocData = { ...(emptyFile('doc') as DocData), blocks: ['a', 'b', 'c'].map((x) => ({ id: `b${x}`, html: `<p>${x}</p>` })) };
  it('edits a document by block', () => {
    const r = applyEdits(doc, '<replace id="bb"><h2 id="bbbbbbb">New</h2><p>More</p></replace>\n<insert after="start"><p>Top</p></insert>\n<delete id="bc"/>\n<replace id="nope"><p>x</p></replace><title>Better &amp; new</title>'), d = r.data as DocData;
    expect(d.blocks.map((b) => b.html)).toEqual(['<p>Top</p>', '<p>a</p>', '<h2>New</h2>', '<p>More</p>']); expect(d.blocks[2]!.id).toBe('bb'); expect(r).toMatchObject({ title: 'Better & new', count: 4, skipped: 1 });
  });
  it('edits a deck by element', () => {
    const d = readDeck('{"layout":"title","title":"One"}\n{"layout":"bullets","title":"Two","points":["x"]}'), s = d.slides[0]!, e = s.elements.find((x) => x.type === 'text')!;
    const r = applyEdits(d, `{"op":"set","slide":"${s.id}","id":"${e.id}","props":{"text":"Uno","size":60}}\n{"op":"insert","after":"${s.id}","with":{"layout":"quote","quote":"Hey"}}\n{"op":"theme","theme":"volt"}\n{"op":"move","slide":"${d.slides[1]!.id}","after":"start"}\n{"op":"delete","slide":"zzz"}`), n = r.data as DeckData;
    expect(n.slides.map((x) => x.layout)).toEqual(['bullets', 'title', 'quote']); expect(n.slides[1]!.elements.find((x) => x.id === e.id)).toMatchObject({ text: 'Uno', size: 60, type: 'text' }); expect(n.theme).toBe('volt'); expect(r.skipped).toBe(1); expect(d.slides[0]!.elements).toContain(e);
  });
  it('edits a sheet and keeps formulas right', () => {
    const d = readSheet('{"sheet":"S","columns":["Item",{"name":"Cost","format":"number"}]}\n["a",1]\n["b",2]\n{"row":["Total","=SUM(B2:B3)"],"style":"total"}');
    const r = applyEdits(d, '{"op":"insertRows","sheet":"S","at":4,"rows":[["c",10]]}\n{"op":"set","sheet":"S","cells":{"B2":5}}\n{"op":"format","sheet":"S","range":"A2:A4","bold":true}').data as SheetData, t = r.tabs[0]!;
    expect(t.cells.B5!.v).toBe('=SUM(B2:B4)'); expect(new Calc(r).value(t, 'B5')).toBe(17); expect(t.cells.A3!.b).toBe(true); expect(d.tabs[0]!.cells.B2!.v).toBe(1);
  });
  it('moves references when rows and columns come and go', () => {
    const d = sheet({ A1: 1, A2: 2, A3: 3, B1: '=SUM(A1:A3)', C1: '=A3*2', D1: '=Main!A2' }, { Two: { A1: '=SUM(Main!A1:A3)', A2: '=A3' } });
    const del = shiftTab(d, 't1', 'row', 1, -1); expect(del.tabs[0]!.cells.B1!.v).toBe('=SUM(A1:A2)'); expect(del.tabs[0]!.cells.C1!.v).toBe('=A2*2'); expect(del.tabs[0]!.cells.D1!.v).toBe('=#REF!'); expect(del.tabs[1]!.cells.A1!.v).toBe('=SUM(Main!A1:A2)'); expect(del.tabs[1]!.cells.A2!.v).toBe('=A3');
    const add = shiftTab(d, 't1', 'col', 0, 1); expect(add.tabs[0]!.cells.C1!.v).toBe('=SUM(B1:B3)'); expect(add.tabs[1]!.cells.A1!.v).toBe('=SUM(Main!B1:B3)');
    expect(renameTab(d, 't1', 'My data').tabs[1]!.cells.A1!.v).toBe("=SUM('My data'!A1:A3)");
  });
  it('shows the model ids, formulas and results', () => { expect(toText(doc)).toContain('[bb] <p>b</p>'); const d = sheet({ A1: 2, A2: '=A1*2' }), k = new Calc(d); expect(toText(d, 9999, (t, a) => String(k.value(t, a)))).toContain('A2="=A1*2" → 4'); });
});

describe('two edits at once', () => {
  const doc = (...x: [string, string][]): DocData => ({ ...(emptyFile('doc') as DocData), blocks: x.map(([id, html]) => ({ id, html })) }), ids = (d: any) => d.blocks.map((b: any) => `${b.id}${b.html}`).join(' ');
  const base = doc(['1', 'a'], ['2', 'b'], ['3', 'c']);
  it('keeps both people\'s work', () => {
    expect(ids(merge(base, doc(['1', 'A'], ['2', 'b'], ['3', 'c'], ['4', 'mine']), doc(['0', 'top'], ['1', 'a'], ['2', 'B'], ['3', 'c'])))).toBe('0top 1A 2B 3c 4mine');
    expect(ids(merge(base, doc(['1', 'a'], ['3', 'c']), doc(['1', 'a'], ['2', 'b'], ['3', 'C'])))).toBe('1a 3C');
    expect(ids(merge(base, doc(['3', 'c'], ['1', 'a'], ['2', 'b']), doc(['1', 'a'], ['2', 'B'], ['3', 'c'])))).toBe('3c 1a 2B');
    expect(ids(merge(base, base, doc(['1', 'a'])))).toBe('1a');
  });
  it('merges cells', () => { const b = sheet({ A1: 1, A2: 2 }), m = sheet({ A1: 9, A2: 2 }), t = sheet({ A1: 1, A2: 8, A3: 3 }), r = merge(b, m, t) as SheetData; expect(Object.fromEntries(Object.entries(r.tabs[0]!.cells).map(([k, c]) => [k, c.v]))).toEqual({ A1: 9, A2: 8, A3: 3 }); });
  it('merges elements of the same slide', () => { const b = readDeck('{"layout":"bullets","title":"T","points":["x","y"]}'), [e1, e2] = b.slides[0]!.elements.filter((e) => e.type === 'text'), put = (id: string, text: string) => ({ ...b, slides: b.slides.map((s) => ({ ...s, elements: s.elements.map((e) => (e.id === id ? { ...e, text } : e)) })) }) as DeckData, r = merge(b, put(e1!.id, 'mine'), put(e2!.id, 'theirs')); expect(plainText(r)).toContain('mine'); expect(plainText(r)).toContain('theirs'); });
});
describe('files inside an answer', () => {
  const q = '```';
  it('are found, also while being written', () => {
    const s = segments(`Here it is.\n\n${q}presentation title="Pitch"\n{"layout":"title","title":"A"}\n${q}\nDone.\n${q}edit file="abc"\n<title>x</title>\n${q}\n${q}suggest\n{"kind":"doc"}\n${q}`, false);
    expect(s.map((x) => x.type)).toEqual(['text', 'file', 'text', 'edit', 'suggest']); expect(s[1]).toMatchObject({ title: 'Pitch', kind: 'deck', index: 0 }); expect(s[3]).toMatchObject({ file: 'abc', index: 1 });
    expect(segments(`${q}document title="Plan"\n<h1>A`, true)[0]).toMatchObject({ type: 'file', kind: 'doc', open: true });
  });
});
