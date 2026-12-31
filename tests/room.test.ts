import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { ChatMessage } from '../shared/types';
import { DEFAULT_SETTINGS } from '../shared/types';
import { compactCommand, limitOf, restOf, summaryAt, tokens } from '../shared/room';

const dir = mkdtempSync(join(tmpdir(), 'aichat-room-'));
process.env.AICHAT_DATA = dir;
const { messages, threads } = await import('../server/db');
const { readNext, roomNow, toModelMessages } = await import('../server/generate');
const { cutPoint, noteWindow, pieces, sizeInError, tooLong, undoCompact, windowOf } = await import('../server/room');
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const en = 'The harbour was quiet when the last ferry came in, and the two of them walked along the wall talking about the price of bread, the new school, and whether the rain would hold off until Sunday. ';
const fa = 'بندر آرام بود که آخرین کشتی رسید و آن دو کنار دیوار قدم می‌زدند و دربارهٔ قیمت نان و مدرسهٔ تازه حرف می‌زدند و اینکه آیا باران تا یکشنبه صبر می‌کند یا نه. ';
const code = 'export function add(a: number, b: number) {\n  const total = a + b;\n  return total > 10 ? { total, big: true } : { total };\n}\n';
let n = 0;
const say = (role: 'user' | 'assistant', text: string, more: Partial<ChatMessage> = {}): ChatMessage => ({ id: `m${++n}`, threadId: 't', parentId: null, role, parts: [{ type: 'text', text }], metadata: {}, created: n, ...more });
const chat = (turns: number, size = 20) => Array.from({ length: turns }, (_, i) => [say('user', `Q${i} ${en.repeat(size)}`), say('assistant', `A${i} ${en.repeat(size)}`)]).flat();
const short = (text = 'NOTES'): any => ({ text, at: 1, count: 2, before: 9, after: 3, auto: false });
const flat = (p: ChatMessage[]) => JSON.stringify(toModelMessages(p));

describe('how much a chat holds', () => {
  // The numbers Claude itself counted for a hundred repetitions of these texts.
  it.each([['English', en, 5700], ['Persian', fa, 10700], ['code', code, 4600]])('counts %s within 15 percent', (_, t, real) => { const x = tokens(t.repeat(100)); expect(Math.abs(x / real - 1), String(x)).toBeLessThan(0.15); });
  it('summarises well before the plan suffers, and leaves room for the answer', () => {
    expect(DEFAULT_SETTINGS).toMatchObject({ compact: true, compactAt: 'normal', predict: true });
    expect(limitOf({ compact: true, compactAt: 'normal' }, 1_000_000)).toBe(200_000); expect(limitOf({ compact: true, compactAt: 'late' }, 1_000_000)).toBe(800_000);
    expect(limitOf({ compact: true, compactAt: 'normal' }, 32_000)).toBe(25_600); expect(limitOf({ compact: false, compactAt: 'early' }, 1_000_000)).toBe(1_000_000);
  });
  it('learns what a model can hold', () => { expect(windowOf('claude:claude-opus-5-6')).toBe(200_000); noteWindow('claude:claude-opus-5-6', 1_000_000); noteWindow('claude:claude-opus-5-6', undefined); expect(windowOf('claude:claude-opus-5-6')).toBe(1_000_000); expect(windowOf('local:x')).toBe(128_000); });
  it('knows the errors for a chat that is too long', () => {
    for (const e of ['Prompt is too long', 'prompt is too long: 1204123 tokens > 1000000 maximum', "This model's maximum context length is 8192 tokens. However, you requested 9000", 'context_length_exceeded', "Codex ran out of room in the model's context window", 'the request exceeds the available context size']) expect(tooLong(e), e).toBe(true);
    for (const e of ['Usage limit reached', '429 too many requests', 'rate limit: too many tokens per minute', 'fetch failed', 'Please sign in again']) expect(tooLong(e), e).toBe(false);
    expect(sizeInError("This model's maximum context length is 8192 tokens. However, you requested 9000")).toBe(8192); expect(sizeInError('prompt is too long: 1204123 tokens > 1,000,000 maximum')).toBe(1_000_000); expect(sizeInError('too long')).toBeUndefined();
  });
});

describe('where the summary ends', () => {
  it('keeps the newest exchanges word for word', () => { const c = chat(12); expect(cutPoint(c)).toBe(19); expect(cutPoint([...c, say('user', 'and now?')])).toBe(19); });
  it('keeps nothing when the newest exchange is what fills the chat', () => { expect(cutPoint([...chat(3, 2), ...chat(1, 900)])).toBe(7); });
  it('has nothing to do in an empty chat or before the first answer', () => { expect(cutPoint([])).toBe(-1); expect(cutPoint([say('user', en.repeat(500))])).toBe(-1); });
  it('never cuts inside a task that still goes on', () => { const c = chat(6); c.push(say('user', 'do it'), say('assistant', en), { ...say('user', ''), parts: [{ type: 'data-results', data: { items: [] } }] }); const cut = cutPoint(c); expect(cut).toBeLessThan(12); expect(c[cut]!.role).toBe('assistant'); });
  it('does not summarise its own notes again', () => { const t = threads.create({ model: 'claude:claude-opus-5-6' }); let parent: string | null = null; for (const m of chat(12)) { messages.save({ ...m, threadId: t.id, parentId: parent, ...(m.parts[0].text.startsWith('A9 ') && { metadata: { compact: short(en.repeat(60)) } }) }); parent = m.id; } threads.update(t.id, { leaf: parent }); expect(roomNow(t.id)!.can).toBe(true); const s = threads.create({ model: 'claude:claude-opus-5-6' }); parent = null; for (const m of chat(12, 2)) { messages.save({ ...m, threadId: s.id, parentId: parent, ...(m.parts[0].text.startsWith('A9 ') && { metadata: { compact: short(en.repeat(60)) } }) }); parent = m.id; } threads.update(s.id, { leaf: parent }); expect(roomNow(s.id)!.can).toBe(false); });
  it('goes on from an earlier summary', () => { const c = chat(12); c[5]!.metadata.compact = short(); expect(cutPoint(c)).toBeGreaterThan(5); c[23]!.metadata.compact = short(); expect(cutPoint(c)).toBe(-1); });
});

describe('what the model gets', () => {
  it('reads the notes instead of the older part, and the rest in full', () => { const c = chat(4, 1); c[3]!.metadata.compact = short('The boat is called Mina'); const t = flat(c); expect(t).toContain('The boat is called Mina'); expect(t).not.toMatch(/[QA][01] /); expect(t).toMatch(/Q2 .*A2 .*Q3 .*A3 /); expect(summaryAt(c)).toBe(3); });
  it('uses only the newest notes', () => { const c = chat(4, 1); c[1]!.metadata.compact = short('OLD'); c[5]!.metadata.compact = short('NEW'); expect(flat(c)).toContain('NEW'); expect(flat(c)).not.toContain('OLD'); });
  it('counts pictures on, so their numbers stay the same', () => { const pic = { type: 'file', filename: 'b.png', mediaType: 'image/png', url: 'data:image/png;base64,AAAA' }, c = [{ ...say('user', ''), parts: [pic, pic] }, say('assistant', 'ok', { metadata: { compact: short() } }), { ...say('user', ''), parts: [pic] }]; expect(flat(c)).toContain('Image 3:'); expect(flat(c)).not.toContain('Image 1:'); });
  it('takes a summary back, on the message that carries it', () => {
    const t = threads.create({ model: 'claude:claude-opus-5-6' }); let parent: string | null = null;
    for (const m of chat(5)) { messages.save({ ...m, threadId: t.id, parentId: parent }); parent = m.id; }
    threads.update(t.id, { leaf: parent }); const before = roomNow(t.id)!; expect(before.can).toBe(true); expect(before.talk).toBeGreaterThan(8000);
    const cut = messages.path(t.id, parent)[7]!; cut.metadata.compact = short(); messages.save(cut); expect(roomNow(t.id)!.talk).toBeLessThan(before.talk / 3);
    expect(undoCompact(cut.id)!.metadata.compact).toBeUndefined(); expect(roomNow(t.id)!.talk).toBe(before.talk); expect(undoCompact(cut.id)).toBeUndefined();
  });
  it('trusts what the model counted over the estimate', () => {
    const t = threads.create({ model: 'claude:claude-opus-5-6' }), [q, a] = chat(1); messages.save({ ...q!, threadId: t.id }); messages.save({ ...a!, threadId: t.id, parentId: q!.id, metadata: { size: 90_000, startedAt: 5 } }); threads.update(t.id, { leaf: a!.id });
    const r = roomNow(t.id)!; expect(r.used).toBeGreaterThan(90_000); expect(r.used).toBeLessThan(93_000);
  });
  it('splits a long text without losing any of it', () => { const texts = ['a '.repeat(5000), 'b', 'c '.repeat(40_000)], p = pieces(texts, 6000); expect(p.join('').replace(/\s/g, '')).toBe(texts.join('').replace(/\s/g, '')); for (const x of p) expect(tokens(x)).toBeLessThanOrEqual(6100); });
});

describe('the next message', () => {
  it('reads the guess and the ideas', () => { expect(readNext('NEXT: make the second one shorter\nWhat does it cost?\n- Who is it for?\n3. When is it due?')).toEqual({ next: 'make the second one shorter', ideas: ['What does it cost?', 'Who is it for?', 'When is it due?'] }); expect(readNext('**NEXT:** "آره، همین رو بفرست"').next).toBe('آره، همین رو بفرست'); });
  it('leaves out gaps to fill in, essays and doubles', () => { expect(readNext('NEXT: My budget is [amount]').next).toBe(''); expect(readNext(`NEXT: ${'long '.repeat(60)}`).next).toBe(''); expect(readNext('NEXT: Show me a chart\nShow me a chart.\nAnother one?').ideas).toEqual(['Another one?']); expect(readNext('One question?\nTwo questions?')).toEqual({ next: '', ideas: ['One question?', 'Two questions?'] }); });
  it('goes on from what is typed', () => { expect(restOf('Make it shorter', '')).toBe('Make it shorter'); expect(restOf('Make it shorter', 'make ')).toBe('it shorter'); expect(restOf('Make it shorter', 'more')).toBe(''); expect(restOf('Make it', 'Make it')).toBe(''); expect(restOf('یک نمونه بده', 'يک ن')).toBe('مونه بده'); });
  it('knows the command', () => { expect(compactCommand('/compact')).toEqual({ keep: '' }); expect(compactCommand(' /Compact keep the prices ')).toEqual({ keep: 'keep the prices' }); expect(compactCommand('/خلاصه قیمت‌ها بماند')).toEqual({ keep: 'قیمت‌ها بماند' }); expect(compactCommand('/compactor')).toBeNull(); expect(compactCommand('please /compact')).toBeNull(); });
});
