/** When a scheduled task runs: the rule, its next moment and how to say it. Used by the server and the browser. */
export type Rule =
  | { kind: 'once'; at: string }                               // 2026-12-30T08:00, on the clock of `zone`
  | { kind: 'week'; days: number[]; time: string }             // 0 = Sunday; all seven is every day
  | { kind: 'month'; day: number; time: string }
  | { kind: 'every'; minutes: number };
export type Tell = 'always' | 'needed' | 'never';
export interface Schedule {
  id: string; title: string;
  /** A task is answered by a model. A reminder only shows its text. */
  kind: 'task' | 'reminder'; text: string; rule: Rule; zone: string; on: boolean; tell: Tell;
  model: string; effort: string; search: boolean; projectId: string | null;
  /** Keep every result in one chat, or open a new one each time. */
  into: 'same' | 'new'; threadId: string | null;
  next: number | null; last: number | null; state: 'idle' | 'running' | 'done' | 'failed'; error: string | null; fails: number; created: number;
}
/** Tasks use the user's plan, so they may not run more often than this. */
export const LEAST = { task: 15, reminder: 1 } as const;

const parts = new Map<string, Intl.DateTimeFormat>();
/** The clock of a time zone at one moment. */
export function wall(t: number, zone: string) {
  let f = parts.get(zone);
  if (!f) parts.set(zone, (f = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })));
  const p = Object.fromEntries(f.formatToParts(t).map((x) => [x.type, Number(x.value)])) as Record<string, number>;
  return { y: p.year!, m: p.month!, d: p.day!, h: p.hour!, min: p.minute!, s: p.second! };
}
/** The moment when the clock of a zone shows this time. A time skipped by summer time moves to just after the gap. */
export function moment(y: number, m: number, d: number, h: number, min: number, zone: string): number {
  const want = Date.UTC(y, m - 1, d, h, min), shift = (t: number) => { const w = wall(t, zone); return Date.UTC(w.y, w.m - 1, w.d, w.h, w.min, w.s) - Math.floor(t / 1000) * 1000; };
  const a = want - shift(want), b = want - shift(a);
  if (shift(b) === want - b) return b;
  return Math.max(a, b);
}
const clock = (s: string) => s.split(':').map(Number) as [number, number];
const DAY = 86_400_000;

/** The first moment after `after`, or null when there is none. */
export function nextRun(r: Rule, zone: string, after: number, from = after): number | null {
  if (r.kind === 'once') { const [d, t] = r.at.split('T') as [string, string], [y, m, dd] = d.split('-').map(Number) as [number, number, number], x = moment(y, m, dd, ...clock(t), zone); return x > after ? x : null; }
  if (r.kind === 'every') { const step = r.minutes * 60_000; return from + (Math.floor((after - from) / step) + 1) * step; }
  const [h, min] = clock(r.time), w = wall(after, zone);
  if (r.kind === 'week') {
    for (let i = 0; i < 9; i++) { const day = new Date(Date.UTC(w.y, w.m - 1, w.d) + i * DAY); if (!r.days.includes(day.getUTCDay())) continue; const x = moment(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), h, min, zone); if (x > after) return x; }
    return null;
  }
  for (let i = 0; i < 3; i++) {
    const last = new Date(Date.UTC(w.y, w.m + i, 0)), x = moment(last.getUTCFullYear(), last.getUTCMonth() + 1, Math.min(r.day, last.getUTCDate()), h, min, zone); // the 31st is the last day in short months
    if (x > after) return x;
  }
  return null;
}

export const DAYS = [['Sunday', 'یکشنبه'], ['Monday', 'دوشنبه'], ['Tuesday', 'سه‌شنبه'], ['Wednesday', 'چهارشنبه'], ['Thursday', 'پنجشنبه'], ['Friday', 'جمعه'], ['Saturday', 'شنبه']] as const;
export const validZone = (z: unknown): z is string => { try { new Intl.DateTimeFormat('en', { timeZone: String(z) }); return typeof z === 'string' && !!z; } catch { return false; } };
const TIME = /^([01]?\d|2[0-3]):([0-5]\d)$/, two = (n: number | string) => String(n).padStart(2, '0');
export const asTime = (v: unknown): string | null => { const m = String(v ?? '').trim().match(TIME); return m ? `${two(m[1]!)}:${m[2]}` : null; };
const realDay = (y: number, m: number, d: number) => { const x = new Date(Date.UTC(y, m - 1, d)); return x.getUTCFullYear() === y && x.getUTCMonth() === m - 1 && x.getUTCDate() === d; };

/** Checks a stored rule, wherever it comes from. */
export function validRule(r: any, kind: 'task' | 'reminder'): Rule | null {
  if (!r || typeof r !== 'object') return null;
  if (r.kind === 'once') { const m = String(r.at).match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2})/), t = m && asTime(m[4]); return m && t && realDay(+m[1]!, +m[2]!, +m[3]!) ? { kind: 'once', at: `${m[1]}-${m[2]}-${m[3]}T${t}` } : null; }
  if (r.kind === 'every') { const n = Math.round(Number(r.minutes)); return Number.isFinite(n) && n >= LEAST[kind] && n <= 43_200 ? { kind: 'every', minutes: n } : null; }
  const time = asTime(r.time);
  if (!time) return null;
  if (r.kind === 'week') { const days = [...new Set((Array.isArray(r.days) ? r.days : []).map(Number).filter((d: number) => Number.isInteger(d) && d >= 0 && d <= 6))].sort() as number[]; return days.length ? { kind: 'week', days, time } : null; }
  if (r.kind === 'month') { const day = Math.round(Number(r.day)); return day >= 1 && day <= 31 ? { kind: 'month', day, time } : null; }
  return null;
}
/** Reads the short form the model writes: {"in":"20 minutes"}, {"at":"2026-12-30T18:00"}, {"every":"week","on":["sat"],"at":"08:00"}. */
export function readWhen(w: any, kind: 'task' | 'reminder', zone: string, now = Date.now()): Rule {
  const span = (v: unknown) => { const m = String(v).trim().toLowerCase().match(/^(\d+(?:\.\d+)?)?\s*(m|min|mins|minute|minutes|h|hour|hours|d|day|days)?$/); if (!m || (!m[1] && !m[2])) return NaN; return Math.round(Number(m[1] ?? 1) * (m[2]?.startsWith('h') ? 60 : m[2]?.startsWith('d') ? 1440 : 1)); };
  const fail = (why: string): never => { throw new Error(why); };
  if (!w || typeof w !== 'object') return fail('No time was given.');
  if (w.in !== undefined) { const n = span(w.in); if (!(n >= 1)) return fail('The time was not understood.'); const x = wall(now + n * 60_000 + 59_000, zone); return { kind: 'once', at: `${x.y}-${two(x.m)}-${two(x.d)}T${two(x.h)}:${two(x.min)}` }; }
  if (w.every === undefined && asTime(w.at)) { const t = asTime(w.at)!, x = wall(nextRun({ kind: 'week', days: [0, 1, 2, 3, 4, 5, 6], time: t }, zone, now)!, zone); return { kind: 'once', at: `${x.y}-${two(x.m)}-${two(x.d)}T${t}` }; }
  if (w.every === undefined) return validRule({ kind: 'once', at: String(w.at ?? '').replace(' ', 'T') }, kind) ?? fail('The date or time was not understood.');
  const e = String(w.every).toLowerCase().trim(), time = w.at;
  if (['day', 'daily', 'week', 'weekly', 'weekday', 'weekdays', 'weekend'].includes(e) && time !== undefined) {
    const named = (Array.isArray(w.on) ? w.on : w.on !== undefined ? [w.on] : []).map((d: unknown) => (typeof d === 'number' ? d : DAYS.findIndex((x) => x[0].toLowerCase().startsWith(String(d).toLowerCase().slice(0, 3)))));
    const days = named.length ? named : e.startsWith('week') && e !== 'week' && e !== 'weekly' ? (e === 'weekend' ? [0, 6] : [1, 2, 3, 4, 5]) : e.startsWith('week') ? [new Date(Date.UTC(wall(now, zone).y, wall(now, zone).m - 1, wall(now, zone).d)).getUTCDay()] : [0, 1, 2, 3, 4, 5, 6];
    return (!days.includes(-1) && validRule({ kind: 'week', days, time }, kind)) || fail('The days or the time were not understood.');
  }
  if (e === 'month' || e === 'monthly') return validRule({ kind: 'month', day: w.day ?? w.on ?? wall(now, zone).d, time: time ?? '09:00' }, kind) ?? fail('The day or the time was not understood.');
  const n = span(e);
  if (n < LEAST[kind]) return fail(`Every ${LEAST[kind]} minutes is the most often.`);
  return validRule({ kind: 'every', minutes: n }, kind) ?? fail('The repetition was not understood.');
}

/** The rule in words, for cards and lists. */
export function sayRule(r: Rule, fa = false): string {
  const list = (d: number[]) => { const order = fa ? [6, 0, 1, 2, 3, 4, 5] : [1, 2, 3, 4, 5, 6, 0], names = order.filter((x) => d.includes(x)).map((x) => DAYS[x]![fa ? 1 : 0]); return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(fa ? '، ' : ', ')} ${fa ? 'و' : 'and'} ${names.at(-1)}`; };
  if (r.kind === 'once') { const [d, t] = r.at.split('T') as [string, string], date = new Date(`${d}T12:00:00Z`); return fa ? `${date.toLocaleDateString('fa-IR-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })}، ساعت ${t}` : `${date.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })} at ${t}`; }
  if (r.kind === 'every') { const h = r.minutes / 60, d = h / 24, [n, en, f] = Number.isInteger(d) ? [d, 'day', 'روز'] : Number.isInteger(h) ? [h, 'hour', 'ساعت'] : [r.minutes, 'minute', 'دقیقه']; return fa ? `هر ${n === 1 ? '' : `${n} `}${f}` : `Every ${n === 1 ? en : `${n} ${en}s`}`; }
  if (r.kind === 'month') return fa ? `روز ${r.day} هر ماه میلادی، ساعت ${r.time}` : `Day ${r.day} of every month at ${r.time}`;
  if (r.days.length === 7) return fa ? `هر روز، ساعت ${r.time}` : `Every day at ${r.time}`;
  if (!fa && r.days.join() === '1,2,3,4,5') return `Every weekday at ${r.time}`;
  return fa ? `هر ${list(r.days)}، ساعت ${r.time}` : `Every ${list(r.days)} at ${r.time}`;
}
