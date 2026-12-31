import { readUIMessageStream, type UIMessage, type UIMessageChunk } from 'ai';
import { useSyncExternalStore } from 'react';
import type {
  AppEvent, ChatMessage, CustomComponent, MemoryItem, ModelInfo, Project, SavedPrompt, SendRequest, Settings, Style, Thread, VoicePack, Notice, ToolServer,
} from '../../shared/types';
import { DEFAULT_SETTINGS } from '../../shared/types';
import type { FileKind } from '../../shared/files';
import type { Schedule } from '../../shared/schedule';
import type { Shortened } from '../../shared/room';

export interface Artifact { kind: 'react' | 'html' | 'svg'; title: string; code: string; messageId: string; index: number; open: boolean; props?: string; tab?: 'code' }
export interface Toast { id: number; text: string; tone?: 'bad'; undo?: () => void }
export interface State {
  ready: boolean; offline: boolean;
  settings: Settings; models: ModelInfo[]; projects: Project[]; threads: Thread[];
  memories: MemoryItem[]; prompts: SavedPrompt[]; styles: Style[]; components: CustomComponent[];
  schedules: Schedule[]; servers: ToolServer[]; notices: Notice[];
  messages: Record<string, ChatMessage[] | undefined>;
  live: Record<string, string>; // message id → thread id
  /** Chats that are working while no window here shows them. */
  away: Record<string, string>;
  /** Chats whose older part is being summarised. */
  compacting: Record<string, true>;
  /** The open voice conversation. */
  talk: { threadId?: string; projectId?: string | null; /** Only the preparation for the microphone button. */ setup?: 'dictate' } | null;
  voice: { packs: VoicePack[]; secure: string | null } | null;
  path: string; sidebar: boolean; drawer: boolean; palette: boolean; canvas: Artifact | null;
  /** The file beside the chat: finished, or still being written by an answer. */
  work: { id?: string; live?: { messageId: string; index: number } } | null;
  toasts: Toast[]; picks: string[]; effort: Settings['effort']; search: boolean; style: string; ui: Settings['ui'];
}
let state: State = {
  ready: false, offline: false, settings: DEFAULT_SETTINGS, models: [], projects: [], threads: [], memories: [], prompts: [], styles: [], components: [], schedules: [], servers: [], notices: [],
  messages: {}, live: {}, away: {}, compacting: {}, talk: null, voice: null, path: location.pathname, sidebar: localStorage.aichatSidebar !== '0', drawer: false, palette: false, canvas: null, work: null, toasts: [],
  picks: [], effort: 'medium', search: false, style: 'normal', ui: 'auto',
};
const subs = new Set<() => void>();
export const get = () => state;
export function set(p: Partial<State> | ((s: State) => Partial<State>)) {
  state = { ...state, ...(typeof p === 'function' ? p(state) : p) };
  subs.forEach((f) => f());
}
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const onState = subscribe;
export const useApp = <T,>(pick: (s: State) => T): T => useSyncExternalStore(subscribe, () => pick(state));

/* ---------- server ---------- */
export async function api<T = any>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`/api${path}`, { method, ...(body !== undefined && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
  } catch { throw new Error('AI Chat is not reachable. Check that it is still running on your computer.'); }
  if (!r.ok) {
    const text = await r.text();
    let message = text;
    try { message = JSON.parse(text).error ?? text; } catch { /* plain text */ }
    throw new Error(message || `Request failed (${r.status})`);
  }
  return r.json();
}
let toastId = 0;
export function toast(text: string, o: Omit<Toast, 'id' | 'text'> = {}) {
  const id = ++toastId;
  set((s) => ({ toasts: [...s.toasts.slice(-2), { id, text, ...o }] }));
  setTimeout(() => dismiss(id), o.undo ? 7000 : 4200);
}
export const dismiss = (id: number) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
/** Runs an action and tells the user when it fails. */
export async function attempt<T>(fn: () => Promise<T>): Promise<T | undefined> {
  try { return await fn(); } catch (e) { toast((e as Error).message, { tone: 'bad' }); return undefined; }
}

/* ---------- a new version of the app ---------- */
/** What is written but not sent, for each chat. */
export const drafts = new Map<string, any[]>();
const mine = document.querySelector<HTMLScriptElement>('script[src*="/assets/index-"]')?.src.match(/assets\/index-[\w-]+\.js/)?.[0];
let outdated = '';
/** Loads the new version as soon as nothing can be lost by it: no draft, no open file, no conversation in Live. */
function renew() {
  if (!outdated || sessionStorage.aichatRenewed === outdated) return;
  const el = document.activeElement, written = [...drafts.values()].some((d) => d.some((p) => p.type !== 'text' || p.text.trim()));
  if (written || state.talk || state.work || state.canvas || /^\/f\//.test(state.path) || document.querySelector('.editing, .modal') || (el && /^(INPUT|TEXTAREA)$/.test(el.tagName))) return;
  sessionStorage.aichatRenewed = outdated; // once for each version, so a page never keeps reloading
  location.reload();
}
document.addEventListener('visibilitychange', renew);
setInterval(renew, 20_000);

/* ---------- navigation ---------- */
export function go(path: string, replace = false) {
  if (path !== state.path) history[replace ? 'replaceState' : 'pushState'](null, '', path);
  set({ path, drawer: false, palette: false, ...(path.split('/')[2] !== state.path.split('/')[2] && { canvas: null, work: null }) });
}
addEventListener('popstate', () => set({ path: location.pathname, canvas: null, work: null, drawer: false }));

/* ---------- start ---------- */
let events: EventSource | undefined;
/** The server sends no notification about something this window is showing. */
const WINDOW = Math.random().toString(36).slice(2), looking = () => void api('/seen', 'POST', { window: WINDOW, visible: !document.hidden, zone: Intl.DateTimeFormat().resolvedOptions().timeZone }).catch(() => {});
document.addEventListener('visibilitychange', looking);
/** Other parts of the app listen to the same channel. */
export const news = new Set<(e: AppEvent) => void>(), refreshers = new Set<() => void>();
export async function boot() {
  try {
    const b = await api('/boot');
    const s: Settings = b.settings;
    set({
      settings: s, models: b.models, projects: b.projects, threads: b.threads, memories: b.memories, prompts: b.prompts, styles: b.styles, components: b.components, schedules: b.schedules, servers: b.servers, notices: b.notices,
      ...(!state.ready && { picks: [s.defaultModel], effort: s.effort, search: s.search, style: s.style, ui: s.ui }), ready: true, offline: false,
    });
    outdated = b.build && mine && b.build !== mine ? b.build : ''; renew();
    void api('/voice').then((voice) => set({ voice })).catch(() => {});
    // Only the open chat is followed word by word: a browser keeps just a few connections to one address.
    const here = state.path.match(/^\/c\/(.+)/)?.[1];
    set({ away: Object.fromEntries(b.running.filter((r: any) => r.threadId !== here).map((r: any) => [r.id, r.threadId])) });
    for (const r of b.running) if (r.threadId === here) follow(r.threadId, r.id);
  } catch { set({ offline: true }); setTimeout(boot, 2500); return; }
  events?.close();
  events = new EventSource(`/api/events?w=${WINDOW}`);
  let dropped = false;
  events.onerror = () => { dropped = true; set({ offline: true }); };
  events.onopen = () => { looking(); if (dropped) { dropped = false; void refresh(); } set({ offline: false }); };
  events.onmessage = (m) => {
    const e = JSON.parse(m.data) as AppEvent;
    news.forEach((f) => f(e));
    if (e.type === 'memories') set({ memories: e.memories });
    if (e.type === 'thread') putThread(e.thread);
    if (e.type === 'thread-removed') set((s) => ({ threads: s.threads.filter((t) => t.id !== e.id) }));
    if (e.type === 'compacting') set((s) => { const compacting = { ...s.compacting }; if (e.on) compacting[e.threadId] = true; else delete compacting[e.threadId]; return { compacting }; });
    if (e.type === 'changed') { const old = state.settings; set(e.state); if (e.state.settings) adopt(old, e.state.settings); }
    if (e.type === 'schedules') set({ schedules: e.schedules });
    if (e.type === 'tools') set({ servers: e.servers });
    if (e.type === 'notices') set({ notices: e.notices });
    if (e.type === 'voice') set((s) => ({ voice: { secure: s.voice?.secure ?? null, packs: e.packs } }));
    if (e.type === 'message') {
      const m = e.message, on = m.metadata.status === 'streaming', open = !!state.messages[m.threadId] && state.path === `/c/${m.threadId}`;
      if (!state.live[m.id] && state.messages[m.threadId] && !(on && state.messages[m.threadId]!.some((x) => x.id === m.id))) putMessage(m);
      if (on && open) void follow(m.threadId, m.id);
      else if (on) set((s) => ({ away: { ...s.away, [m.id]: m.threadId } }));
      if (!on && state.away[m.id]) set((s) => { const away = { ...s.away }; delete away[m.id]; return { away }; });
    }
  };
}
async function refresh() {
  await boot();
  refreshers.forEach((f) => f());
  const open = state.path.match(/^\/c\/(.+)/)?.[1];
  if (open) await loadThread(open, true);
}
export const reloadModels = async () => set({ models: await api('/models') });

function putThread(t: Thread) {
  set((s) => {
    const threads = s.threads.filter((x) => x.id !== t.id);
    threads.push(t);
    threads.sort((a, b) => b.updated - a.updated);
    return { threads };
  });
}
function putMessage(m: ChatMessage) {
  set((s) => {
    const list = s.messages[m.threadId] ?? [];
    const next = list.some((x) => x.id === m.id) ? list.map((x) => (x.id === m.id ? m : x)) : [...list, m];
    return { messages: { ...s.messages, [m.threadId]: next } };
  });
}

/* ---------- settings ---------- */
/** A new default also applies to the message box that is open now. */
function adopt(old: Settings, now: Settings) {
  if (old.defaultModel !== now.defaultModel) set({ picks: [now.defaultModel] });
  if (old.effort !== now.effort) set({ effort: now.effort });
  if (old.search !== now.search) set({ search: now.search });
  if (old.style !== now.style) set({ style: now.style });
  if (old.ui !== now.ui) set({ ui: now.ui });
}
export function saveSettings(p: Partial<Settings>) {
  const old = state.settings;
  set((s) => ({ settings: { ...s.settings, ...p } }));
  adopt(old, state.settings);
  void attempt(() => api('/settings', 'PATCH', p));
}
export const saveList = async (key: 'memories' | 'prompts' | 'styles' | 'components', path: string, method: string, body?: unknown) => {
  const list = await attempt(() => api(path, method, body));
  if (list) set({ [key]: list } as any);
  return list;
};

/* ---------- threads ---------- */
export async function loadThread(id: string, force = false) {
  if (state.messages[id] && !force && !Object.values(state.away).includes(id)) return true;
  try {
    const d = await api<{ thread: Thread; messages: ChatMessage[]; running: string[] }>(`/threads/${id}`);
    set((s) => ({ messages: { ...s.messages, [id]: d.messages } }));
    putThread(d.thread);
    set((s) => ({ away: Object.fromEntries(Object.entries(s.away).filter(([, t]) => t !== id)) }));
    d.running.forEach((r) => follow(id, r));
    return true;
  } catch { return false; }
}
export async function patchThread(id: string, p: Partial<Thread>) {
  const old = state.threads.find((t) => t.id === id);
  if (old) putThread({ ...old, ...p });
  await attempt(() => api(`/threads/${id}`, 'PATCH', p));
}
export async function deleteThread(id: string) {
  if (!(await attempt(() => api(`/threads/${id}`, 'DELETE')))) return;
  set((s) => ({ threads: s.threads.filter((t) => t.id !== id) }));
  if (state.path === `/c/${id}`) go('/');
}
export async function fork(id: string, leaf: string) {
  const t = await attempt(() => api<Thread>(`/threads/${id}/fork`, 'POST', { leaf }));
  if (t) { putThread(t); go(`/c/${t.id}`); toast('Copied into a new conversation'); }
}

/** Replaces the older part of a chat by a summary. */
export async function compactChat(id: string, keep = '') {
  const c = await attempt(() => api<Shortened>(`/threads/${id}/compact`, 'POST', { model: state.picks[0], keep }));
  if (c) toast(`Summarised ${c.count} messages. Every message is still here for you.`);
  return c;
}
export async function undoCompact(m: ChatMessage) {
  const now = await attempt(() => api<ChatMessage>(`/messages/${m.id}/compact`, 'DELETE'));
  if (now) { putMessage(now); toast('The full messages are used again'); }
}

/** The visible conversation: from the chosen end back to the start. */
export function pathOf(list: ChatMessage[], leaf: string | null) {
  const by = new Map(list.map((m) => [m.id, m]));
  const out: ChatMessage[] = [];
  for (let m = by.get(leaf ?? '') ?? list[list.length - 1]; m; m = m.parentId ? by.get(m.parentId) : undefined) out.unshift(m);
  return out;
}
export const siblings = (list: ChatMessage[], m: ChatMessage) => list.filter((x) => x.parentId === m.parentId && x.role === m.role);
/** Shows another version of a message, down to the latest reply under it. */
export function showVersion(threadId: string, m: ChatMessage) {
  const list = state.messages[threadId] ?? [];
  let end = m;
  for (;;) { const kids = list.filter((x) => x.parentId === end.id); if (!kids.length) break; end = kids[kids.length - 1]!; }
  void patchThread(threadId, { leaf: end.id });
}
export async function deleteMessage(m: ChatMessage) {
  const r = await attempt(() => api<{ removed: string[]; leaf: string | null }>(`/messages/${m.id}`, 'DELETE'));
  if (!r) return;
  set((s) => ({ messages: { ...s.messages, [m.threadId]: (s.messages[m.threadId] ?? []).filter((x) => !r.removed.includes(x.id)) } }));
  const t = state.threads.find((x) => x.id === m.threadId);
  if (t) putThread({ ...t, leaf: r.leaf });
}
export function saveUi(m: ChatMessage, block: number, value: Record<string, unknown>) {
  const ui = { ...m.metadata.ui, [block]: value };
  m.metadata.ui = ui; // no re-render needed: the block already shows it
  clearTimeout(uiTimers.get(m.id));
  uiTimers.set(m.id, setTimeout(() => void api(`/messages/${m.id}`, 'PATCH', { ui }).catch(() => {}), 500));
}
const uiTimers = new Map<string, ReturnType<typeof setTimeout>>();

/* ---------- sending and streaming ---------- */
export interface Outgoing { threadId?: string; projectId?: string | null; temporary?: boolean; parentId: string | null; text?: string; content?: any[]; extraParts?: any[]; models?: string[]; make?: FileKind; live?: boolean; effort?: Settings['effort'] }
export async function send(o: Outgoing): Promise<Thread | undefined> {
  const known = new Set(state.models.map((m) => m.id));
  const models = (o.models ?? state.picks).filter((m) => known.has(m));
  const req: SendRequest = { ...o, models, effort: o.effort ?? state.effort, search: state.search, style: state.style, ui: state.ui };
  const r = await attempt(() => api<{ thread: Thread; messages: ChatMessage[] }>('/send', 'POST', req));
  if (!r) return undefined;
  set((s) => {
    const old = s.messages[r.thread.id] ?? [];
    return { messages: { ...s.messages, [r.thread.id]: [...old.filter((m) => !r.messages.some((n) => n.id === m.id)), ...r.messages.map((m) => (s.live[m.id] && old.find((x) => x.id === m.id)) || m)] } };
  });
  putThread(r.thread);
  r.messages.filter((m) => m.role === 'assistant').forEach((m) => follow(r.thread.id, m.id));
  return r.thread;
}
export const stop = (ids: string[]) => attempt(() => api('/stop', 'POST', { ids }));

async function* events$(res: Response): AsyncGenerator<string> {
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    buffer += value;
    let end: number;
    while ((end = buffer.indexOf('\n\n')) >= 0) {
      const line = buffer.slice(0, end).split('\n').find((l) => l.startsWith('data:'));
      buffer = buffer.slice(end + 2);
      if (line) yield line.slice(5).trim();
    }
  }
}
/** Follows one answer from its first word, whichever window asked for it. */
export async function follow(threadId: string, id: string) {
  if (state.live[id]) return;
  set((s) => { const away = { ...s.away }; delete away[id]; return { live: { ...s.live, [id]: threadId }, away }; });
  let ended = false;
  try {
    const res = await fetch(`/api/runs/${id}`);
    const chunks = new ReadableStream<UIMessageChunk>({
      async start(c) {
        try {
          for await (const d of events$(res)) {
            if (d === '[DONE]' || d === '[GONE]') { ended = true; break; }
            c.enqueue(JSON.parse(d));
          }
        } catch { /* connection lost: the server keeps writing */ }
        c.close();
      },
    });
    let latest: UIMessage | undefined, queued = false;
    const flush = () => {
      queued = false;
      const now = state.messages[threadId]?.find((m) => m.id === id);
      if (latest && now) putMessage({ ...now, parts: latest.parts, metadata: { ...now.metadata, ...(latest.metadata as object) } });
    };
    for await (const m of readUIMessageStream({ stream: chunks, terminateOnError: false })) {
      latest = m;
      if (!queued) { queued = true; document.hidden ? setTimeout(flush, 200) : requestAnimationFrame(flush); }
    }
    flush();
  } catch { /* handled below */ }
  set((s) => { const live = { ...s.live }; delete live[id]; return { live }; });
  if (!ended) setTimeout(() => void loadThread(threadId, true), 1500);
  else if (!state.messages[threadId]?.find((m) => m.id === id)?.metadata.finishedAt) void loadThread(threadId, true);
}
