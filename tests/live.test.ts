import { describe, expect, it } from 'vitest';
import { arrival, arrived } from '../src/live/arrivals';
import { inWords, sayNumbers } from '../src/live/numbers';
import { beats, cut, interrupts, isEcho, patience, readMark, speakable, verdict } from '../src/live/script';
import { unfeel } from '../src/lib/segments';

describe('feelings', () => {
  it('reads names, numbers and gestures', () => {
    expect(readMark('warm')).toEqual({ feel: 'warm' });
    expect(readMark('curious tilt')).toEqual({ feel: 'curious', gesture: 'tilt' });
    expect(readMark('0.6, 0.3 -0.2 soft_nod')).toEqual({ feel: { pleasure: 0.6, arousal: 0.3, dominance: -0.2 }, gesture: 'soft-nod' });
    expect(readMark('5 -9 0')).toEqual({ feel: { pleasure: 1, arousal: -1, dominance: 0 } });
    expect(readMark('nonsense dance')).toEqual({});
  });
  it('never shows a mark, also half written', () => {
    expect(unfeel('{{warm}} سلام. {{0.1 0.2 0.3 tilt}} خوبی؟')).toBe('سلام. خوبی؟');
    expect(unfeel('Hello. {{cur')).toBe('Hello. ');
    expect(unfeel('Hello. {')).toBe('Hello. ');
  });
});
describe('sentences', () => {
  /** Feeds a text letter by letter, as it streams in. */
  const stream = (t: string, step = 1) => { let at = 0; const out = []; for (let i = step; i < t.length + step; i += step) { const r = cut(t.slice(0, i), at, false); at = r.next; out.push(...r.parts); } out.push(...cut(t, at, true).parts); return out; };
  const text = '{{warm}} سلام! چه خوب که آمدی. {{curious tilt}} امروز حالت چطوره؟ من این‌جا هستم.\n\n```app\n{"do":"set"}\n```';
  it('comes out the same however the text arrives', () => {
    const want = [{ text: 'سلام!', feel: 'warm' }, { text: 'چه خوب که آمدی.' }, { text: 'امروز حالت چطوره؟', feel: 'curious', gesture: 'tilt' }, { text: 'من این‌جا هستم.' }];
    for (const n of [1, 2, 3, 5, 7, 11, 500]) expect(stream(text, n)).toEqual(want);
  });
  it('leaves blocks, links and Markdown unspoken', () => {
    expect(speakable('**Hi** [there](http://x.y) `code` 🙂')).toBe('Hi there code');
    expect(stream('Done.\n```document title="A"\n# Secret\n```\n').map((p) => p.text)).toEqual(['Done.']);
  });
  it('goes on behind a chart, and keeps the last direction', () => {
    const t = '{{curious right}} Here is the chart.\n\n```openui-lang\nroot = Col([])\n. Not. Spoken.\n```\n\nLook at May. {{warm end}}';
    for (const n of [1, 3, 8, 999]) expect(stream(t, n)).toEqual([{ text: 'Here is the chart.', feel: 'curious', place: 'right' }, { text: 'Look at May.' }, { text: '', feel: 'warm', bye: true }]);
    expect(cut('Hi there.\n```react\nconst a = 1;\n', 0, false)).toEqual({ parts: [{ text: 'Hi there.' }], next: 10 });
  });
  it('does not break at numbers or titles, and cuts very long sentences', () => {
    expect(stream('It costs 3.5 euros today. Dr. Smith agrees.').map((p) => p.text)).toEqual(['It costs 3.5 euros today.', 'Dr. Smith agrees.']);
    const long = stream(`${'one two three four five six seven, '.repeat(12)}end.`, 4);
    expect(long.length).toBeGreaterThan(3);
    expect(Math.max(...long.map((p) => p.text.length))).toBeLessThan(230);
    expect(long.map((p) => p.text).join(' ').replace(/\s+/g, ' ')).toContain('end.');
  });
  it('loses nothing in a long word without spaces', () => { expect(stream('a'.repeat(700), 9).map((p) => p.text).join('')).toBe('a'.repeat(700)); });
});
describe('yes, no and echo', () => {
  it('takes only clear short answers', () => {
    for (const t of ['بله', 'آره، انجامش بده.', 'باشه', 'Yes.', 'okay do it', 'تأیید']) expect(verdict(t)).toBe(true);
    for (const t of ['نه', 'نه، نکن', 'No.', 'not now']) expect(verdict(t)).toBe(false);
    for (const t of ['آره ولی رنگش آبی باشه', 'yes but make it blue', 'بله می‌خواهم دربارهٔ چیز دیگری حرف بزنم', 'nothing', 'نهار خوردی', '']) expect(verdict(t)).toBe(null);
  });
  it('knows its own voice', () => {
    expect(isEcho('امروز حالت چطوره', 'امروز حالت چطوره؟ من هستم')).toBe(true);
    expect(isEcho('صبر کن یک لحظه', 'امروز حالت چطوره؟')).toBe(false);
  });
});
describe('taking turns', () => {
  it('gives an unfinished sentence more time', () => {
    expect(patience('می‌خواستم بگم که', 750)).toBeGreaterThan(1500);
    expect(patience('I would like to', 750)).toBeGreaterThan(1500);
    expect(patience('حال شما چطور است؟', 750)).toBeLessThan(750);
    expect(patience('امروز هوا خوب است.', 750)).toBe(750);
  });
  it('stops for real words, not for its own echo or a nod', () => {
    const own = 'امروز هوا خیلی خوبه و می‌تونیم بریم بیرون';
    for (const t of ['صبر کن', 'نه', 'ببین من یه سؤال دارم', 'stop', 'wait a second']) expect(interrupts(t, own), t).toBe(true);
    for (const t of ['', 'آهان', 'اوهوم', 'هوا خیلی خوبه', 'yeah', 'okay', 'خیلی']) expect(interrupts(t, own), t).toBe(false);
  });
});
describe('sound', () => {
  it('finds the loud places', () => {
    const w = new Float32Array(24000 * 3);
    for (const at of [0.5, 2]) for (let i = 0; i < 4800; i++) w[Math.round(at * 24000) + i] = Math.sin(i / 8) * 0.7;
    const b = beats(w, 24000);
    expect(b).toHaveLength(2);
    expect(b[0]!.at).toBeGreaterThan(0.45); expect(b[0]!.at).toBeLessThan(0.75);
  });
  it('says Persian numbers', () => {
    expect(inWords(1405)).toBe('هزار و چهارصد و پنج');
    expect(inWords(2_350_000)).toBe('دو میلیون و سیصد و پنجاه هزار');
    expect(sayNumbers('ساعت ۸:۳۰ با ۲۵٪ تخفیف')).toBe('ساعت هشت و سی دقیقه با بیست و پنج درصد تخفیف');
    expect(sayNumbers('دما ۳٫۵ درجه و ۱٬۲۰۰ تومان')).toBe('دما سه و پنج دهم درجه و هزار و دویست تومان');
    expect(sayNumbers('call 911')).toBe('call 911');
  });
});
describe('speech files on their way', () => {
  const p = { id: 'stt' as const, version: 't', size: 100, files: ['a', 'b'] }, q = { id: 'fa' as const, version: 't', size: 300, files: ['c'] };
  it('adds up the files of all packs that are needed', () => {
    expect(arrival([p, q])).toEqual({ got: 0, size: 400, share: 0, coming: false });
    arrived(p, 'a', 40, false); arrived(q, 'c', 60, true);
    expect(arrival([p, q])).toEqual({ got: 100, size: 400, share: 0.25, coming: true });
    expect(arrival([p]).coming).toBe(false);
  });
  it('is not a download when everything was here, and never passes the end', () => {
    arrived(q, 'c', 300, false); arrived(p, 'b', 90, false);
    expect(arrival([p, q])).toMatchObject({ coming: false, share: 1, got: 400 });
  });
  it('knows a new version as a new download', () => { expect(arrival([{ ...q, version: 'u' }]).got).toBe(0); });
});
