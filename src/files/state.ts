import { useEffect, useSyncExternalStore } from 'react';
import { merge, type Anchor, type FileComment, type FileData, type FileKind, type FileMeta } from '../../shared/files';
import type { AppEvent } from '../../shared/types';
import { api, attempt, get as app, news, refreshers, set as setApp, toast } from '../lib/store';

/** One open file. `base` is what the server has, `data` is what the user sees. */
export interface OpenFile { meta: FileMeta; data: FileData; base: FileData; comments: FileComment[]; saving: boolean; dirty: boolean; trouble?: string; past: FileData[]; future: FileData[]; fresh: { units: string[]; at: number }; /** Grows when the data changed from outside the editor. */ outside: number }
export type Listed = FileMeta & { preview: FileData };
interface State { open: Record<string, OpenFile | undefined>; gone: Record<string, true>; list: Listed[] | null }
let state: State = { open: {}, gone: {}, list: null };
const subs = new Set<() => void>();
const set = (p: Partial<State>) => { state = { ...state, ...p }; subs.forEach((f) => f()); };
export const useFiles = <T,>(pick: (s: State) => T): T => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => pick(state));
export const getFile = (id: string) => state.open[id];
const put = (id: string, p: Partial<OpenFile>) => { const f = state.open[id]; if (f) set({ open: { ...state.open, [id]: { ...f, ...p } } }); };

const asked = new Map<string, Promise<void>>();
export function loadFile(id: string, force = false): Promise<void> {
  if ((state.open[id] && !force) || !id) return Promise.resolve();
  const waiting = asked.get(id);
  // What is on its way may already be old when news arrives, so a forced load looks once more afterwards.
  if (waiting) return force ? waiting.then(() => loadFile(id, true)) : waiting;
  const p = api<{ meta: FileMeta; data: FileData; comments: FileComment[] }>(`/files/${id}`).then((r) => {
    const f = state.open[id];
    if (!f) { set({ open: { ...state.open, [id]: { ...r, base: r.data, saving: false, dirty: false, past: [], future: [], fresh: { units: [], at: 0 }, outside: 0 } } }); return; }
    const data = f.dirty ? merge(f.base, f.data, r.data) : r.data, moved = r.meta.version !== f.meta.version;
    put(id, { ...r, data, base: r.data, ...(moved && { past: [...f.past.slice(-60), f.data], future: [], outside: f.outside + 1 }) });
    if (f.dirty) later(id);
  }).catch((e: Error) => { if (/no longer exists/.test(e.message)) set({ gone: { ...state.gone, [id]: true } }); }).finally(() => { asked.delete(id); });
  asked.set(id, p);
  return p;
}
export function useFile(id: string) { useEffect(() => { void loadFile(id); }, [id]); return useFiles((s) => s.open[id]); }
export async function loadList() { const list = await attempt(() => api<Listed[]>('/files')); if (list) set({ list }); }

/* ---------- saving ---------- */
const timers = new Map<string, ReturnType<typeof setTimeout>>();
const later = (id: string, ms = 700) => { clearTimeout(timers.get(id)); timers.set(id, setTimeout(() => void flush(id), ms)); };
let last = { id: '', tag: '', at: 0 };
/** Changes a file here and saves it shortly after. Changes with the same tag in quick succession are one step to undo. */
export function change(id: string, next: FileData | ((d: any) => FileData), tag = '', keepHistory = true) {
  const f = state.open[id];
  if (!f) return;
  const data = typeof next === 'function' ? next(f.data) : next;
  if (data === f.data) return;
  const now = Date.now(), join = tag !== '' && last.id === id && last.tag === tag && now - last.at < 900;
  last = { id, tag, at: now };
  put(id, { data, dirty: true, ...(keepHistory && !join && { past: [...f.past.slice(-80), f.data] }), ...(keepHistory && { future: [] }) });
  later(id);
}
export function undo(id: string) { const f = state.open[id], to = f?.past.at(-1); if (!f || !to) return; last.tag = ''; put(id, { data: to, past: f.past.slice(0, -1), future: [f.data, ...f.future], dirty: true, outside: f.outside + 1 }); later(id); }
export function redo(id: string) { const f = state.open[id], to = f?.future[0]; if (!f || !to) return; last.tag = ''; put(id, { data: to, future: f.future.slice(1), past: [...f.past, f.data], dirty: true, outside: f.outside + 1 }); later(id); }
export async function flush(id: string): Promise<void> {
  clearTimeout(timers.get(id));
  const f = state.open[id];
  if (!f || !f.dirty) return;
  if (f.saving) { later(id, 250); return; }
  const sent = f.data;
  put(id, { saving: true, trouble: undefined });
  try {
    const r = await api<{ meta: FileMeta; data?: FileData }>(`/files/${id}`, 'PUT', { data: sent, base: f.base, version: f.meta.version });
    const now = state.open[id]!, server = r.data ?? sent, typed = now.data !== sent;
    put(id, { meta: r.meta, base: server, saving: false, dirty: typed, ...(r.data && { data: typed ? merge(sent, now.data, server) : server, outside: now.outside + 1 }) });
    if (typed) later(id);
  } catch (e) { put(id, { saving: false, trouble: (e as Error).message }); if (/no longer exists/.test((e as Error).message)) set({ gone: { ...state.gone, [id]: true } }); else later(id, 4000); }
}
addEventListener('pagehide', () => { for (const id in state.open) { const f = state.open[id]!; if (f.dirty && !f.saving) { const body = JSON.stringify({ data: f.data, base: f.base, version: f.meta.version }); void fetch(`/api/files/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body, keepalive: body.length < 60_000 }); } } });

/* ---------- news from the server ---------- */
let listTimer: ReturnType<typeof setTimeout>;
const touchList = () => { if (!state.list) return; clearTimeout(listTimer); listTimer = setTimeout(() => void loadList(), 400); };
export function onFileNews(e: AppEvent) {
  if (e.type === 'file') {
    const f = state.open[e.file.id];
    touchList();
    if (!f) return;
    if (e.file.version > f.meta.version && !f.saving) void loadFile(e.file.id, true);
    // While saving, the answer to that save settles the version. Afterwards, look whether something newer remains.
    else if (e.file.version > f.meta.version) setTimeout(() => { const n = state.open[e.file.id]; if (n && !n.saving && n.meta.version < e.file.version) void loadFile(e.file.id, true); }, 600);
    else put(e.file.id, { meta: { ...e.file, version: f.meta.version } });
  }
  if (e.type === 'file-changed') { const f = state.open[e.id]; if (f) put(e.id, { fresh: { units: e.units, at: Date.now() } }); }
  if (e.type === 'comments' && state.open[e.fileId]) put(e.fileId, { comments: e.comments });
  if (e.type === 'file-removed') { const { [e.id]: _drop, ...open } = state.open; set({ open, gone: { ...state.gone, [e.id]: true }, list: state.list?.filter((f) => f.id !== e.id) ?? null }); if (app().work?.id === e.id) setApp({ work: null }); }
}
news.add(onFileNews);
const refreshOpen = () => { for (const id in state.open) void loadFile(id, true); if (state.list) void loadList(); };

refreshers.add(refreshOpen);

/* ---------- actions ---------- */
export async function createFile(p: { kind?: FileKind; title?: string; data?: FileData; projectId?: string | null; rtl?: boolean }) { return attempt(() => api<FileMeta>('/files', 'POST', p)); }
export async function renameFile(id: string, title: string) { const f = state.open[id]; if (f) put(id, { meta: { ...f.meta, title } }); if (state.list) set({ list: state.list.map((x) => (x.id === id ? { ...x, title } : x)) }); await attempt(() => api(`/files/${id}`, 'PATCH', { title })); }
export async function removeFile(id: string) { return attempt(() => api(`/files/${id}`, 'DELETE')); }
const model = () => app().picks[0] ?? app().settings.defaultModel;
/** Leaves a comment. With `ask`, the AI carries it out right away. Unsaved typing goes first, so the AI sees the latest. */
export async function comment(id: string, anchor: Anchor, text: string, ask: boolean) { await flush(id); const list = await attempt(() => api<FileComment[]>(`/files/${id}/comments`, 'POST', { anchor, text, ask, model: model() })); if (list) put(id, { comments: list }); return !!list; }
export async function askAll(id: string, ids: string[]) { await flush(id); const list = await attempt(() => api<FileComment[]>(`/files/${id}/ask`, 'POST', { ids, model: model() })); if (list) put(id, { comments: list }); }
export const stopWork = (id: string) => attempt(() => api(`/files/${id}/stop`, 'POST'));
export async function editComment(c: FileComment, p: { text?: string; state?: 'open' | 'done' }) { const list = await attempt(() => api<FileComment[]>(`/comments/${c.id}`, 'PATCH', p)); if (list) put(c.fileId, { comments: list }); }
export async function dropComment(c: FileComment) { const list = await attempt(() => api<FileComment[]>(`/comments/${c.id}`, 'DELETE')); if (list) put(c.fileId, { comments: list }); }
/** Takes back one change by the AI, keeping what came after it. */
export async function takeBack(id: string, before: string, comment?: string) {
  await flush(id);
  const r = await attempt(() => api<{ meta: FileMeta; data: FileData }>(`/files/${id}/undo`, 'POST', { before, comment })), f = state.open[id];
  if (r && f) { put(id, { meta: r.meta, data: r.data, base: r.data, dirty: false, past: [...f.past, f.data], future: [], outside: f.outside + 1 }); toast('Taken back'); }
  return !!r;
}
export async function restore(id: string, version: string) {
  await flush(id);
  const r = await attempt(() => api<{ meta: FileMeta; data: FileData }>(`/files/${id}/restore`, 'POST', { version })), f = state.open[id];
  if (r && f) { put(id, { meta: r.meta, data: r.data, base: r.data, dirty: false, past: [...f.past, f.data], future: [], outside: f.outside + 1 }); toast('This version is back'); }
}
/** Uploads a picture and returns its address on this server. */
export async function sendPicture(f: Blob): Promise<string | undefined> {
  if (!/^image\/(png|jpe?g|webp|gif|svg\+xml|bmp|avif)$/.test(f.type)) { toast('That is not a picture this app can use', { tone: 'bad' }); return undefined; }
  let body: Blob = f;
  // Everything the exports cannot read, and everything huge, becomes a plain picture first.
  if (!/^image\/(png|jpeg|gif)$/.test(f.type) || (f.size > 1_500_000 && f.type !== 'image/gif')) {
    try {
      const url = URL.createObjectURL(f), img = new Image(); img.src = url; await img.decode();
      const w = img.naturalWidth || 1200, h = img.naturalHeight || 800, k = Math.min(1, 2400 / Math.max(w, h)), c = document.createElement('canvas');
      c.width = Math.round(w * k); c.height = Math.round(h * k); c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      body = (await new Promise<Blob | null>((ok) => c.toBlob(ok, f.type === 'image/jpeg' ? 'image/jpeg' : 'image/png', 0.92))) ?? f;
    } catch { toast('This picture could not be opened', { tone: 'bad' }); return undefined; }
  }
  if (body.size > 12e6) { toast('Pictures up to 12 MB only', { tone: 'bad' }); return undefined; }
  try { const r = await fetch('/api/uploads', { method: 'POST', body }), j = await r.json(); if (!r.ok) throw new Error(j.error); return j.url as string; } catch (e) { toast((e as Error).message || 'The picture did not arrive', { tone: 'bad' }); return undefined; }
}
export function pickFile(accept: string): Promise<File | undefined> { return new Promise((ok) => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.onchange = () => ok(i.files?.[0]); i.oncancel = () => ok(undefined); i.click(); }); }
export async function pickPicture() { const f = await pickFile('image/*'); return f ? { src: await sendPicture(f), alt: f.name.replace(/\.\w+$/, '') } : undefined; }
