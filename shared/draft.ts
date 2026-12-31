/** Help while a message is being written: better wording for parts of it, and the end of the sentence. */
export interface Idea { from: string; to: string; why: string }

/** Same length as the original, so positions stay right. */
const flat = (s: string) => s.toLowerCase().replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[\u00a0\u200b]/g, ' ').replace(/[“”«»]/g, '"').replace(/[‘’]/g, "'");
/** Where a part stands in the text, or null. Never in the middle of a word. */
export function findPart(text: string, part: string): [number, number] | null {
  const p = flat(part).trim(), t = flat(text);
  if (!p || t.length !== text.length) return null;
  const re = new RegExp(p.split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+'), 'g'), word = /[\p{L}\p{N}\p{M}\u200c]/u;
  for (const m of t.matchAll(re)) { const a = m.index, b = a + m[0].length; if (!(a > 0 && word.test(t[a - 1]!) && word.test(t[a]!)) && !(b < t.length && word.test(t[b]!) && word.test(t[b - 1]!))) return [a, b]; }
  return null;
}
export interface Sentence { from: number; to: number; text: string; /** The same for the same words, whatever stands around or at the end of them. */ key: string }
/** The sentences of a draft with their places. A new line ends one too. */
export function sentences(text: string): Sentence[] {
  const out: Sentence[] = [];
  let start = 0;
  for (const line of text.split('\n')) {
    let open: number | null = null;
    for (const m of line.matchAll(/\S.*?(?:[.!?؟…]+["'»”’)\]]*(?=\s|$)|$)/g)) {
      const a: number = open ?? m.index, piece = line.slice(a, m.index + m[0].length).trimEnd();
      // "e.g." and the number of a list do not end a sentence, and a lone mark belongs to what stands before it.
      if (a + piece.length < line.trimEnd().length && /(?:^|\s)(?:e\.g|i\.e|etc|vs|mr|mrs|ms|dr|no|\d+)\.$/i.test(piece)) { open = a; continue; }
      open = null;
      const last = out.at(-1);
      if (!/[\p{L}\p{N}]/u.test(piece)) { if (last && last.from >= start) { last.to = start + a + piece.length; last.text = text.slice(last.from, last.to); } continue; }
      out.push({ from: start + a, to: start + a + piece.length, text: piece, key: flat(piece).replace(/\s+/g, ' ').replace(/[\s.!?؟…"'»”’)\]]+$/, '') });
    }
    start += line.length + 1;
  }
  return out;
}
/** What has not been read yet, or was changed since. */
export const unread = (text: string, read: ReadonlySet<string>) => sentences(text).filter((s) => !read.has(s.key));
/** The keys of all sentences a part stands in, also when it reaches over the end of one. */
export const around = (text: string, part: string) => { const at = findPart(text, part); return at ? sentences(text).filter((s) => at[0] < s.to && s.from < at[1]).map((s) => s.key) : []; };
const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
/** Long enough to be a request that can be sharpened. Greetings, short replies and commands are left alone. */
export const worthReading = (s: string) => { const t = s.trim(); return !t.startsWith('/') && t.length >= 18 && t.length <= 8000 && words(t) >= 4; };
/** When the new text says again what stands right before or behind the part, those words belong to the part as well. */
function widen(draft: string, [a, b]: [number, number], to: string): [number, number] {
  const list = (s: string) => [...flat(s).matchAll(/[\p{L}\p{N}\p{M}\u200c]+/gu)], join = (l: RegExpMatchArray[]) => ` ${l.map((w) => w[0]).join(' ')} `, mine = join(list(to)), old = join(list(draft.slice(a, b))), next = list(draft.slice(b)), last = list(draft.slice(0, a));
  const twice = (l: RegExpMatchArray[]) => l.length > 1 && join(l).length > 6 && mine.includes(join(l)) && !old.includes(join(l));
  let n = 2, k = 2;
  while (n <= next.length && twice(next.slice(0, n))) n++;
  while (k <= last.length && twice(last.slice(-k))) k++;
  return [k > 2 ? last.at(1 - k)!.index! : a, n > 2 ? b + next[n - 2]!.index! + next[n - 2]![0].length : b];
}
const persian = (s: string) => (s.match(/[\u0600-\u06ff]/g)?.length ?? 0) > (s.match(/[a-z]/gi)?.length ?? 0);
/** Several changes in one short sentence get in each other's way. */
export const most = (draft: string) => { const n = words(draft); return n < 16 ? 1 : n < 40 ? 2 : 3; };
/** In the middle of a sentence a new part does not begin with a capital letter, unless the writer spells that word so. */
function midway(draft: string, at: number, to: string) {
  const first = to.match(/^\p{Lu}\p{Ll}*(?=[\s,])/u)?.[0], before = draft.slice(0, at).trimEnd();
  return !first || first === 'I' || !/^\p{Ll}/u.test(draft.slice(at)) || !before || /[.!?؟…:\n]["'”’)]?$/.test(before) || /\n\s*$/.test(draft.slice(0, at)) || new RegExp(`\\b${first}\\b`).test(draft) ? to : to[0]!.toLowerCase() + to.slice(1);
}
/** Only what can be put in place of an exact part of the draft gets through, the strongest first, never overlapping. With `only`, sentences that were read before are left alone. */
export function checkIdeas(draft: string, raw: unknown[], only?: string[]): Idea[] {
  const all = sentences(draft), news = only && new Set(only), old = news ? all.filter((s) => !news.has(s.key)) : [], limit = most(news ? all.filter((s) => news.has(s.key)).map((s) => s.text).join(' ') : draft);
  const out: (Idea & { at: [number, number] })[] = [];
  for (const x of raw.flat() as any[]) {
    if (!x || typeof x.from !== 'string' || typeof x.to !== 'string') continue;
    const spot = findPart(draft, x.from), said = x.to.replace(/\s*\n\s*/g, ' ').trim(), to = /[.,;،؛]$/.test(x.from.trim()) ? said : said.replace(/(?<!\.)[.,;،؛]$/, ''), // no full stop in the middle of a sentence
      why = String(x.why ?? '').replace(/\s+/g, ' ').replace(/[.。]$/, '').trim().slice(0, 48);
    if (!spot || !to || !why) continue;
    const at = widen(draft, spot, to), from = draft.slice(...at);
    if (flat(from).replace(/[\s.,!?؟،]+/g, '') === flat(to).replace(/[\s.,!?؟،]+/g, '') || to.length > Math.max(260, from.length * 3) || to.length > 700) continue;
    if (/[[{<]\s*\p{L}[^\]}>]*[\]}>]|_{3,}|…$|\.{3}$/u.test(to) && !/[[{<]/.test(from)) continue; // no gaps to fill in
    if (old.some((s) => at[0] < s.to && s.from < at[1])) continue;
    if (persian(from) !== persian(to) || out.some((o) => at[0] < o.at[1] && o.at[0] < at[1])) continue;
    out.push({ from, to: midway(draft, at[0], to), why, at });
    if (out.length === limit) break;
  }
  return out.sort((a, b) => a.at[0] - b.at[0]).map(({ at: _, ...x }) => x);
}

/** The last words of the draft. The model repeats them first, so it is certain where its own part begins. */
export const tailOf = (draft: string) => (draft.split('\n').at(-1)!.match(/(?:\S+\s*){1,8}$/)?.[0] ?? '').trimStart();
/** What the model added behind the repeated words. */
export function addedTo(tail: string, said: string): string {
  const out = said.split('\n').find((l) => l.trim())?.replace(/^\s*["«“]?/, '').replace(/["»”]\s*$/, '') ?? '', a = flat(tail).trimEnd().split(/\s+/), f = flat(out);
  let rest = '';
  // Usually all words come back. Sometimes only the last few do.
  for (let i = 0; i < a.length && !rest; i++) { const m = f.match(new RegExp(`^\\s*${a.slice(i).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+')}`)); if (m && (a.length - i > 1 || a.length === 1)) rest = out.slice(m[0].length); }
  rest = rest.replace(/[\s.。]+$/, ''); // the sentence stays open for whoever writes it
  if (/\s$/.test(tail)) rest = rest.replace(/^\s+/, '');
  return !/[\p{L}\p{N}]/u.test(rest) || rest.length > 100 || /[[{<]\s*\p{L}[^\]}>]*[\]}>]/u.test(rest) ? '' : rest;
}
/** There is something to finish: not a new or a finished sentence. */
export const unfinished = (s: string) => s.length >= 8 && s.length <= 8000 && !s.trimStart().startsWith('/') && words(s.split('\n').at(-1)!) >= 2 && !/[.!?؟。:؛…]["»”)]?\s*$/.test(s);
