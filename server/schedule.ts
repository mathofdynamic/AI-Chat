import { readable } from '../src/lib/segments';
import { nextRun, sayRule, validRule, validZone, wall, type Rule, type Schedule, type Tell } from '../shared/schedule';
import type { AppEvent, ChatMessage, Effort, SendRequest, Thread } from '../shared/types';
import { getSettings, messages, newId, projects, schedules, threads, userZone } from './db';
import { quiet } from './control';
import { findModel } from './providers';
import { notify } from './push';

/**
 * Scheduled tasks. Each one is an ordinary message in an ordinary chat, sent by the clock instead of the user.
 * What was missed while the computer was off is done once, when it is back.
 */
type Inner = { parts?: any[]; root?: string };
let link: { send: (r: SendRequest, inner?: Inner) => { thread: Thread; messages: ChatMessage[] }; emit: (e: AppEvent) => void; stop: (threadId: string) => void };
export const connectSchedules = (l: typeof link) => { link = l; };
const NOTHING = /\s*\{\{\s*nothing[- ]new\s*\}\}\s*/gi;
const RETRY = Number(process.env.AICHAT_RETRY_MS ?? 5 * 60_000), MOST = 5;

export const tellSchedules = () => { const list = schedules.list(); link.emit({ type: 'schedules', schedules: list }); return list; };

/** Checks what comes from the page or from an approved card, and fills in the rest. Throws a sentence. */
export function draft(p: any, old?: Schedule): Schedule {
  const s = getSettings(), kind = (p.kind ?? old?.kind) === 'reminder' ? 'reminder' : 'task', zone = validZone(p.zone) ? p.zone : old?.zone ?? userZone();
  const rule = p.rule === undefined && old ? validRule(old.rule, kind) : validRule(p.rule, kind);
  if (!rule) throw new Error('Choose when it should run.');
  const text = String(p.text ?? old?.text ?? '').trim().slice(0, 12_000), title = String(p.title ?? old?.title ?? '').replace(/\s+/g, ' ').trim().slice(0, 80) || text.replace(/\s+/g, ' ').slice(0, 50);
  if (!text && !(kind === 'reminder' && title)) throw new Error(kind === 'task' ? 'Write what it should do.' : 'Write what to remind you of.');
  const model = findModel(String(p.model ?? old?.model ?? ''))?.id ?? (findModel(s.defaultModel) ? s.defaultModel : ''), on = typeof p.on === 'boolean' ? p.on : old?.on ?? true;
  const changed = !old || JSON.stringify(rule) !== JSON.stringify(old.rule) || zone !== old.zone || on !== old.on, created = old?.created ?? Date.now(), next = !on ? null : changed ? nextRun(rule, zone, Date.now(), created) : old!.next;
  if (on && next === null) throw new Error('That time has already passed.');
  const projectId = 'projectId' in p ? (p.projectId && projects.get(String(p.projectId)) ? String(p.projectId) : null) : old?.projectId ?? null, into = (p.into ?? old?.into) === 'new' ? 'new' : 'same';
  return {
    id: old?.id ?? newId(), title, kind, text: text || title, rule, zone, on, tell: (['always', 'needed', 'never'] as Tell[]).includes(p.tell) ? p.tell : old?.tell ?? 'always', model,
    effort: ['low', 'medium', 'high', 'xhigh', 'max'].includes(p.effort) ? p.effort : old?.effort ?? s.effort, search: typeof p.search === 'boolean' ? p.search : old?.search ?? true,
    projectId, into, threadId: 'threadId' in p ? (p.threadId && threads.get(String(p.threadId)) ? String(p.threadId) : null) : old?.threadId ?? null,
    next, last: old?.last ?? null, state: old?.state ?? 'idle', error: changed ? null : old?.error ?? null, fails: changed ? 0 : old?.fails ?? 0, created,
  };
}
export function saveSchedule(p: any, id?: string): Schedule {
  const old = id ? schedules.get(id) : undefined;
  if (id && !old) throw new Error('This schedule no longer exists.');
  const s = schedules.put(draft(p, old));
  tellSchedules(); plan();
  return s;
}
export function removeSchedule(id: string) { const s = schedules.get(id); going.get(id)?.abort(); schedules.remove(id); if (s) tellSchedules(); return schedules.list(); }

/* ---------- the clock ---------- */
const going = new Map<string, AbortController>();
let timer: ReturnType<typeof setTimeout> | undefined, active = 0;
const queue: (() => void)[] = [];
/** Two at a time, so a busy hour does not use up a plan all at once. */
const slot = async () => { if (active >= 2) await new Promise<void>((r) => queue.push(r)); active++; };
const free = () => { active--; queue.shift()?.(); };

function plan() {
  clearTimeout(timer);
  const next = Math.min(...schedules.list().filter((s) => s.on && s.next).map((s) => s.next!));
  // Looks again every half minute, because a sleeping computer does not count time.
  timer = setTimeout(tick, Math.min(30_000, Math.max(50, next - Date.now())));
  timer.unref?.();
}
function tick() {
  const now = Date.now();
  for (const s of schedules.list()) {
    if (!s.on || !s.next || s.next > now) continue;
    const once = s.rule.kind === 'once', next = once ? null : nextRun(s.rule, s.zone, now, s.created);
    schedules.patch(s.id, { next, on: !once });
    if (!going.has(s.id)) void start(s.id, now - s.next > 10 * 60_000 ? s.next : undefined);
  }
  plan();
}
export function startClock() {
  for (const s of schedules.list()) if (s.state === 'running') { schedules.patch(s.id, { state: 'failed', error: 'The app was restarted while this was running.' }); notify({ title: s.title, body: 'The app was restarted while this was running, so it did not finish.', path: '/schedule', bad: true }); }
  tick();
}
export const stopClock = () => clearTimeout(timer);

export async function start(id: string, late?: number): Promise<void> {
  if (going.has(id)) return;
  const abort = new AbortController();
  going.set(id, abort);
  const was = schedules.patch(id, { state: 'running', last: Date.now(), error: null });
  if (!was) { going.delete(id); return; }
  tellSchedules();
  const quick = was.kind === 'reminder'; // a reminder is on time, whatever else is running
  if (!quick) await slot();
  try {
    const s = schedules.get(id);
    if (!s || abort.signal.aborted) return;
    if (s.kind === 'reminder') notify({ title: s.title, body: s.text === s.title ? '' : s.text, path: '/schedule' });
    else await task(s, abort.signal, late);
    if (schedules.get(id)) schedules.patch(id, { state: 'done', fails: 0 });
  } catch (e) {
    const s = schedules.get(id);
    if (s && abort.signal.aborted) schedules.patch(id, { state: 'idle' });
    else if (s) {
      const fails = s.fails + 1, pause = fails >= MOST && s.on, error = (e as Error).message.slice(0, 300);
      schedules.patch(id, { state: 'failed', error, fails, ...(pause && { on: false, next: null }) });
      notify({ title: s.title, body: pause ? `Paused after ${fails} failed attempts. ${error}` : `This did not work. ${error}`, path: s.threadId ? `/c/${s.threadId}` : '/schedule', bad: true });
    }
  } finally { going.delete(id); if (!quick) free(); tellSchedules(); }
}
export function stopSchedule(id: string) { going.get(id)?.abort(); const t = schedules.get(id)?.threadId; if (t) link.stop(t); }

const nap = (ms: number, signal: AbortSignal) => new Promise<void>((ok, no) => { const end = () => { clearTimeout(t); no(new Error('Stopped.')); }, t = setTimeout(() => { signal.removeEventListener('abort', end); ok(); }, ms); if (signal.aborted) end(); else signal.addEventListener('abort', end, { once: true }); });
/** Chats named with @ in the text. The user wrote or approved it, so they may be used. */
const mentioned = (text: string, not: string) => threads.list().filter((t) => t.id !== not && t.title.length > 1 && text.toLowerCase().includes(`@${t.title.toLowerCase()}`)).slice(0, 6).map((t) => ({ type: 'data-chat', data: { id: t.id, title: t.title } }));

async function task(s: Schedule, signal: AbortSignal, late?: number) {
  const set = getSettings(), model = findModel(s.model) ? s.model : set.defaultModel;
  if (!findModel(model)) throw new Error('No model is available. Check Settings, Models and sign-in.');
  let t = s.into === 'same' && s.threadId ? threads.get(s.threadId) : undefined;
  if (!t) {
    const w = wall(Date.now(), s.zone), day = new Date(Date.UTC(w.y, w.m - 1, w.d)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
    t = threads.create({ title: s.into === 'new' ? `${s.title}, ${day}` : s.title, titleSource: 'user', projectId: s.projectId, model });
    schedules.patch(s.id, { threadId: t.id });
    link.emit({ type: 'thread', thread: t });
  }
  const id = t.id;
  await quiet(id, signal);
  const base = { threadId: id, models: [model], effort: s.effort as Effort, search: s.search, style: set.style, ui: set.ui };
  link.send({ ...base, parentId: threads.get(id)!.leaf }, { parts: [{ type: 'data-schedule', data: { id: s.id, title: s.title, when: sayRule(s.rule), tell: s.tell, ...(late && { late }) } }, ...mentioned(s.text, id), { type: 'text', text: s.text }] });
  for (let tries = 1; ; tries++) {
    await quiet(id, signal);
    const leaf = threads.get(id)?.leaf, m = leaf ? messages.get(leaf) : undefined, meta = m?.metadata;
    if (!m) throw new Error('Its chat was deleted while it was running.');
    if (meta?.status === 'error') {
      if (tries > 1 || meta.errorKind === 'auth') throw new Error(meta.errorKind === 'auth' ? 'The model needs you to sign in again.' : meta.error ?? 'The answer did not arrive.');
      await nap(RETRY, signal);
      link.send({ ...base, parentId: m.parentId }, undefined);
      continue;
    }
    if (meta?.status === 'stopped') return;
    const waits = meta?.app?.filter((n) => n.state === 'waiting').length ?? 0;
    if (waits) { notify({ title: `${s.title}: needs your approval`, body: meta!.app!.filter((n) => n.state === 'waiting').map((n) => n.about ?? n.label).join(', '), path: `/c/${id}` }); return; }
    if (s.tell === 'never' || (s.tell === 'needed' && meta?.quiet)) return;
    notify({ title: s.title, body: brief(m), path: `/c/${id}` });
    return;
  }
}
/** The start of an answer as plain words. */
export const brief = (m: ChatMessage) => readable(m.parts.filter((p) => p.type === 'text').map((p) => p.text).join('\n')).replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/^\s*[-*+>|#]+\s*/gm, '').replace(/[*_`#|]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 400) || 'The result is in the chat.';

/* ---------- what the model is told ---------- */
const isRun = (m: ChatMessage) => m.role === 'user' && m.parts.some((p) => p.type === 'data-schedule');
const asked = (path: ChatMessage[]) => path.findLast((m) => m.role === 'user' && !m.parts.some((p) => p.type === 'data-results'));
/** A daily task lives in one chat for months. It sees its last results, not all of them. */
export function recentRuns(path: ChatMessage[], keep = 4): ChatMessage[] {
  const last = asked(path);
  if (!last || !isRun(last)) return path;
  const runs = path.flatMap((m, i) => (isRun(m) ? [i] : []));
  return runs.length > keep ? path.slice(runs[runs.length - keep]) : path;
}
export function schedulePrompt(path: ChatMessage[]): string {
  const d = asked(path)?.parts.find((p) => p.type === 'data-schedule')?.data;
  if (!d) return '';
  return `# This is a scheduled task
The user planned "${d.title}" (${d.when}) and is not here now. They read the result later, often as a notification on their phone.
- Do the whole task now with what you have. Do not ask questions: choose sensibly and say what you assumed.
- Start with the result itself in one plain sentence, because the notification shows the beginning. No greeting, no "here is your summary".
- Earlier results in this chat are yours. Use them to say what is new, and do not repeat them.
- Changes that need approval are prepared as a card and wait for the user. Never set up another schedule for this.${d.late ? `\n- The computer was off at the planned time (${new Date(d.late).toLocaleString('en-GB', { timeZone: userZone() })}), so this runs late. Mention it only if it matters.` : ''}${d.tell === 'needed' ? '\n- The user wants to hear from you only when there is something worth knowing. If there is not, write one short sentence and end with {{nothing-new}}. Then no notification is sent.' : ''}`;
}
/** Takes the hidden mark out of a finished answer. */
export function keepQuiet(m: ChatMessage) {
  let found = false;
  m.parts = m.parts.map((p) => { if (p.type !== 'text' || !p.text.match(NOTHING)) return p; found = true; return { ...p, text: p.text.replace(NOTHING, ' ').trim() || 'Nothing new.' }; });
  if (found) m.metadata.quiet = true;
}
export const schedulesForModel = () => schedules.list().map((s) => `- ${s.title} (${s.kind}): ${sayRule(s.rule)}${s.on ? '' : ', off'}${s.last ? `, last ${new Date(s.last).toLocaleString('en-GB', { timeZone: userZone() })} ${s.state}` : ''}${s.kind === 'task' ? `. ${s.text.slice(0, 200).replace(/\s+/g, ' ')}` : ''}`).join('\n') || 'Nothing is scheduled.';
export type { Rule };
