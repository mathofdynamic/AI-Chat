import { describe, expect, it } from 'vitest';
import { addedTo, around, checkIdeas, findPart, sentences, tailOf, unread, unfinished, worthReading } from '../shared/draft';

const D = 'Write a blog post about coffee and make it good. Make it good for beginners, too, please.';
const idea = (from: string, to: string, why = 'clearer') => ({ from, to, why });
describe('better wording', () => {
  it('finds a part exactly, also with other spaces, quotes and Arabic letters', () => { expect(findPart(D, 'make it good')).toEqual([35, 47]); expect(findPart('یک  متن خوب', 'يک متن')).toEqual([0, 7]); expect(findPart('say “hi” now', 'say "hi"')).toEqual([0, 8]); expect(findPart('a\u00a0b c', 'a b')).toEqual([0, 3]); });
  it('never cuts a word in half', () => { expect(findPart('remake it good', 'make it good')).toBeNull(); expect(findPart('کتاب‌ها خوب', 'کتاب')).toBeNull(); expect(findPart('nothing here', 'coffee')).toBeNull(); expect(findPart('what (now)?', '(now)?')).toEqual([5, 11]); });
  it('keeps real improvements, in reading order', () => { const r = checkIdeas(D, [idea('for beginners', 'for people who have never brewed coffee'), idea('make it good', 'make it warm and easy to skim, with one short story', 'more concrete.')]); expect(r.map((x) => x.from)).toEqual(['make it good', 'for beginners']); expect(r[0]!.why).toBe('more concrete'); });
  it('drops what cannot be used', () => {
    for (const bad of [idea('not in it', 'x y'), idea('make it good', 'Make it good!'), idea('make it good', 'make it good for [audience]'), idea('make it good', 'make it good for ...'), idea('make it good', 'خوبش کن'), idea('make it good', 'x'.repeat(300)), idea('make it good', ''), idea('make it good', 'make it warm', ''), 'text', null, { from: 1 }]) expect(checkIdeas(D, [bad]), JSON.stringify(bad)).toEqual([]);
    expect(checkIdeas(D, [idea('make it good', 'make it warm'), idea('it good.', 'it better and warmer.')])).toHaveLength(1);
    const l = ['one two', 'three four', 'five six', 'seven eight'].map((f) => idea(f, `${f} and more`)), t = 'one two, three four, five six, seven eight';
    expect(checkIdeas(t, l).map((x) => x.from)).toEqual(['one two']); expect(checkIdeas(`${t} ${'word '.repeat(12)}`, l)).toHaveLength(2); expect(checkIdeas(`${t} ${'word '.repeat(40)}`, l)).toHaveLength(3);
  });
  it('ends a part the way it ended before', () => { expect(checkIdeas(D, [idea('make it good', 'make it warm and short.')])[0]!.to).toBe('make it warm and short'); expect(checkIdeas(D, [idea('make it good.', 'make it warm and short.')])[0]!.to).toBe('make it warm and short.'); });
  it('fits into the middle of a sentence', () => {
    const t = 'please deploy it , after that let me know. make it nice for Luma', first = (from: string, to: string) => checkIdeas(t, [idea(from, to)])[0]!.to;
    expect(first('after that let me know', 'When it is done, tell me the address')).toBe('when it is done, tell me the address'); expect(first('make it nice', 'Make it calm and short')).toBe('Make it calm and short');
    expect(first('nice for', 'Luma should look calm for')).toBe('Luma should look calm for'); expect(first('after that let me know', 'I want the address after that')).toBe('I want the address after that'); expect(first('after that let me know', 'URL and steps after that')).toBe('URL and steps after that');
  });
  it('does not say twice what stands beside it', () => { const t = 'یه برنامه سفر خوب به یزد برام بچین'; expect(checkIdeas(t, [idea('یه برنامه سفر خوب', 'یه برنامه روزانه برای سفر به یزد، با غذاهای محلی')])[0]!.from).toBe('یه برنامه سفر خوب به یزد'); expect(checkIdeas('please write a nice poem', [idea('a nice poem', 'please write a warm, short poem')])[0]!.from).toBe('please write a nice poem'); expect(checkIdeas(t, [idea('یه برنامه سفر خوب', 'یه برنامهٔ روز به روز با غذاهای محلی برای سفر')])).toHaveLength(1); expect(checkIdeas(t, [idea('یه برنامه سفر خوب به یزد', 'یه برنامه روزانه برای سفر به یزد با غذاهای محلی')])).toHaveLength(1); });
  it('leaves greetings, short replies and commands alone', () => { for (const s of ['hi', 'thanks a lot!', 'yes please', '/compact keep the prices and names', 'سلام خوبی؟']) expect(worthReading(s), s).toBe(false); expect(worthReading(D)).toBe(true); expect(worthReading('یه برنامه غذایی خوب بنویس')).toBe(true); });
});
describe('sentence by sentence', () => {
  const list = (s: string) => sentences(s).map((x) => x.text);
  it('finds the sentences and their places', () => {
    const t = 'Write a post. Make it good !  Add 3.5 cups, e.g. of milk\n\n1. First thing\nیه متن بنویس؟ کوتاه باشه';
    expect(list(t)).toEqual(['Write a post.', 'Make it good !', 'Add 3.5 cups, e.g. of milk', '1. First thing', 'یه متن بنویس؟', 'کوتاه باشه']);
    for (const s of sentences(t)) expect(t.slice(s.from, s.to)).toBe(s.text);
    expect(list('Really?! "Yes." Wait ...\n...\n')).toEqual(['Really?!', '"Yes."', 'Wait ...']); expect(list('')).toEqual([]); expect(list(' \n ')).toEqual([]);
  });
  it('reads a sentence once, and again only when its words change', () => {
    const read = new Set(sentences('Write a post about coffee. Make it good').map((s) => s.key)), left = (s: string) => unread(s, read).map((x) => x.text);
    expect(left('Write a post about coffee. Make it good')).toEqual([]); expect(left('Write a post  about coffee.\nMake it good!')).toEqual([]);
    expect(left('Write a post about coffee. Make it good. Add a recipe')).toEqual(['Add a recipe']); expect(left('Write a post about tea. Make it good')).toEqual(['Write a post about tea.']); expect(left('Make it good and short')).toEqual(['Make it good and short']);
  });
  it('knows every sentence an improved part stands in, also half of one', () => {
    const t = 'Hello there. Let light pass while thinking. Where it finds a target, it dims and then it goes on. Bye now';
    expect(around(t, 'while thinking. Where it finds a target, it dims')).toEqual(['let light pass while thinking', 'where it finds a target, it dims and then it goes on']); expect(around(t, 'Hello there.')).toEqual(['hello there']); expect(around(t, 'not in it')).toEqual([]);
  });
  it('takes nothing out of a sentence that was read before', () => {
    const t = 'Write some nice stuff for us. Add some more stuff about brewing.', only = [sentences(t)[1]!.key], l = [idea('some nice stuff', 'a warm welcome text'), idea('some more stuff about brewing', 'three simple ways to brew at home'), idea('for us. Add some', 'for us. Then add')];
    expect(checkIdeas(t, l, only).map((x) => x.from)).toEqual(['some more stuff about brewing']); expect(checkIdeas(t, l)[0]!.from).toBe('some nice stuff');
  });
});
describe('the end of the sentence', () => {
  it('gives only the last words of the last line to repeat', () => { expect(tailOf('First line\nwrite a list of ten very good short names for my')).toBe('ten very good short names for my'.split(' ').length === 7 ? 'of ten very good short names for my' : ''); expect(tailOf('one two ')).toBe('one two '); });
  it('takes what comes behind them', () => {
    expect(addedTo('the pros and co', 'the pros and cons of each option')).toBe('ns of each option'); expect(addedTo('works in simple', 'Works in simple terms.')).toBe(' terms'); expect(addedTo('works in simple ', 'works in simple terms')).toBe('terms');
    expect(addedTo('بدون وس', 'بدون وسیله باشه')).toBe('یله باشه'); expect(addedTo('please explain how a pump works in', 'pump works in winter')).toBe(' winter'); expect(addedTo('works in', '"works in winter"')).toBe(' winter');
  });
  it('gives nothing when nothing fits', () => { for (const [t, s] of [['my name is', 'my name is'], ['my name is', 'my name is.'], ['my name is', 'my name is [name]'], ['my name is', 'I am Claude'], ['tell me', `tell me ${'a '.repeat(80)}`], ['tell me', '']] as const) expect(addedTo(t, s), s).toBe(''); });
  it('knows when there is something to finish', () => { for (const s of ['Can you compare these', 'خلاصه این متن رو در', 'Done. Now make it']) expect(unfinished(s), s).toBe(true); for (const s of ['Hello', 'Is it done?', 'Finished sentence.', 'آماده است؟', 'A line\nnext', '/compact keep all']) expect(unfinished(s), s).toBe(false); });
});
