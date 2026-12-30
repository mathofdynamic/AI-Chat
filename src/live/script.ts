import { ACCENT_NAMES, FEELING_NAMES, type AccentName, type FeelingName, type Pad } from 'visi-react';

export type Place = 'left' | 'center' | 'right';
/** One sentence to say, with the face that goes with it. Without text it is only a stage direction. */
export interface Part { text: string; feel?: FeelingName | Pad; gesture?: AccentName; place?: Place; /** Seconds of silence before it. */ pause?: number; /** Say goodbye and leave after this. */ bye?: boolean }
type Mark = Omit<Part, 'text'>;
const SAFE_FEEL = new Set<string>(FEELING_NAMES), MOVES = new Set<string>(ACCENT_NAMES), PLACES = new Set<string>(['left', 'center', 'right']);

/** Reads what stands between the braces: a named feeling or three numbers, a gesture, a place on the screen, a pause or the end. */
export function readMark(mark: string): Mark {
  const w = mark.toLowerCase().replace(/[−–]/g, '-').split(/[\s,;|]+/).filter(Boolean), out: Mark = {};
  const n = w.map(Number).filter(Number.isFinite).map((x) => Math.max(-1, Math.min(1, x)));
  if (n.length >= 3) out.feel = { pleasure: n[0]!, arousal: n[1]!, dominance: n[2]! };
  else { const f = w.find((x) => SAFE_FEEL.has(x)); if (f) out.feel = f as FeelingName; }
  const g = w.map((x) => x.replace(/_/g, '-')).find((x) => MOVES.has(x)), place = w.find((x) => PLACES.has(x));
  if (g) out.gesture = g as AccentName;
  if (place) out.place = place as Place;
  if (w.includes('pause')) out.pause = 0.7;
  if (w.includes('end')) out.bye = true;
  return out;
}
/** What a voice can say: no Markdown, links or pictures. */
export const speakable = (t: string) => t
  .replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/https?:\/\/\S+/g, '')
  .replace(/^\s*(?:#{1,6}|[-*+]|>|\d+[.)])\s+/gm, '').replace(/[*_`~|#<>]+/g, '').replace(/\p{Extended_Pictographic}/gu, '').replace(/\s+/g, ' ').trim();

const LONG = 130;
/**
 * Takes finished sentences from a growing answer. `from` is how far earlier calls got. Blocks (charts, files,
 * cards) are stepped over, and the voice goes on behind them.
 * The first sentence may already end at a comma, so that the voice starts early.
 */
export function cut(raw: string, from: number, done: boolean): { parts: Part[]; next: number } {
  const parts: Part[] = [];
  let at = from, mark: Mark = {}, markAt = -1;
  while (at < raw.length) {
    const open = /^ {0,3}(`{3,}).*$/gm;
    open.lastIndex = at;
    const fence = open.exec(raw), end = fence ? fence.index : raw.length, all = done || !!fence;
    if (fence && !/\S/.test(raw.slice(at, end))) {
      const close = new RegExp(`^ {0,3}\`{${fence[1]!.length},}[ \\t]*$`, 'gm');
      close.lastIndex = open.lastIndex;
      const shut = close.exec(raw);
      if (!shut || (!done && close.lastIndex === raw.length)) { at = done ? raw.length : end; break; }
      at = close.lastIndex;
      continue;
    }
    const rest = raw.slice(at, end), m = rest.match(/^\s*\{\{([^{}\n]{0,60})\}\}/);
    if (m) { if (markAt < 0) markAt = at; mark = { ...mark, ...readMark(m[1]!) }; at += m[0].length; continue; }
    // A sentence ends at its mark, at a new line, or right before the next feeling.
    let stop = -1;
    for (const x of rest.matchAll(/[.!?؟…]+["'»”)]*(?=\s|\{\{|$)|\n+|(?=\{\{)/g)) {
      if (x.index === 0 && !x[0]) continue;
      const to = x.index + x[0].length;
      if (/^\.$/.test(x[0]) && /(?:^|\s)(?:Mr|Mrs|Ms|Dr|St|vs|etc|e\.g|i\.e)$/.test(rest.slice(0, x.index))) continue;
      if (to === rest.length && !all && !/\n$/.test(x[0])) break; // the next letter may still belong to it
      if (speakable(rest.slice(0, to)).length) { stop = to; break; }
    }
    const reach = stop < 0 ? rest.length : stop;
    if (reach > LONG || (stop < 0 && parts.length === 0 && from === 0 && reach > 45)) {
      const commas = [...rest.slice(0, Math.min(reach, 220)).matchAll(/[،,؛;:—](?=\s)/g)].map((c) => c.index + 1).filter((i) => i > 24 && i < reach - 8);
      const good = reach > LONG ? commas.findLast((i) => i <= LONG) ?? commas[0] : commas[0];
      if (good) stop = good;
      else if (reach > 260) stop = rest.lastIndexOf(' ', 240) + 1 || 240;
    }
    if (stop < 0) { if (!all) break; stop = rest.length; }
    const text = speakable(rest.slice(0, stop));
    at += stop;
    if (/[\p{L}\p{N}]/u.test(text)) { parts.push({ text, ...mark }); mark = {}; markAt = -1; }
  }
  // A direction at the very end stands alone. Before that, a mark waits for its sentence and is read again next time.
  if (markAt >= 0) { if (done) { if (mark.bye || mark.place) parts.push({ text: '', ...mark }); } else at = markAt; }
  return { parts, next: at };
}

/* ---------- taking turns ---------- */
const OPEN_FA = /(?:^|\s)(?:و|که|ولی|اما|چون|یعنی|با|از|به|برای|تا|اگه|اگر|یه|یک|این|اون|آن|مثلا|مثلاً|خب|راستی|ام|اِم)$/, OPEN_EN = /(?:^|\s)(?:and|but|or|so|because|the|a|an|to|of|with|for|if|that|my|like|um|uh|well|then)$/i;
/** How long a pause has to be, in milliseconds, before the turn is over. A sentence left hanging gets more time. */
export function patience(text: string, base: number): number {
  const t = text.replace(/[\s.،,؛;]+$/, '');
  if (/(…|\.\.\.)\s*$/.test(text)) return base + 1100;
  if (OPEN_FA.test(t) || OPEN_EN.test(t)) return base + 1300;
  if (/[؟?]\s*$/.test(text) || verdict(text) !== null) return Math.round(base * 0.6);
  return base;
}
const plainWords = (t: string) => t.toLowerCase().replace(/\u200c/g, ' ').replace(/[^\p{L}\p{N}' ]+/gu, ' ').replace(/\s+/g, ' ').trim();
const HALT = ['صبر کن', 'یه لحظه', 'یک لحظه', 'وایسا', 'بسه', 'بس کن', 'ساکت', 'نه', 'stop', 'wait', 'hold on', 'no', 'enough'];
const NODS = new Set(['آهان', 'آها', 'اها', 'اوهوم', 'هوم', 'خب', 'آره', 'اره', 'بله', 'درسته', 'عجب', 'اوکی', 'جالبه', 'چه جالب', 'آره آره', 'خب خب', 'ok', 'okay', 'yeah', 'yes', 'uh huh', 'mm hm', 'mhm', 'hmm', 'right', 'wow', 'i see', 'oh', 'cool']);
/** Whether words heard while the assistant speaks should stop it. Its own echo and small "mm-hm" sounds do not. */
export function interrupts(heard: string, spoken: string): boolean {
  const t = plainWords(heard);
  if (!t || NODS.has(t) || isEcho(heard, spoken)) return false;
  return HALT.some((h) => t === h || t.startsWith(`${h} `)) || t.split(' ').length >= 2;
}
/** The silence after a sentence, as a speaker would leave it. */
export const breath = (text: string) => (/[؟?]\s*$/.test(text) ? 0.42 : /…\s*$/.test(text) ? 0.55 : /[.!]\s*$/.test(text) ? 0.26 : /[،,؛;:—]\s*$/.test(text) ? 0.07 : 0.3);

/** A clear yes or no to a card on the screen, in a few words. Anything longer is a normal message. */
export function verdict(t: string): boolean | null {
  const s = t.toLowerCase().replace(/[\u200c]/g, ' ').replace(/[.,!?،؟؛]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s || s.split(' ').length > 5) return null;
  const starts = (l: string[]) => l.some((w) => s === w || s.startsWith(`${w} `));
  if (starts(['نه', 'نخیر', 'لغو', 'نمی خوام', 'نمیخوام', 'نکن', 'بی خیال', 'بیخیال', 'no', 'nope', 'cancel', 'not now', "don't", 'do not', 'stop'])) return false;
  if (/(^| )(ولی|اما|فقط|but|only|except|نکن|don't)( |$)/.test(s)) return null;
  return starts(['بله', 'آره', 'اره', 'آری', 'باشه', 'تایید', 'تأیید', 'اوکی', 'حتما', 'حتماً', 'موافقم', 'انجام بده', 'انجامش بده', 'yes', 'yeah', 'yep', 'ok', 'okay', 'sure', 'approve', 'approved', 'do it', 'go ahead']) ? true : null;
}
/** Whether what the microphone heard is only the assistant's own voice from the speakers. */
export function isEcho(heard: string, spoken: string): boolean {
  const w = (s: string) => s.toLowerCase().replace(/[\u200c]/g, '').match(/[\p{L}\p{N}]+/gu) ?? [], h = w(heard), own = new Set(w(spoken));
  return !h.length || h.filter((x) => own.has(x)).length / h.length > 0.55;
}

/** Where a sentence is loudest, in seconds: that is where a speaker's head moves. */
export function beats(wave: Float32Array, rate: number, gap = 0.75): { at: number; size: number }[] {
  const hop = Math.round(rate * 0.02), env: number[] = [];
  for (let i = 0; i + hop <= wave.length; i += hop) { let s = 0; for (let j = i; j < i + hop; j++) s += wave[j]! ** 2; env.push(Math.sqrt(s / hop)); }
  const soft = env.map((_, i) => { const w = env.slice(Math.max(0, i - 3), i + 4); return w.reduce((a, b) => a + b, 0) / w.length; });
  const mean = soft.reduce((a, b) => a + b, 0) / (soft.length || 1), found = soft.map((v, i) => ({ i, v })).filter(({ i, v }) => v > mean * 1.35 && v >= (soft[i - 1] ?? 0) && v >= (soft[i + 1] ?? 0)).sort((a, b) => b.v - a.v), out: { at: number; size: number }[] = [];
  for (const { i, v } of found) { const at = i * 0.02; if (out.every((o) => Math.abs(o.at - at) >= gap)) out.push({ at, size: Math.min(1.4, v / (mean * 2)) }); }
  return out.sort((a, b) => a.at - b.at);
}
