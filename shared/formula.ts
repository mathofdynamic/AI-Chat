/** Spreadsheet formulas: a small parser and evaluator. The long list of functions comes from Formula.js. */
import * as formulajs from '@formulajs/formulajs';
import type { Cell, SheetData, SheetTab } from './files';

export class CellError { constructor(public code: string) {} toString() { return this.code; } }
export type Value = number | string | boolean | null | CellError;
type Grid = Value[][];
const F = formulajs as unknown as Record<string, any>;
const err = (c: string) => new CellError(c);

/* ---------- addresses ---------- */
export const colName = (i: number) => { let s = ''; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
export const colIndex = (s: string) => [...s.toUpperCase()].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
export const addr = (r: number, c: number) => `${colName(c)}${r + 1}`;
export const parseAddr = (a: string): [number, number] | null => { const m = a.replace(/\$/g, '').match(/^([A-Za-z]{1,3})(\d{1,6})$/); return m ? [Number(m[2]) - 1, colIndex(m[1]!)] : null; };
export interface Box { r0: number; c0: number; r1: number; c1: number }
/** "B2:D9" or "B2" as numbers, corners in order. */
export function parseRange(s: string): Box | null {
  const [a, b] = s.replace(/^.*!/, '').split(':'), p = parseAddr(a ?? ''), q = b ? parseAddr(b) : p;
  return p && q ? { r0: Math.min(p[0], q[0]), c0: Math.min(p[1], q[1]), r1: Math.max(p[0], q[0]), c1: Math.max(p[1], q[1]) } : null;
}
export const rangeName = (b: Box) => (b.r0 === b.r1 && b.c0 === b.c1 ? addr(b.r0, b.c0) : `${addr(b.r0, b.c0)}:${addr(b.r1, b.c1)}`);
export const cellsIn = (b: Box) => { const out: string[] = []; for (let r = b.r0; r <= b.r1; r++) for (let c = b.c0; c <= b.c1; c++) out.push(addr(r, c)); return out; };
export function usedBox(t: SheetTab): { rows: number; cols: number } {
  let rows = 0, cols = 0;
  for (const k in t.cells) { if (t.cells[k]!.v === undefined || t.cells[k]!.v === '') continue; const p = parseAddr(k); if (p) { rows = Math.max(rows, p[0] + 1); cols = Math.max(cols, p[1] + 1); } }
  return { rows, cols };
}

/* ---------- dates are days since 1899-12-30, as in Excel ---------- */
const EPOCH = Date.UTC(1899, 11, 30);
export const ISO = /^\d{4}-\d{2}-\d{2}$/;
export const toSerial = (iso: string) => Math.round((Date.parse(`${iso}T00:00:00Z`) - EPOCH) / 86400000);
export const fromSerial = (n: number) => { const d = new Date(EPOCH + Math.round(n) * 86400000); return Number.isNaN(+d) ? '' : d.toISOString().slice(0, 10); };

/* ---------- reading ---------- */
type Tok = { t: 'num' | 'str' | 'ref' | 'id' | 'op' | 'err'; v: string };
const LEX = /\s+|(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+)|"((?:[^"]|"")*)"|(#[A-Z/0!?]+)|((?:'(?:[^']|'')+'|[\p{L}_][\p{L}\p{N}_.]*)!)?(\$?[A-Za-z]{1,3}\$?\d+(?::\$?[A-Za-z]{1,3}\$?\d+)?|\$?[A-Za-z]{1,3}:\$?[A-Za-z]{1,3})(?![\p{L}\p{N}_(.])|([\p{L}_][\p{L}\p{N}_.]*)|(<>|<=|>=|[-+*/^&=<>%(),;{}])/uy;
function lex(src: string): Tok[] {
  const out: Tok[] = [];
  LEX.lastIndex = 0;
  while (LEX.lastIndex < src.length) {
    const m = LEX.exec(src);
    if (!m) throw err('#ERROR!');
    if (m[1] !== undefined) out.push({ t: 'num', v: m[1] });
    else if (m[2] !== undefined) out.push({ t: 'str', v: m[2].replace(/""/g, '"') });
    else if (m[3]) out.push({ t: 'err', v: m[3] });
    else if (m[5]) out.push({ t: 'ref', v: (m[4] ?? '') + m[5] });
    else if (m[6]) out.push({ t: 'id', v: m[6] });
    else if (m[7]) out.push({ t: 'op', v: m[7] });
  }
  return out;
}
type Node = { k: 'val'; v: Value } | { k: 'ref'; tab?: string; ref: string } | { k: 'bin'; op: string; a: Node; b: Node } | { k: 'neg' | 'pct'; a: Node } | { k: 'fn'; name: string; args: Node[] };
const LEVEL: Record<string, number> = { '=': 1, '<>': 1, '<': 1, '>': 1, '<=': 1, '>=': 1, '&': 2, '+': 3, '-': 3, '*': 4, '/': 4, '^': 6 };
function parse(src: string): Node {
  const toks = lex(src);
  let i = 0;
  const is = (v: string) => toks[i]?.t === 'op' && toks[i]!.v === v;
  const expr = (min: number): Node => {
    let a = unary();
    for (;;) {
      if (is('%')) { i++; a = { k: 'pct', a }; continue; }
      const t = toks[i], l = t?.t === 'op' ? LEVEL[t.v] : undefined;
      if (!l || l < min) return a;
      i++;
      a = { k: 'bin', op: t!.v, a, b: expr(l + 1) };
    }
  };
  const unary = (): Node => { if (is('-')) { i++; return { k: 'neg', a: unary() }; } if (is('+')) { i++; return unary(); } return atom(); };
  const atom = (): Node => {
    const t = toks[i++];
    if (!t) throw err('#ERROR!');
    if (t.t === 'num') return { k: 'val', v: Number(t.v) };
    if (t.t === 'str') return { k: 'val', v: t.v };
    if (t.t === 'err') return { k: 'val', v: err(t.v) };
    if (t.t === 'ref') { const at = t.v.lastIndexOf('!'); return { k: 'ref', ref: t.v.slice(at + 1).replace(/\$/g, '').toUpperCase(), ...(at > 0 && { tab: t.v.slice(0, at).replace(/^'|'$/g, '').replace(/''/g, "'") }) }; }
    if (t.t === 'id') {
      const name = t.v.toUpperCase();
      if (!is('(')) { if (name === 'TRUE' || name === 'FALSE') return { k: 'val', v: name === 'TRUE' }; throw err('#NAME?'); }
      i++;
      const args: Node[] = [];
      while (!is(')')) {
        if (is(',') || is(';')) { args.push({ k: 'val', v: null }); i++; continue; }
        args.push(expr(1));
        if (is(',') || is(';')) { i++; if (is(')')) args.push({ k: 'val', v: null }); } else if (!is(')')) throw err('#ERROR!');
      }
      i++;
      return { k: 'fn', name, args };
    }
    if (t.v === '(') { const a = expr(1); if (!is(')')) throw err('#ERROR!'); i++; return a; }
    throw err('#ERROR!');
  };
  const out = expr(1);
  if (i < toks.length) throw err('#ERROR!');
  return out;
}

/* ---------- working out ---------- */
const flat = (v: Value | Grid): Value[] => (Array.isArray(v) ? v.flat() : [v]);
const first = (v: Value | Grid): Value => (Array.isArray(v) ? v[0]?.[0] ?? null : v);
const isErr = (v: unknown): v is CellError => v instanceof CellError;
function toNum(v: Value): number {
  if (isErr(v)) throw v;
  if (v === null || v === '') return 0;
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return +v;
  if (ISO.test(v)) return toSerial(v);
  const n = Number(v.replace(/,/g, ''));
  if (Number.isNaN(n)) throw err('#VALUE!');
  return n;
}
const rank = (v: Value) => (typeof v === 'boolean' ? 2 : typeof v === 'string' ? 1 : 0);
function compare(a: Value, b: Value): number {
  if (isErr(a)) throw a; if (isErr(b)) throw b;
  if (a === null) a = typeof b === 'string' ? '' : 0; if (b === null) b = typeof a === 'string' ? '' : 0;
  if (rank(a) !== rank(b)) return rank(a) - rank(b);
  if (typeof a === 'string') return a.toLowerCase().localeCompare(String(b).toLowerCase());
  return Number(a) - Number(b);
}
const asText = (v: Value) => (v === null ? '' : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : typeof v === 'number' ? String(Number(v.toPrecision(15))) : String(v));
/** Turns a criterion such as ">=10", "<>done" or "a*" into a test. */
function criterion(c: Value): (v: Value) => boolean {
  if (typeof c !== 'string') return (v) => v !== null && compare(v, c) === 0;
  const m = c.match(/^(<>|<=|>=|=|<|>)?(.*)$/s)!, op = m[1] ?? '=', raw = m[2]!, n = raw.trim() !== '' && !Number.isNaN(Number(raw)) ? Number(raw) : ISO.test(raw) ? toSerial(raw) : null;
  if (op === '=' || op === '<>') {
    const re = new RegExp(`^${raw.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/~([*?])/g, '\\$1').replace(/(?<!\\)\*/g, '.*').replace(/(?<!\\)\?/g, '.')}$`, 'is');
    const same = (v: Value) => (n !== null ? v === n || (typeof v === 'string' && v.trim() !== '' && Number(v) === n) : raw === '' ? v === null || v === '' : typeof v === 'string' && re.test(v));
    return op === '=' ? same : (v) => !same(v);
  }
  return (v) => { if (v === null || isErr(v) || rank(v) !== (n !== null ? 0 : 1)) return false; const d = compare(v, n ?? raw); return op === '<' ? d < 0 : op === '>' ? d > 0 : op === '<=' ? d <= 0 : d >= 0; };
}
const nums = (args: (Value | Grid)[]) => args.flatMap((a) => (Array.isArray(a) ? flat(a).filter((v) => { if (isErr(v)) throw v; return typeof v === 'number'; }) as number[] : a === null ? [] : [toNum(a)]));
const need = (n: number[]) => { if (!n.length) throw err('#DIV/0!'); return n; };
const ifs = (args: (Value | Grid)[], from: number) => { const tests: [Value[], (v: Value) => boolean][] = []; for (let i = from; i + 1 < args.length; i += 2) tests.push([flat(args[i]!), criterion(first(args[i + 1]!))]); return (i: number) => tests.every(([v, ok]) => ok(v[i] ?? null)); };
const round = (x: number, d: number, how: (n: number) => number) => { const k = 10 ** d, y = Math.abs(x) * k; return (Math.sign(x) * how(Number(y.toPrecision(15)))) / k; };

/** The functions people use most, written here so that ranges, blanks and dates behave as in Excel. */
const OWN: Record<string, (a: (Value | Grid)[]) => Value | Grid> = {
  SUM: (a) => nums(a).reduce((s, n) => s + n, 0), AVERAGE: (a) => { const n = need(nums(a)); return n.reduce((s, x) => s + x, 0) / n.length; },
  MIN: (a) => { const n = nums(a); return n.length ? n.reduce((x, y) => Math.min(x, y)) : 0; }, MAX: (a) => { const n = nums(a); return n.length ? n.reduce((x, y) => Math.max(x, y)) : 0; },
  PRODUCT: (a) => nums(a).reduce((s, n) => s * n, 1), COUNT: (a) => a.flatMap((x) => flat(x)).filter((v) => typeof v === 'number').length,
  COUNTA: (a) => a.flatMap((x) => flat(x)).filter((v) => v !== null && v !== '').length, COUNTBLANK: (a) => a.flatMap((x) => flat(x)).filter((v) => v === null || v === '').length,
  COUNTIF: (a) => { const ok = criterion(first(a[1]!)); return flat(a[0]!).filter(ok).length; }, COUNTIFS: (a) => { const ok = ifs(a, 0); return flat(a[0]!).filter((_, i) => ok(i)).length; },
  SUMIF: (a) => { const ok = criterion(first(a[1]!)), v = flat(a[2] ?? a[0]!); return flat(a[0]!).reduce<number>((s, x, i) => s + (ok(x) && typeof v[i] === 'number' ? (v[i] as number) : 0), 0); },
  SUMIFS: (a) => { const ok = ifs(a, 1); return flat(a[0]!).reduce<number>((s, x, i) => s + (typeof x === 'number' && ok(i) ? x : 0), 0); },
  AVERAGEIF: (a) => { const ok = criterion(first(a[1]!)), v = flat(a[2] ?? a[0]!), n = need(flat(a[0]!).map((x, i) => (ok(x) ? v[i] : null)).filter((x) => typeof x === 'number') as number[]); return n.reduce((s, x) => s + x, 0) / n.length; },
  AVERAGEIFS: (a) => { const ok = ifs(a, 1), n = need(flat(a[0]!).filter((x, i) => typeof x === 'number' && ok(i)) as number[]); return n.reduce((s, x) => s + x, 0) / n.length; },
  MAXIFS: (a) => { const ok = ifs(a, 1); return Math.max(0, ...(flat(a[0]!).filter((x, i) => typeof x === 'number' && ok(i)) as number[])); },
  MINIFS: (a) => { const ok = ifs(a, 1), n = flat(a[0]!).filter((x, i) => typeof x === 'number' && ok(i)) as number[]; return n.length ? Math.min(...n) : 0; },
  SUMPRODUCT: (a) => { const c = a.map((x) => flat(x)); return c[0]!.reduce<number>((s, _, i) => s + c.reduce((p, l) => p * (typeof l[i] === 'number' ? (l[i] as number) : typeof l[i] === 'boolean' ? +(l[i] as boolean) : 0), 1), 0); },
  ROUND: (a) => round(toNum(first(a[0]!)), toNum(first(a[1] ?? 0)), Math.round), ROUNDUP: (a) => round(toNum(first(a[0]!)), toNum(first(a[1] ?? 0)), Math.ceil), ROUNDDOWN: (a) => round(toNum(first(a[0]!)), toNum(first(a[1] ?? 0)), Math.floor),
  ABS: (a) => Math.abs(toNum(first(a[0]!))), INT: (a) => Math.floor(toNum(first(a[0]!))), MOD: (a) => { const x = toNum(first(a[0]!)), y = toNum(first(a[1]!)); if (!y) throw err('#DIV/0!'); return x - y * Math.floor(x / y); }, SQRT: (a) => { const x = toNum(first(a[0]!)); if (x < 0) throw err('#NUM!'); return Math.sqrt(x); }, POWER: (a) => toNum(first(a[0]!)) ** toNum(first(a[1]!)),
  AND: (a) => a.flatMap((x) => flat(x)).filter((v) => v !== null).every((v) => !!toNum(v)), OR: (a) => a.flatMap((x) => flat(x)).filter((v) => v !== null).some((v) => !!toNum(v)), NOT: (a) => !toNum(first(a[0]!)),
  CONCATENATE: (a) => a.map((x) => asText(first(x))).join(''), CONCAT: (a) => a.flatMap((x) => flat(x)).map(asText).join(''), LEN: (a) => asText(first(a[0]!)).length,
  TEXTJOIN: (a) => { const skip = !!toNum(first(a[1]!)); return a.slice(2).flatMap((x) => flat(x)).map(asText).filter((s) => !skip || s).join(asText(first(a[0]!))); },
  LEFT: (a) => asText(first(a[0]!)).slice(0, toNum(first(a[1] ?? 1))), RIGHT: (a) => { const n = toNum(first(a[1] ?? 1)); return n ? asText(first(a[0]!)).slice(-n) : ''; }, UPPER: (a) => asText(first(a[0]!)).toUpperCase(), LOWER: (a) => asText(first(a[0]!)).toLowerCase(), TRIM: (a) => asText(first(a[0]!)).trim().replace(/\s+/g, ' '),
  TODAY: () => { const d = new Date(); return Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - EPOCH) / 86400000); },
  DATE: (a) => Math.round((Date.UTC(toNum(first(a[0]!)), toNum(first(a[1]!)) - 1, toNum(first(a[2]!))) - EPOCH) / 86400000),
  YEAR: (a) => Number(fromSerial(toNum(first(a[0]!))).slice(0, 4)), MONTH: (a) => Number(fromSerial(toNum(first(a[0]!))).slice(5, 7)), DAY: (a) => Number(fromSerial(toNum(first(a[0]!))).slice(8, 10)),
  DAYS: (a) => toNum(first(a[0]!)) - toNum(first(a[1]!)),
  INDEX: (a) => { const g = Array.isArray(a[0]) ? a[0] : [[a[0] as Value]], one = g.length === 1 && a.length < 3, r = one ? 1 : toNum(first(a[1]!)), c = one ? toNum(first(a[1]!)) : toNum(first(a[2] ?? 1)); if (r === 0) return g.map((row) => [row[c - 1] ?? null]); const v = g[r - 1]?.[c - 1]; if (v === undefined) throw err('#REF!'); return v; },
  MATCH: (a) => {
    const x = first(a[0]!), list = flat(a[1]!), how = a[2] === undefined ? 1 : toNum(first(a[2]));
    if (how === 0) { const ok = criterion(typeof x === 'string' ? `=${x}` : x), i = list.findIndex(ok); if (i < 0) throw err('#N/A'); return i + 1; }
    let at = 0; list.forEach((v, i) => { if (v !== null && rank(v) === rank(x) && (how > 0 ? compare(v, x) <= 0 : compare(v, x) >= 0)) at = i + 1; });
    if (!at) throw err('#N/A'); return at;
  },
  VLOOKUP: (a) => { const g = a[1] as Grid, col = toNum(first(a[2]!)), x = first(a[0]!); if (!Array.isArray(g)) throw err('#N/A'); const i = toNum(OWN.MATCH!([x, g.map((r) => [r[0] ?? null]), a[3] === undefined || first(a[3]) === null || toNum(first(a[3])) ? 1 : 0]) as Value) - 1; if (col > (g[0]?.length ?? 0)) throw err('#REF!'); return g[i]?.[col - 1] ?? null; },
  HLOOKUP: (a) => { const g = a[1] as Grid; if (!Array.isArray(g)) throw err('#N/A'); return OWN.VLOOKUP!([a[0]!, g[0]!.map((_, c) => g.map((r) => r[c] ?? null)), a[2]!, ...(a[3] !== undefined ? [a[3]] : [])]); },
  XLOOKUP: (a) => { try { const i = toNum(OWN.MATCH!([a[0]!, a[1]!, 0]) as Value) - 1; return flat(a[2]!)[i] ?? null; } catch (e) { if (a[3] !== undefined) return first(a[3]); throw e; } },
  ISBLANK: (a) => first(a[0]!) === null, ISNUMBER: (a) => typeof first(a[0]!) === 'number', ISTEXT: (a) => typeof first(a[0]!) === 'string',
  VALUE: (a) => toNum(first(a[0]!)), N: (a) => { const v = first(a[0]!); return typeof v === 'number' ? v : typeof v === 'boolean' ? +v : 0; },
  TEXT: (a) => { const v = first(a[0]!), f = asText(first(a[1] ?? '')); if (typeof v !== 'number') return asText(v); if (/[ymd]/i.test(f) && !/[0#]/.test(f)) return dateText(v, f); const pct = f.includes('%'), d = f.match(/\.([0#]+)/)?.[1]!.length ?? 0, n = (pct ? v * 100 : v).toLocaleString('en', { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: f.includes(',') }); return `${f.match(/^[^0#]*/)![0].replace(/["\\]/g, '')}${n}${pct ? '%' : ''}`; },
};
OWN.AVG = OWN.AVERAGE!;
function dateText(n: number, f: string) {
  const [y, m, d] = fromSerial(n).split('-') as [string, string, string], at = new Date(`${y}-${m}-${d}T00:00:00Z`), name = (o: Intl.DateTimeFormatOptions) => at.toLocaleDateString('en', { ...o, timeZone: 'UTC' });
  return f.replace(/y{2,4}|m{1,4}|d{1,4}/gi, (x) => { const k = x.toLowerCase(); return k === 'yyyy' ? y : k === 'yy' ? y.slice(2) : k === 'mmmm' ? name({ month: 'long' }) : k === 'mmm' ? name({ month: 'short' }) : k === 'mm' ? m : k === 'm' ? String(+m) : k === 'dddd' ? name({ weekday: 'long' }) : k === 'ddd' ? name({ weekday: 'short' }) : k === 'dd' ? d : String(+d); });
}

/** Works out one spreadsheet. Every cell is computed once, when it is first needed. */
export class Calc {
  private memo = new Map<string, Value>();
  private busy = new Set<string>();
  private size = new Map<string, { rows: number; cols: number }>();
  constructor(private data: SheetData) {}
  private tab(name: string) { return this.data.tabs.find((t) => t.name.toLowerCase() === name.toLowerCase()); }
  value(t: SheetTab, ref: string): Value {
    const cell = t.cells[ref], v = cell?.v;
    if (v === undefined || v === '') return null;
    if (typeof v !== 'string') return v;
    if (!isFormula(v)) return ISO.test(v) ? toSerial(v) : v;
    const key = `${t.id}!${ref}`, known = this.memo.get(key);
    if (known !== undefined) return known;
    if (this.busy.has(key)) return err('#CYCLE!');
    this.busy.add(key);
    let out: Value;
    try { out = first(this.run(parse(v.slice(1)), t)); if (typeof out === 'number' && !Number.isFinite(out)) out = err('#NUM!'); } catch (e) { out = isErr(e) ? e : err(e instanceof RangeError ? '#CYCLE!' : '#ERROR!'); }
    this.busy.delete(key);
    this.memo.set(key, out ?? 0);
    return out ?? 0;
  }
  grid(t: SheetTab, ref: string): Grid {
    let b: Box | null;
    if (/^[A-Z]+:[A-Z]+$/.test(ref)) {
      const used = this.size.get(t.id) ?? this.size.set(t.id, usedBox(t)).get(t.id)!, [a, z] = ref.split(':').map(colIndex) as [number, number];
      b = { r0: 0, r1: Math.max(0, used.rows - 1), c0: Math.min(a, z), c1: Math.max(a, z) };
    } else b = parseRange(ref);
    if (!b) throw err('#REF!');
    if ((b.r1 - b.r0 + 1) * (b.c1 - b.c0 + 1) > 400_000) throw err('#NUM!');
    const out: Grid = [];
    for (let r = b.r0; r <= b.r1; r++) { const row: Value[] = []; for (let c = b.c0; c <= b.c1; c++) row.push(this.value(t, addr(r, c))); out.push(row); }
    return out;
  }
  private run(n: Node, t: SheetTab): Value | Grid {
    switch (n.k) {
      case 'val': return n.v;
      case 'ref': { const at = n.tab ? this.tab(n.tab) : t; if (!at) throw err('#REF!'); return n.ref.includes(':') ? this.grid(at, n.ref) : this.value(at, n.ref); }
      case 'neg': return this.each(this.run(n.a, t), null, (a) => -toNum(a));
      case 'pct': return this.each(this.run(n.a, t), null, (a) => toNum(a) / 100);
      case 'bin': return this.each(this.run(n.a, t), this.run(n.b, t), (a, b) => {
        switch (n.op) {
          case '+': return toNum(a) + toNum(b); case '-': return toNum(a) - toNum(b); case '*': return toNum(a) * toNum(b); case '^': return toNum(a) ** toNum(b);
          case '/': { const d = toNum(b), x = toNum(a); if (!d) throw err('#DIV/0!'); return x / d; }
          case '&': if (isErr(a)) throw a; if (isErr(b)) throw b; return asText(a) + asText(b);
          case '=': return compare(a, b) === 0; case '<>': return compare(a, b) !== 0; case '<': return compare(a, b) < 0; case '>': return compare(a, b) > 0; case '<=': return compare(a, b) <= 0; default: return compare(a, b) >= 0;
        }
      });
      case 'fn': return this.call(n.name, n.args, t);
    }
  }
  /** An operator applies to every cell when one side is a range, which SUMPRODUCT relies on. */
  private each(a: Value | Grid, b: Value | Grid, f: (a: Value, b: Value) => Value): Value | Grid {
    if (!Array.isArray(a) && !Array.isArray(b)) return f(a, b);
    const g = (Array.isArray(a) ? a : b) as Grid, pick = (x: Value | Grid, r: number, c: number) => (Array.isArray(x) ? x[x.length === 1 ? 0 : r]?.[x[0]!.length === 1 ? 0 : c] ?? null : x);
    return g.map((row, r) => row.map((_, c) => f(pick(a, r, c), pick(b, r, c))));
  }
  private call(name: string, args: Node[], t: SheetTab): Value | Grid {
    const go = (i: number) => (args[i] ? this.run(args[i]!, t) : null);
    if (name === 'IF') return toNum(first(go(0))) ? (args[1] ? go(1) : true) : args[2] ? go(2) : false;
    if (name === 'IFS') { for (let i = 0; i + 1 < args.length; i += 2) if (toNum(first(go(i)))) return go(i + 1); throw err('#N/A'); }
    if (name === 'SWITCH') { const x = first(go(0)); let i = 1; for (; i + 1 < args.length; i += 2) if (compare(x, first(go(i))) === 0) return go(i + 1); if (i < args.length) return go(i); throw err('#N/A'); }
    if (name === 'IFERROR' || name === 'IFNA' || name === 'ISERROR') { let v: Value | Grid; try { v = go(0); } catch (e) { if (!isErr(e)) throw e; v = e; } const bad = isErr(first(v)) && (name !== 'IFNA' || (first(v) as CellError).code === '#N/A'); return name === 'ISERROR' ? bad : bad ? go(1) : v; }
    if (name === 'ROW' || name === 'COLUMN') { const a = args[0]; const b = a?.k === 'ref' ? parseRange(a.ref) : null; if (!b) throw err('#VALUE!'); return name === 'ROW' ? b.r0 + 1 : b.c0 + 1; }
    const vals = args.map((_, i) => go(i));
    if (OWN[name]) return OWN[name](vals);
    const f = name.split('.').reduce<any>((o, k) => o?.[k], F);
    if (typeof f !== 'function') throw err('#NAME?');
    vals.forEach((v) => flat(v).forEach((x) => { if (isErr(x)) throw x; }));
    const r = f(...vals.map((v) => (Array.isArray(v) && (v.length === 1 || v[0]?.length === 1) ? v.flat() : v)));
    if (r instanceof Error) throw err(/^#/.test(r.message) ? r.message : '#VALUE!');
    if (r instanceof Date) return Math.round((Date.UTC(r.getFullYear(), r.getMonth(), r.getDate()) - EPOCH) / 86400000);
    return Array.isArray(r) ? (Array.isArray(r[0]) ? r : r.map((x: Value) => [x])) : r ?? null;
  }
}
export const isFormula = (v: unknown): v is string => typeof v === 'string' && v.length > 1 && v[0] === '=';

/** Moves the references in a formula: when rows or columns are added or removed, or when a cell is copied. */
export function mapRefs(formula: string, f: (row: number, col: number, abs: { row: boolean; col: boolean }, tab: string | null) => [number, number] | null): string {
  if (!isFormula(formula)) return formula;
  return formula.replace(/"(?:[^"]|"")*"|((?:'(?:[^']|'')+'|[\p{L}_][\p{L}\p{N}_.]*)!)?(\$?)([A-Za-z]{1,3})(\$?)(\d{1,6})(?::(\$?)([A-Za-z]{1,3})(\$?)(\d{1,6}))?(?![\p{L}\p{N}_(])/gu, (all, tab: string | undefined, ca, c, ra, r, ca2, c2, ra2, r2, at: number) => {
    if (all[0] === '"' || !c || (!tab && /[\p{L}\p{N}_.$]/u.test(formula[at - 1] ?? ''))) return all;
    const name = tab ? tab.slice(0, -1).replace(/^'|'$/g, '') : null, move = (cc: string, cr: string, a: string, b: string) => { const p = f(Number(cr) - 1, colIndex(cc), { row: !!b, col: !!a }, name); return p && p[0] >= 0 && p[1] >= 0 ? `${a}${colName(p[1])}${b}${p[0] + 1}` : null; };
    const a = move(c, r, ca, ra), z = c2 ? move(c2, r2, ca2, ra2) : '';
    return a === null || z === null ? '#REF!' : `${tab ?? ''}${a}${c2 ? `:${z}` : ''}`;
  });
}
/** The formula as it reads after copying it dr rows down and dc columns across. */
export const shifted = (v: Cell['v'], dr: number, dc: number) => (isFormula(v) ? mapRefs(v, (r, c, abs) => [abs.row ? r : r + dr, abs.col ? c : c + dc]) : v);

/* ---------- showing ---------- */
const SIGN: Record<string, string> = { USD: '$', EUR: '€', GBP: '£', JPY: '¥', INR: '₹', TRY: '₺', CAD: 'CA$', AUD: 'A$' };
export const FORMATS = ['text', 'number', 'integer', 'currency:USD', 'currency:EUR', 'percent', 'date', 'checkbox'] as const;
export function show(v: Value, f?: string, fa = false): string {
  if (v === null) return '';
  if (isErr(v)) return v.code;
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (typeof v === 'string') return v;
  const [kind, arg] = (f ?? '').split(/:(.*)/s), n = (max: number, min = 0) => v.toLocaleString('en', { minimumFractionDigits: min, maximumFractionDigits: max });
  if (kind === 'date') { const iso = fromSerial(v); return iso && new Date(`${iso}T00:00:00Z`).toLocaleDateString(fa ? 'fa-IR-u-nu-latn' : 'en-GB', { day: 'numeric', month: fa ? '2-digit' : 'short', year: 'numeric', timeZone: 'UTC' }); }
  if (kind === 'percent') return `${(v * 100).toLocaleString('en', { maximumFractionDigits: arg ? Number(arg) : 1 })}%`;
  if (kind === 'integer') return n(0);
  if (kind === 'currency') { const u = arg || 'USD', s = SIGN[u.toUpperCase()], a = Math.abs(v).toLocaleString('en', { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 }); return s ? `${v < 0 ? '-' : ''}${s}${a}` : `${v < 0 ? '-' : ''}${a} ${u}`; }
  if (kind === 'number') { const d = arg ? Number(arg) : undefined; return d === undefined ? n(2) : n(d, d); }
  return Number(v.toPrecision(12)).toLocaleString('en', { maximumFractionDigits: 10, useGrouping: false });
}
/** What someone typed, as a stored value. */
export function typed(s: string): Cell['v'] | { v: Cell['v']; f: string } {
  const t = s.trim().replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
  if (t === '') return undefined;
  if (t[0] === '=') return t;
  if (/^(true|false)$/i.test(t)) return t.toLowerCase() === 'true';
  if (/^-?[\d,]*\.?\d+$/.test(t) && !/^0\d/.test(t) && /^-?(\d+|\d{1,3}(,\d{3})+)?(\.\d+)?$/.test(t)) return Number(t.replace(/,/g, ''));
  if (/^-?\d+(\.\d+)?%$/.test(t)) return { v: Number(t.slice(0, -1)) / 100, f: 'percent' };
  const m = t.match(/^([$€£])\s?(-?[\d,]+(?:\.\d+)?)$/);
  if (m) return { v: Number(m[2]!.replace(/,/g, '')), f: `currency:${{ $: 'USD', '€': 'EUR', '£': 'GBP' }[m[1]!]}` };
  if (ISO.test(t)) return { v: t, f: 'date' };
  return s;
}
