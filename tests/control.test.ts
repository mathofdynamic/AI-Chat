import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { readSetting, SPECS, sayValue, type Lookup } from '../shared/control';
import { DEFAULT_SETTINGS, type ChatMessage, type SendRequest, type Thread } from '../shared/types';

process.env.AICHAT_DATA = mkdtempSync(join(tmpdir(), 'aichat-control-'));
const db = await import('../server/db');
const c = await import('../server/control');
const by: Lookup = { models: [{ id: 'claude:claude-opus-5-6', name: 'Opus 5.6' }], styles: [{ id: 'normal', name: 'Normal' }, { id: 'concise', name: 'Concise' }], components: ['Quiz'] };

describe('settings', () => {
  it('covers every setting, and every default is allowed', () => {
    expect(Object.keys(SPECS).sort()).toEqual(Object.keys(DEFAULT_SETTINGS).sort());
    for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) expect(readSetting(k, v, by), k).toEqual({ value: v });
  });
  it('refuses what is not allowed', () => {
    for (const [k, v] of [['theme', 'pink'], ['accent', 'red; }'], ['textSize', 'big'], ['nothing', 1], ['__proto__', {}], ['constructor', 1], ['memory', 'maybe'], ['defaultModel', 'gpt-9'], ['disabledComponents', ['Nope']], ['about', { a: 1 }]] as const) expect(readSetting(k, v, by), k).toHaveProperty('error');
    expect(readSetting('textSize', 99, by)).toEqual({ value: 21 });
    expect(readSetting('defaultModel', 'opus 5.6', by)).toEqual({ value: 'claude:claude-opus-5-6' });
    expect(sayValue('theme', 'dark', by, true)).toBe('تیره');
  });
});

/* A small stand-in for the models: it answers what each test tells it to. */
let say: (thread: Thread, asked: ChatMessage) => { text: string; ms?: number };
const live = new Map<string, string>(), log: string[] = [];
let clock = 1;
const put = (thread: string, role: 'user' | 'assistant', parts: any[], metadata: any = {}): ChatMessage => {
  const t = db.threads.get(thread)!, m: ChatMessage = { id: db.newId(), threadId: thread, parentId: t.leaf, role, parts, metadata, created: clock++ };
  db.messages.save(m); db.threads.update(thread, { leaf: m.id }); return m;
};
const finish = (m: ChatMessage) => { const t = db.threads.get(m.threadId)!; m.metadata.status = 'done'; c.keepActions(m, t, db.messages.path(t.id, m.parentId), db.getSettings()); db.messages.save(m); live.delete(m.id); if (m.metadata.app) c.begin(m.id); };
const send = (r: SendRequest, inner?: { parts?: any[]; root?: string }) => {
  const t = db.threads.get(r.threadId!)!, user = put(t.id, 'user', inner?.parts ?? [{ type: 'text', text: r.text }], inner?.root ? { root: inner.root } : {});
  const m = put(t.id, 'assistant', [], { model: r.models[0], status: 'streaming', root: inner?.root ?? user.id, ui_level: r.ui }), a = say(t, user);
  live.set(m.id, t.id); log.push(t.title);
  setTimeout(() => { const now = db.messages.get(m.id); if (!now || !live.has(m.id)) return; now.parts = [{ type: 'text', text: a.text }]; finish(now); }, a.ms ?? 20);
  return { thread: db.threads.get(t.id)!, messages: [user, m] };
};
c.connect({ send, emit: () => {}, running: (id) => [...live].filter(([, t]) => t === id).map(([m]) => m), stop: (ids) => ids.forEach((i) => { const m = db.messages.get(i); if (m) { m.metadata.status = 'stopped'; db.messages.save(m); } live.delete(i); }) });
const chat = (title: string) => db.threads.create({ title, titleSource: 'user', model: 'claude:claude-opus-5-6' });
const block = (...x: object[]) => `Fine.\n\n\`\`\`app\n${x.map((y) => JSON.stringify(y)).join('\n')}\n\`\`\``;
const ask = (t: Thread, text: string, ...at: Thread[]) => send({ threadId: t.id, parentId: null, text, models: ['claude:claude-opus-5-6'], search: false, style: 'normal', ui: 'auto' }, { parts: [{ type: 'text', text }, ...at.map((x) => ({ type: 'data-chat', data: { id: x.id, title: x.title } }))] }).messages[1]!;
const calm = async (...ids: string[]) => { await new Promise((r) => setTimeout(r, 40)); for (let i = 0; i < 100 && ids.some((id) => c.busy(id)); i++) await new Promise((r) => setTimeout(r, 40)); };
const last = (t: Thread) => db.messages.get(db.threads.get(t.id)!.leaf!)!;
const words = (m: ChatMessage) => m.parts.map((p) => p.text).join('');
beforeEach(() => { db.threads.removeAll(); live.clear(); log.length = 0; db.saveSettings(DEFAULT_SETTINGS); });

describe('changes', () => {
  it('waits for approval, does only what was ticked, and can be undone', async () => {
    const t = chat('Main'), other = chat('Budget 2027');
    say = () => ({ text: block({ do: 'set', key: 'theme', value: 'dark' }, { do: 'set', key: 'textSize', value: 18 }, { do: 'chat', chat: 'budget 2027', title: 'Money', pinned: true }) });
    const m = ask(t, 'go'); await calm(t.id);
    expect(db.getSettings().theme).toBe('system');
    expect(db.messages.get(m.id)!.metadata.app!.map((n) => n.state)).toEqual(['waiting', 'waiting', 'waiting']);
    c.decide(m.id, [0, 2]);
    expect(db.getSettings()).toMatchObject({ theme: 'dark', textSize: 16 });
    expect(db.threads.get(other.id)).toMatchObject({ title: 'Money', pinned: true });
    expect(db.messages.get(m.id)!.metadata.app!.map((n) => n.state)).toEqual(['done', 'declined', 'done']);
    c.undoAction(m.id, 0); c.undoAction(m.id, 2); c.undoAction(m.id, 1);
    expect(db.getSettings()).toMatchObject({ theme: 'system', textSize: 16 });
    expect(db.threads.get(other.id)).toMatchObject({ title: 'Budget 2027', pinned: false });
    c.decide(m.id, [0, 1, 2]); // an old card cannot be used twice
    expect(db.getSettings().theme).toBe('system');
  });
  it('deletes only after approval, and says what it cannot do', async () => {
    const t = chat('Main'), other = chat('Old');
    say = () => ({ text: block({ do: 'delete', what: 'chat', name: 'Old' }, { do: 'set', key: 'apiKey', value: 'x' }, { do: 'explode' }) });
    const m = ask(t, 'go'); await calm(t.id);
    expect(db.messages.get(m.id)!.metadata.app!.map((n) => [n.state, !!n.danger])).toEqual([['waiting', true], ['failed', false], ['failed', false]]);
    expect(db.threads.get(other.id)).toBeTruthy();
    c.decide(m.id, [0]);
    expect(db.threads.get(other.id)).toBeUndefined();
  });
  it('obeys the switches', async () => {
    db.saveSettings({ control: 'off', talk: false });
    const t = chat('Main'), o = chat('B');
    say = () => ({ text: block({ do: 'set', key: 'theme', value: 'dark' }, { do: 'ask', chat: 'B', message: 'hi' }) });
    const m = ask(t, 'go', o); await calm(t.id);
    expect(db.messages.get(m.id)!.metadata.app!.every((n) => n.state === 'failed')).toBe(true);
    expect(db.threads.get(o.id)!.leaf).toBeNull();
  });
});

describe('chats that talk', () => {
  it('asks a mentioned chat at once, waits, and goes on with the answer', async () => {
    const a = chat('A'), b = chat('B');
    say = (t, u) => (t.id === b.id ? { text: 'It is 42.', ms: 120 } : u.parts[0].type === 'data-results' ? { text: `B says: ${u.parts[0].data.items[0].reply}` } : { text: block({ do: 'ask', chat: b.id.slice(0, 6), message: 'What is it?' }) });
    ask(a, 'ask @B', b); await calm(a.id, b.id);
    expect(words(last(a))).toBe('B says: It is 42.');
    expect(db.messages.path(b.id, db.threads.get(b.id)!.leaf)[0]!.parts[0]).toMatchObject({ type: 'data-from', data: { title: 'A' } });
  });
  it('needs approval for a chat that was not mentioned, and only once', async () => {
    const a = chat('A'), b = chat('B');
    let round = 0;
    say = (t, u) => (t.id === b.id ? { text: 'Yes.' } : u.parts[0].type === 'data-results' && ++round === 2 ? { text: 'Finished.' } : { text: block({ do: 'ask', chat: 'B', message: 'Well?' }) });
    const m = ask(a, 'go'); await calm(a.id, b.id);
    expect(db.threads.get(b.id)!.leaf).toBeNull();
    c.decide(m.id, [0]); await calm(a.id, b.id);
    expect(words(last(a))).toBe('Finished.');
    expect(log.filter((x) => x === 'B')).toHaveLength(2);
  });
  it('waits for a chat that is still working', async () => {
    const a = chat('A'), b = chat('B');
    say = (t, u) => (t.id === b.id ? { text: 'Long work done.', ms: 500 } : u.parts[0].type === 'data-results' ? { text: `Got: ${u.parts[0].data.items[0].reply}` } : { text: block({ do: 'wait', chat: 'B' }) });
    ask(b, 'work'); ask(a, 'wait', b); await calm(a.id, b.id);
    expect(words(last(a))).toBe('Got: Long work done.');
  });
  it('gives a busy chat one question at a time', async () => {
    const a = chat('A'), a2 = chat('A2'), b = chat('B');
    let now = 0, most = 0;
    say = (t, u) => { if (t.id === b.id) { now++; most = Math.max(most, now); setTimeout(() => now--, 90); return { text: `Re: ${u.parts[1].text}`, ms: 90 }; } return u.parts[0].type === 'data-results' ? { text: u.parts[0].data.items[0].reply } : { text: block({ do: 'ask', chat: 'B', message: `from ${t.title}` }) }; };
    ask(a, 'x', b); ask(a2, 'x', b); await calm(a.id, a2.id, b.id);
    expect(most).toBe(1);
    expect([words(last(a)), words(last(a2))]).toEqual(['Re: from A', 'Re: from A2']);
  });
  it('never lets two chats wait for each other', async () => {
    const a = chat('A'), b = chat('B');
    say = (t, u) => (u.parts[0].type === 'data-results' ? { text: `${t.title}: ${u.parts[0].data.items[0].error ?? 'ok'}` } : { text: block({ do: 'ask', chat: t.id === a.id ? 'B' : 'A', message: 'You?' }) });
    put(b.id, 'user', [{ type: 'text', text: 'hi' }, { type: 'data-chat', data: { id: a.id, title: 'A' } }]);
    ask(a, 'go', b); await calm(a.id, b.id);
    expect(words(last(b))).toContain('waiting for an answer from here');
    expect(words(last(a))).toBe('A: ok');
  });
  it('stops at the limit instead of talking for ever', async () => {
    db.saveSettings({ talkLimit: 4 });
    const a = chat('A'), b = chat('B');
    say = (t) => (t.id === b.id ? { text: 'More?' } : { text: block({ do: 'ask', chat: 'B', message: 'More!' }) });
    ask(a, 'go', b); await calm(a.id, b.id);
    expect(log.length).toBeLessThanOrEqual(8);
    expect(last(a).metadata.app!.every((n) => n.state === 'failed')).toBe(true);
  });
  it('starts a new chat for a part of the work, after approval', async () => {
    const a = chat('A');
    say = (t, u) => (t.id !== a.id ? { text: 'Part done.' } : u.parts[0].type === 'data-results' ? { text: 'All done.' } : { text: block({ do: 'start', title: 'Part one', message: 'Do it' }, { do: 'start', title: 'Part two', message: 'Do it too' }) });
    const m = ask(a, 'split'); await calm(a.id);
    expect(db.threads.list()).toHaveLength(1);
    c.decide(m.id, [0, 1]); await calm(a.id);
    expect(db.threads.list().map((t) => t.title).sort()).toEqual(['A', 'Part one', 'Part two']);
    expect(words(last(a))).toBe('All done.');
  });
  it('can be stopped, and does not drag the user back', async () => {
    const a = chat('A'), b = chat('B');
    say = (t) => (t.id === b.id ? { text: 'Late.', ms: 900 } : { text: block({ do: 'ask', chat: 'B', message: 'x' }) });
    const m = ask(a, 'go', b); await new Promise((r) => setTimeout(r, 200));
    c.stopActions(m.id); await calm(a.id, b.id);
    expect(last(a).id).toBe(m.id);
    expect(db.messages.get(m.id)!.metadata.app![0]).toMatchObject({ state: 'failed', error: 'Stopped.' });
  });
  it('hides unmentioned chats from the model but lists their names', () => {
    const a = chat('A'), b = chat('Secret plans');
    put(b.id, 'assistant', [{ type: 'text', text: 'the code is swordfish' }]);
    const p = c.controlPrompt({ settings: db.getSettings(), thread: a, path: [], compare: false });
    expect(p).toContain('Secret plans'); expect(p).not.toContain('swordfish');
  });
});
