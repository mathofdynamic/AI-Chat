import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { moment, nextRun, readWhen, sayRule, validRule, wall, type Rule } from '../shared/schedule';
import type { AppEvent, ChatMessage, SendRequest } from '../shared/types';

process.env.AICHAT_DATA = mkdtempSync(join(tmpdir(), 'aichat-schedule-'));
process.env.AICHAT_RETRY_MS = '30';
const db = await import('../server/db');
const c = await import('../server/control');
const s = await import('../server/schedule');
const T = 'Asia/Tehran', B = 'Europe/Berlin', at = (x: string) => Date.parse(x), wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('when it runs', () => {
  it('reads the clock of a zone, also around summer time', () => {
    expect(moment(2026, 12, 30, 8, 0, T)).toBe(at('2026-12-30T04:30:00Z'));
    expect(moment(2026, 7, 1, 8, 0, B)).toBe(at('2026-07-01T06:00:00Z'));
    const gap = wall(moment(2026, 3, 29, 2, 30, B), B); // 02:30 does not exist that night
    expect([gap.d, gap.h]).toEqual([29, 3]);
  });
  it('finds the next time', () => {
    const day = { kind: 'week', days: [0, 1, 2, 3, 4, 5, 6], time: '08:00' } as Rule, now = at('2026-12-29T10:00:00Z');
    expect(nextRun(day, T, now)).toBe(at('2026-12-30T04:30:00Z'));
    expect(nextRun(day, T, at('2026-12-30T04:29:59Z'))).toBe(at('2026-12-30T04:30:00Z'));
    expect(nextRun(day, T, at('2026-12-30T04:30:00Z'))).toBe(at('2026-12-31T04:30:00Z'));
    expect(nextRun({ kind: 'week', days: [6], time: '09:00' }, T, now)).toBe(at('2027-01-02T05:30:00Z'));
    expect(nextRun({ kind: 'month', day: 31, time: '09:00' }, 'UTC', at('2027-02-01T00:00:00Z'))).toBe(at('2027-02-28T09:00:00Z'));
    expect(nextRun({ kind: 'month', day: 1, time: '09:00' }, 'UTC', at('2026-12-29T00:00:00Z'))).toBe(at('2027-01-01T09:00:00Z'));
    expect(nextRun({ kind: 'once', at: '2026-12-29T08:00' }, T, now)).toBeNull();
    expect(nextRun({ kind: 'every', minutes: 30 }, T, 100 * 60_000, 0)).toBe(120 * 60_000);
  });
  it('keeps a daily time through summer time', () => {
    const r = { kind: 'week', days: [0, 1, 2, 3, 4, 5, 6], time: '08:00' } as Rule;
    let t = at('2026-03-27T12:00:00Z');
    for (let i = 0; i < 5; i++) { t = nextRun(r, B, t)!; expect(wall(t, B).h).toBe(8); }
  });
  it('reads what the model writes', () => {
    const now = at('2026-12-29T10:00:20Z');
    expect(readWhen({ in: '20 minutes' }, 'reminder', 'UTC', now)).toEqual({ kind: 'once', at: '2026-12-29T10:21' });
    expect(readWhen({ in: 90 }, 'reminder', 'UTC', now)).toEqual({ kind: 'once', at: '2026-12-29T11:31' });
    expect(readWhen({ at: '09:00' }, 'task', 'UTC', now)).toEqual({ kind: 'once', at: '2026-12-30T09:00' });
    expect(readWhen({ at: '2026-12-30 18:00' }, 'task', 'UTC', now)).toEqual({ kind: 'once', at: '2026-12-30T18:00' });
    expect(readWhen({ every: 'day', at: '8:00' }, 'task', T, now)).toEqual({ kind: 'week', days: [0, 1, 2, 3, 4, 5, 6], time: '08:00' });
    expect(readWhen({ every: 'week', on: ['sat', 'Monday'], at: '08:00' }, 'task', T, now)).toEqual({ kind: 'week', days: [1, 6], time: '08:00' });
    expect(readWhen({ every: 'weekday', at: '07:30' }, 'task', T, now)).toEqual({ kind: 'week', days: [1, 2, 3, 4, 5], time: '07:30' });
    expect(readWhen({ every: 'week', at: '08:00' }, 'task', T, now)).toEqual({ kind: 'week', days: [2], time: '08:00' });
    expect(readWhen({ every: 'month', day: 1, at: '09:00' }, 'task', T, now)).toEqual({ kind: 'month', day: 1, time: '09:00' });
    expect(readWhen({ every: '2 hours' }, 'task', T, now)).toEqual({ kind: 'every', minutes: 120 });
    for (const w of [undefined, {}, { every: '5 minutes' }, { every: 'week', on: ['blursday'], at: '08:00' }, { every: 'day', at: '25:00' }, { at: '2026-02-30T10:00' }, { in: 'soon' }]) expect(() => readWhen(w, 'task', T, now), JSON.stringify(w)).toThrow();
  });
  it('says it in both languages', () => {
    expect(sayRule({ kind: 'week', days: [6, 0], time: '08:00' })).toBe('Every Sunday and Saturday at 08:00'.replace('Sunday and Saturday', 'Saturday and Sunday'));
    expect(sayRule({ kind: 'week', days: [6, 0], time: '08:00' }, true)).toBe('هر شنبه و یکشنبه، ساعت 08:00');
    expect(sayRule({ kind: 'every', minutes: 120 })).toBe('Every 2 hours');
    expect(validRule({ kind: 'every', minutes: 1 }, 'task')).toBeNull();
    expect(validRule({ kind: 'every', minutes: 1 }, 'reminder')).toEqual({ kind: 'every', minutes: 1 });
  });
});

/* A stand-in for the model. */
let say: (n: number) => { text?: string; error?: string; kind?: any; app?: any[] } = () => ({ text: 'Two tasks are open.' });
const live = new Set<string>(), sent: any[] = [];
let n = 0, clock = 1;
const news: AppEvent[] = [];
const send = (r: SendRequest, inner?: { parts?: any[] }) => {
  const t = db.threads.get(r.threadId!)!; let parent = r.parentId;
  if (inner?.parts) { const u: ChatMessage = { id: db.newId(), threadId: t.id, parentId: parent, role: 'user', parts: inner.parts, metadata: {}, created: clock++ }; db.messages.save(u); parent = u.id; }
  const m: ChatMessage = { id: db.newId(), threadId: t.id, parentId: parent, role: 'assistant', parts: [], metadata: { status: 'streaming', model: r.models[0]! }, created: clock++ };
  db.messages.save(m); db.threads.update(t.id, { leaf: m.id }); live.add(m.id); sent.push({ r, inner });
  setTimeout(() => { const a = say(n++); m.metadata.status = a.error ? 'error' : 'done'; if (a.error) Object.assign(m.metadata, { error: a.error, errorKind: a.kind ?? 'other' }); if (a.app) m.metadata.app = a.app; m.parts = [{ type: 'text', text: a.text ?? '' }]; s.keepQuiet(m); db.messages.save(m); live.delete(m.id); }, 10);
  return { thread: t, messages: [m] };
};
const link = { send, emit: (e: AppEvent) => { news.push(e); }, running: (id: string) => [...live].filter((x) => db.messages.get(x)?.threadId === id), stop: () => {} };
c.connect(link as any); s.connectSchedules({ ...link, stop: () => {} } as any);
db.saveEndpoints([{ id: 'x1', name: 'Test', baseURL: 'http://127.0.0.1:1', apiKey: '', models: ['m'] }]);
db.saveSettings({ defaultModel: 'x1:m' });
const day = { kind: 'week', days: [0, 1, 2, 3, 4, 5, 6], time: '08:00' };

describe('running', () => {
  beforeEach(() => { db.db.exec('DELETE FROM schedules; DELETE FROM threads; DELETE FROM notices'); sent.length = 0; n = 0; say = () => ({ text: '**Two** tasks are [open](https://x.y).' }); });
  it('sends the task, keeps one chat, and tells the user', async () => {
    const x = s.saveSchedule({ title: 'Morning', text: 'Summarise', rule: day, zone: T });
    expect(x.next).toBeGreaterThan(Date.now());
    await s.start(x.id); await s.start(x.id);
    const now = db.schedules.get(x.id)!;
    expect(now.state).toBe('done');
    expect(db.threads.list().map((t) => t.title)).toEqual(['Morning']);
    expect(db.messages.list(now.threadId!)).toHaveLength(4);
    expect(db.notices.list()[0]).toMatchObject({ title: 'Morning', body: 'Two tasks are open.', path: `/c/${now.threadId}` });
  });
  it('opens a new chat each time when asked to', async () => {
    const x = s.saveSchedule({ title: 'News', text: 'x', rule: day, into: 'new' });
    await s.start(x.id); await s.start(x.id);
    expect(db.threads.list()).toHaveLength(2);
  });
  it('stays quiet when there is nothing new', async () => {
    say = () => ({ text: 'Nothing changed. {{nothing-new}}' });
    const x = s.saveSchedule({ title: 'Watch', text: 'x', rule: day, tell: 'needed' });
    await s.start(x.id);
    expect(db.notices.list()).toHaveLength(0);
    expect(db.messages.list(db.schedules.get(x.id)!.threadId!).at(-1)!.parts[0].text).toBe('Nothing changed.');
  });
  it('tries again once, then says so', async () => {
    say = (i) => (i ? { text: 'Fine now.' } : { error: 'Overloaded' });
    const x = s.saveSchedule({ title: 'A', text: 'x', rule: day });
    await s.start(x.id);
    expect(db.schedules.get(x.id)).toMatchObject({ state: 'done', fails: 0 });
    say = () => ({ error: 'Overloaded' });
    await s.start(x.id);
    expect(db.schedules.get(x.id)).toMatchObject({ state: 'failed', error: 'Overloaded', fails: 1 });
    expect(db.notices.list()[0]!.bad).toBe(true);
  });
  it('pauses after five failures in a row, and does not retry a missing sign-in', async () => {
    say = () => ({ error: '401', kind: 'auth' });
    const x = s.saveSchedule({ title: 'A', text: 'x', rule: day });
    for (let i = 0; i < 5; i++) await s.start(x.id);
    expect(sent).toHaveLength(5);
    expect(db.schedules.get(x.id)).toMatchObject({ on: false, next: null });
  });
  it('says when something waits for approval', async () => {
    say = () => ({ text: 'Prepared.', app: [{ do: 'tool', state: 'waiting', label: 'Create task' }] });
    const x = s.saveSchedule({ title: 'A', text: 'x', rule: day });
    await s.start(x.id);
    expect(db.notices.list()[0]).toMatchObject({ title: 'A: needs your approval', body: 'Create task' });
  });
  it('does a missed one once, and a single one only once', async () => {
    const x = s.saveSchedule({ title: 'Late', text: 'x', rule: day }), y = s.saveSchedule({ title: 'Call Sara', kind: 'reminder', text: 'Call Sara', rule: { kind: 'once', at: '2099-01-01T08:00' } });
    db.schedules.patch(x.id, { next: Date.now() - 3 * 86_400_000 }); db.schedules.patch(y.id, { next: Date.now() - 1000 });
    s.startClock(); await wait(400); s.stopClock();
    expect(sent).toHaveLength(1);
    expect(sent[0].inner.parts[0].data.late).toBeTruthy();
    expect(db.schedules.get(x.id)!.next).toBeGreaterThan(Date.now());
    expect(db.schedules.get(y.id)).toMatchObject({ on: false, next: null, state: 'done' });
    expect(db.notices.list().map((q) => q.title).sort()).toEqual(['Call Sara', 'Late']);
  });
  it('sees its last results only', () => {
    const run = (i: number) => [{ role: 'user', parts: [{ type: 'data-schedule', data: { title: 'A', when: '', tell: 'needed' } }, { type: 'text', text: String(i) }] }, { role: 'assistant', parts: [] }], path = Array.from({ length: 9 }, (_, i) => run(i)).flat().slice(0, -1) as any;
    expect(s.recentRuns(path)).toHaveLength(7);
    expect(s.schedulePrompt(path)).toContain('{{nothing-new}}');
    expect(s.recentRuns([...path, { role: 'assistant', parts: [] }, { role: 'user', parts: [{ type: 'text', text: 'thanks' }] }] as any)).toHaveLength(19);
  });
  it('is on time with a reminder while tasks are running', async () => {
    const slow = [1, 2, 3].map((i) => s.saveSchedule({ title: `T${i}`, text: 'x', rule: day })), r = s.saveSchedule({ title: 'Now', kind: 'reminder', text: 'Now', rule: day });
    const all = slow.map((x) => s.start(x.id)); await s.start(r.id);
    expect(db.notices.list().map((q) => q.title)).toEqual(['Now']);
    await Promise.all(all);
  });
  it('uses the clock of the user, not of the computer', () => {
    db.saveZone(T); expect(s.saveSchedule({ title: 'Z', text: 'x', rule: day })).toMatchObject({ zone: T }); db.saveZone(B); expect(db.schedules.list()[0]!.zone).toBe(T);
  });
  it('refuses what cannot run', () => {
    for (const p of [{ text: 'x' }, { rule: day }, { text: 'x', rule: { kind: 'once', at: '2020-01-01T08:00' } }, { text: 'x', rule: { kind: 'every', minutes: 5 } }]) expect(() => s.saveSchedule(p)).toThrow();
  });
});

describe('from a chat', () => {
  const thread = () => db.threads.create({ title: 'Here', model: 'x1:m' });
  const card = (t: any, lines: object[]) => { const m: ChatMessage = { id: db.newId(), threadId: t.id, parentId: null, role: 'assistant', parts: [{ type: 'text', text: `Prepared.\n\n\`\`\`app\n${lines.map((l) => JSON.stringify(l)).join('\n')}\n\`\`\`` }], metadata: { status: 'done' }, created: clock++ }; c.keepActions(m, t, [], db.getSettings()); db.messages.save(m); return m; };
  beforeEach(() => db.db.exec('DELETE FROM schedules'));
  it('waits for approval, can be undone, changed and deleted', () => {
    const t = thread(), m = card(t, [{ do: 'schedule', title: 'Morning', task: 'Summarise my tasks', when: { every: 'day', at: '08:00' }, notify: 'needed', web: true }]);
    expect(m.metadata.app![0]).toMatchObject({ do: 'schedule', state: 'waiting', label: 'Morning', to: 'Every day at 08:00', text: 'Summarise my tasks' });
    expect(db.schedules.list()).toHaveLength(0);
    c.decide(m.id, [0]);
    expect(db.schedules.list()[0]).toMatchObject({ title: 'Morning', tell: 'needed', search: true, on: true });
    const e = card(t, [{ do: 'schedule', schedule: 'morning', when: { every: 'day', at: '09:00' } }]);
    c.decide(e.id, [0]);
    expect(db.schedules.list()[0]).toMatchObject({ rule: { time: '09:00' }, text: 'Summarise my tasks' });
    c.undoAction(e.id, 0);
    expect(db.schedules.list()[0]!.rule).toMatchObject({ time: '08:00' });
    const d = card(t, [{ do: 'delete', what: 'schedule', name: 'Morning' }]);
    expect(d.metadata.app![0]!.danger).toBe(true);
    c.undoAction(m.id, 0);
    expect(db.schedules.list()).toHaveLength(0);
  });
  it('makes a reminder, and explains what is wrong', () => {
    const m = card(thread(), [{ do: 'schedule', title: 'Call Ali', remind: 'به علی زنگ بزن', when: { in: '20 minutes' } }, { do: 'schedule', title: 'X', task: 'y', when: { every: '2 minutes' } }]);
    c.decide(m.id, [0]);
    expect(db.schedules.list()).toMatchObject([{ kind: 'reminder', text: 'به علی زنگ بزن' }]);
    expect(m.metadata.app![1]).toMatchObject({ state: 'failed', error: 'Every 15 minutes is the most often.' });
  });
});
