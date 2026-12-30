import { generateText } from 'ai';
import { applyEdits, hasContent, isRtlText, KIND, merge, plainText, readFile, safeSrc, toText, validFile, words, type Anchor, type FileComment, type FileData, type FileKind, type FileMeta, type FileVersion, type Resolve, type SheetData } from '../shared/files';
import { cellsIn, parseRange, show, Calc } from '../shared/formula';
import type { AppEvent, ChatMessage, FileNote, Thread } from '../shared/types';
import { segments } from '../src/lib/segments';
import { all, getSettings, messages, newId, one, run, threads, tx, uploads } from './db';
import { commentPrompt } from './file-prompt';
import { actionsForModel } from './control';
import { findModel, noteAuthFailure, resolveModel } from './providers';

type Row = Record<string, any>;
let emit: (e: AppEvent) => void = () => {};
export const onFileEvent = (f: (e: AppEvent) => void) => { emit = f; };

const toMeta = (r: Row): FileMeta => ({ id: r.id, kind: r.kind, title: r.title, projectId: r.project_id, threadId: r.thread_id, version: r.version, created: r.created, updated: r.updated, open: r.n ?? 0 });
const META = `SELECT f.id, f.kind, f.title, f.project_id, f.thread_id, f.version, f.created, f.updated, (SELECT count(*) FROM file_comments c WHERE c.file_id = f.id AND c.state IN ('open', 'failed', 'working')) n`;
/** Enough of a file to draw a small picture of it. */
function preview(d: FileData): FileData {
  if (d.kind === 'doc') return { ...d, blocks: d.blocks.slice(0, 14).map((b) => (b.html.length > 6000 ? { ...b, html: '<p>…</p>' } : b)) };
  if (d.kind === 'deck') return { ...d, slides: d.slides.slice(0, 1).map((s) => ({ ...s, notes: undefined })) };
  const t = d.tabs[0]!, near = cellsIn({ r0: 0, c0: 0, r1: 11, c1: 6 }), calc = new Calc(d);
  // The small picture shows results, because the cells its formulas need may not be in it.
  return { ...d, tabs: [{ ...t, charts: [], cells: Object.fromEntries(near.filter((a) => t.cells[a]).map((a) => { const c = t.cells[a]!, v = calc.value(t, a); return [a, { ...c, v: v !== null && typeof v === 'object' ? v.code : v ?? undefined }]; })) }] };
}
const snapshot = (id: string, title: string, data: string, note: string, by: 'you' | 'ai') => { const v = newId(); run('INSERT INTO file_versions VALUES(?,?,?,?,?,?,?)', v, id, title, data, note, by, Date.now()); run('DELETE FROM file_versions WHERE file_id = ? AND rowid NOT IN (SELECT rowid FROM file_versions WHERE file_id = ? ORDER BY rowid DESC LIMIT 80)', id, id); return v; };
const lastVersion = (id: string) => one('SELECT id, by, created, note FROM file_versions WHERE file_id = ? ORDER BY rowid DESC LIMIT 1', id);

export const files = {
  list(): (FileMeta & { preview: FileData })[] { return all(`${META}, f.data FROM files f WHERE f.temporary = 0 ORDER BY f.updated DESC`).map((r) => ({ ...toMeta(r), preview: preview(JSON.parse(r.data)) })); },
  get(id: string): { meta: FileMeta; data: FileData } | undefined { const r = one(`${META}, f.data FROM files f WHERE f.id = ?`, id); return r && { meta: toMeta(r), data: JSON.parse(r.data) }; },
  create(p: { kind: FileKind; title: string; data: FileData; projectId?: string | null; threadId?: string | null; temporary?: boolean; by?: 'you' | 'ai' }): FileMeta {
    const id = newId(), t = Date.now(), data = JSON.stringify(p.data), title = p.title.trim().slice(0, 160) || `Untitled ${KIND[p.kind].name.toLowerCase()}`;
    tx(() => { run('INSERT INTO files VALUES(?,?,?,?,?,?,?,1,?,?)', id, p.kind, title, data, p.projectId ?? null, p.threadId ?? null, p.temporary ? 1 : 0, t, t); snapshot(id, title, data, 'First version', p.by ?? 'you'); });
    const { meta } = this.get(id)!;
    emit({ type: 'file', file: meta });
    return meta;
  },
  /** Writes a new state. Typing is kept as one version per ten minutes; everything else gets its own. */
  write(id: string, p: { data?: FileData; title?: string }, note: string, by: 'you' | 'ai'): FileMeta {
    const old = one('SELECT title, data FROM files WHERE id = ?', id)!, data = p.data ? JSON.stringify(p.data) : old.data, title = p.title?.trim().slice(0, 160) || old.title;
    tx(() => {
      run('UPDATE files SET title = ?, data = ?, version = version + 1, updated = ? WHERE id = ?', title, data, Date.now(), id);
      const last = lastVersion(id);
      if (by === 'you' && note === '' && last?.by === 'you' && last.note === '' && Date.now() - last.created < 600_000) run('UPDATE file_versions SET title = ?, data = ? WHERE id = ?', title, data, last.id);
      else snapshot(id, title, data, note, by);
    });
    const { meta } = this.get(id)!;
    emit({ type: 'file', file: meta });
    return meta;
  },
  /** Saves what a browser sends. When the file moved on in the meantime, both sets of changes are kept. */
  save(id: string, data: FileData, base: FileData | undefined, version: number): { meta: FileMeta; data?: FileData } | undefined {
    const now = this.get(id);
    if (!now || now.meta.kind !== data.kind) return undefined;
    if (now.meta.version === version || !base) return { meta: this.write(id, { data }, '', 'you') };
    const both = merge(base, data, now.data);
    return { meta: this.write(id, { data: both }, '', 'you'), data: both };
  },
  update(id: string, p: { title?: string; projectId?: string | null }) {
    if (!this.get(id)) return undefined;
    if (p.title?.trim()) run('UPDATE files SET title = ?, updated = ? WHERE id = ?', p.title.trim().slice(0, 160), Date.now(), id);
    if (p.projectId !== undefined) run('UPDATE files SET project_id = ? WHERE id = ?', p.projectId, id);
    const { meta } = this.get(id)!;
    emit({ type: 'file', file: meta });
    return meta;
  },
  remove(id: string) { running.get(id)?.abort(); run('DELETE FROM files WHERE id = ?', id); emit({ type: 'file-removed', id }); },
  versions: (id: string) => all('SELECT id, title, note, by, created FROM file_versions WHERE file_id = ? ORDER BY rowid DESC', id) as unknown as FileVersion[],
  version(id: string, v: string): FileData | undefined { const r = one('SELECT data FROM file_versions WHERE id = ? AND file_id = ?', v, id); return r && JSON.parse(r.data); },
  restore(id: string, v: string) { const data = this.version(id, v), at = one('SELECT created FROM file_versions WHERE id = ?', v)?.created; return data && { meta: this.write(id, { data }, `Went back to ${new Date(at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`, 'you'), data }; },
  /** Takes back one change by the AI and keeps everything done since. */
  undo(id: string, before: string) {
    const from = one('SELECT rowid r, data FROM file_versions WHERE id = ? AND file_id = ?', before, id), after = from && one('SELECT data FROM file_versions WHERE file_id = ? AND rowid > ? ORDER BY rowid LIMIT 1', id, from.r), now = this.get(id);
    if (!from || !after || !now) return undefined;
    const data = merge(JSON.parse(after.data), now.data, JSON.parse(from.data));
    return { meta: this.write(id, { data }, 'Took back a change', 'you'), data };
  },
};
const toComment = (r: Row): FileComment => ({ id: r.id, fileId: r.file_id, anchor: JSON.parse(r.anchor), text: r.text, state: r.state, reply: r.reply, created: r.created, ...(r.version_before && { versionBefore: r.version_before }) });
export const comments = {
  list: (fileId: string) => all('SELECT * FROM file_comments WHERE file_id = ? ORDER BY created, rowid', fileId).map(toComment),
  tell(fileId: string) { emit({ type: 'comments', fileId, comments: this.list(fileId) }); const f = files.get(fileId); if (f) emit({ type: 'file', file: f.meta }); return this.list(fileId); },
  add(fileId: string, anchor: Anchor, text: string) { const id = newId(); run('INSERT INTO file_comments VALUES(?,?,?,?,?,?,?,?)', id, fileId, JSON.stringify(anchor), text.trim().slice(0, 4000), 'open', '', null, Date.now()); this.tell(fileId); return id; },
  set(id: string, p: { text?: string; state?: FileComment['state']; reply?: string; versionBefore?: string | null }) {
    const c = one('SELECT * FROM file_comments WHERE id = ?', id);
    if (c) run('UPDATE file_comments SET text = ?, state = ?, reply = ?, version_before = ? WHERE id = ?', p.text?.trim() || c.text, p.state ?? c.state, p.reply ?? c.reply, p.versionBefore === undefined ? c.version_before : p.versionBefore, id);
    return c?.file_id as string | undefined;
  },
  remove(id: string) { const c = one('SELECT file_id FROM file_comments WHERE id = ?', id); run('DELETE FROM file_comments WHERE id = ?', id); return c && this.tell(c.file_id); },
};

/* ---------- pictures of a conversation, numbered as the model sees them ---------- */
export const picturesOf = (path: ChatMessage[]) => path.flatMap((m) => (m.role === 'user' ? m.parts.filter((p) => p.type === 'file' && String(p.mediaType).startsWith('image/')).map((p) => p.url as string) : []));
const finder = (pictures: string[]): Resolve => (src) => { const n = src.match(/^image:\s*(\d+)$/i)?.[1]; return n ? pictures[Number(n) - 1] && safeSrc(pictures[Number(n) - 1]!) : safeSrc(src); };

/* ---------- files in an answer ---------- */
const textOf = (m: ChatMessage) => m.parts.filter((p) => p.type === 'text').map((p) => p.text).join('\n\n');
/** The files a conversation is about: made in it, changed in it or attached to it. Latest first. */
export function filesIn(path: ChatMessage[]): string[] {
  const out: string[] = [];
  for (const m of [...path].reverse()) { for (const f of Object.values(m.metadata.files ?? {}).reverse()) if (f.id) out.push(f.id); for (const p of m.parts) if (p.type === 'data-work') out.push(p.data.id); }
  return [...new Set(out)];
}
/** Turns finished file blocks into files, and carries out the edits. Also after a stop: a half-written report is still worth keeping. */
export function keepFiles(m: ChatMessage, thread: Thread, path: ChatMessage[]) {
  const text = textOf(m), found = segments(text, false).filter((s) => s.type === 'file' || s.type === 'edit'), pictures = finder(picturesOf(path));
  if (!found.length) return;
  const notes: Record<string, FileNote> = {}, known = filesIn(path);
  for (const s of found) {
    if (s.type === 'text') continue;
    const x = s as Extract<typeof s, { type: 'file' | 'edit' | 'suggest' | 'remember' | 'app' }>;
    try {
      if (x.type === 'file' && x.kind) {
        const data = readFile(x.kind, x.code, pictures);
        if (!hasContent(data)) { notes[x.index] = { id: '', title: x.title, kind: x.kind, failed: 'The file came out empty.' }; continue; }
        const first = data.kind === 'doc' ? words(data.blocks.find((b) => /^<h1/.test(b.html))?.html ?? '') : data.kind === 'sheet' ? data.tabs[0]!.name : plainText(data).split('\n')[0]!;
        const f = files.create({ kind: x.kind, title: x.title || first, data, projectId: thread.projectId, threadId: thread.id, temporary: thread.temporary, by: 'ai' });
        notes[x.index] = { id: f.id, title: f.title, kind: f.kind };
      } else {
        const id = x.file && files.get(x.file) ? x.file : known[0], now = id ? files.get(id) : undefined;
        if (!id || !now) { notes[x.index] = { id: '', title: '', kind: 'doc', failed: 'That file no longer exists.' }; continue; }
        const r = applyEdits(now.data, x.code, pictures);
        if (!r.count) { notes[x.index] = { id, title: now.meta.title, kind: now.meta.kind, failed: 'The change did not fit the file as it is now.' }; continue; }
        const before = lastVersion(id)!.id as string, f = files.write(id, { data: r.data, ...(r.title && { title: r.title }) }, 'Changed from the chat', 'ai');
        emit({ type: 'file-changed', id, units: r.units });
        notes[x.index] = { id, title: f.title, kind: f.kind, count: r.count, before, ...(r.skipped && { skipped: r.skipped }) };
      }
    } catch (e) { console.error('[files]', e); notes[x.index] = { id: '', title: x.title, kind: x.kind ?? 'doc', failed: 'The file could not be read.' }; }
  }
  m.metadata.files = notes;
}
const withValues = (d: FileData, limit: number) => { const c = d.kind === 'sheet' ? new Calc(d) : null; return toText(d, limit, c ? (t, a) => show(c.value(t, a), t.cells[a]?.f ?? t.cols[Number(parseRange(a)?.c0)]?.f) : undefined); };
/** The current files, as the model reads them before it answers. */
export function filesForModel(path: ChatMessage[]): string | undefined {
  let left = 90_000;
  const out = filesIn(path).slice(0, 6).map((id, i) => { const f = files.get(id); if (!f || left < 2000) return ''; const t = withValues(f.data, Math.min(left, i ? 30_000 : 80_000)); left -= t.length; return `<file id="${id}" kind="${KIND[f.meta.kind].fence}" title="${f.meta.title.replace(/"/g, "'")}">\n${t}\n</file>`; }).filter(Boolean);
  return out.length ? `The files of this conversation as they are now, with the user's own edits:\n${out.join('\n')}` : undefined;
}
/** An earlier answer without the file contents, which the model gets in their current state instead. */
export function shortened(m: ChatMessage, text: string): string {
  const list = segments(text, false);
  if (!list.some((s) => s.type === 'file' || s.type === 'edit' || s.type === 'suggest' || s.type === 'remember' || s.type === 'app')) return m.metadata.app?.length ? `${text}\n\n${actionsForModel(m)}` : text;
  const card = list.some((s) => s.type === 'app') || !m.metadata.app?.length ? [] : [actionsForModel(m)];
  return [...list.map((s) => {
    if (s.type === 'text') return s.text;
    if (s.type === 'remember') return m.metadata.memory?.length ? `[Memory: ${m.metadata.memory.map((x) => `${x.did} "${x.text}"${x.undone ? ', which the user took back: do not save it again' : ''}`).join('; ')}]` : '';
    if (s.type === 'app') return actionsForModel(m);
    const n = m.metadata.files?.[s.index], what = n && KIND[n.kind].name.toLowerCase();
    if (s.type === 'file') return n?.id ? `[You made the ${what} "${n.title}" (file ${n.id}).]` : `[You tried to make "${s.title}", but it failed.]`;
    if (s.type === 'edit') return n?.count ? `[You changed the ${what} "${n.title}" (file ${n.id}).]` : '[You tried to change a file, but the change did not fit.]';
    if (s.type === 'suggest') { const a = m.metadata.suggest?.[s.index]; return `[You suggested a file. ${a === 'yes' ? 'The user accepted.' : a === 'no' ? 'The user declined.' : 'The user did not react.'}]`; }
    return `\`\`\`${s.type === 'ui' ? 'openui-lang' : s.type}${s.title ? ` title="${s.title}"` : ''}\n${s.code}\n\`\`\``;
  }), ...card].filter(Boolean).join('\n\n');
}
/** What has been suggested so far, so that it is not repeated. */
export function suggestions(path: ChatMessage[]) {
  const declined: string[] = []; let any = false;
  for (const m of path) if (m.role === 'assistant') for (const s of segments(textOf(m), false)) if (s.type === 'suggest') { any = true; if (m.metadata.suggest?.[s.index] === 'no') { try { const j = JSON.parse(s.code); declined.push(`${KIND[j.kind as FileKind]?.name.toLowerCase() ?? 'file'} "${j.title}"`); } catch { /* unreadable */ } } }
  return { declined, suggested: any };
}

/* ---------- comments that the AI carries out ---------- */
const running = new Map<string, AbortController>(), line = new Map<string, Promise<unknown>>();
export const stopFile = (id: string) => running.get(id)?.abort();
/** Describes the spot of a comment in terms the model can find in the file. */
function spot(a: Anchor, d: FileData): string {
  if (a.whole) return 'the whole file';
  const share = (n: number) => `${Math.round(n * 100)}%`, out: string[] = [];
  if (d.kind === 'doc') {
    out.push(a.units?.length ? `block${a.units.length > 1 ? 's' : ''} ${a.units.join(', ')}` : 'no block');
    if (a.quote) out.push(`exactly these words: "${a.quote}"`);
    if (a.rect && !a.quote) out.push(`the area from ${share(a.rect.x)} to ${share(a.rect.x + a.rect.w)} across and ${share(a.rect.y)} to ${share(a.rect.y + a.rect.h)} down those blocks`);
  } else if (d.kind === 'deck') {
    const i = d.slides.findIndex((s) => s.id === a.slide), s = d.slides[i];
    out.push(s ? `slide ${i + 1} (${s.id})` : 'a slide that is gone');
    if (a.units?.length) out.push(`element${a.units.length > 1 ? 's' : ''} ${a.units.join(', ')}`); else if (!a.rect) out.push('the whole slide');
    if (a.quote) out.push(`exactly these words: "${a.quote}"`);
    if (a.rect) out.push(`the area x ${Math.round(a.rect.x)} to ${Math.round(a.rect.x + a.rect.w)}, y ${Math.round(a.rect.y)} to ${Math.round(a.rect.y + a.rect.h)}${a.units?.length ? '' : ', which is empty now'}`);
  } else { const t = d.tabs.find((x) => x.id === a.tab); out.push(`sheet "${t?.name ?? ''}"`, a.range ? `cells ${a.range}` : 'the whole sheet'); if (a.units?.length) out.push(`the chart ${a.units.join(', ')}`); }
  return out.join(', ');
}
export function carryOut(fileId: string, ids: string[], model?: string) {
  const f = files.get(fileId);
  if (!f) return;
  const list = comments.list(fileId).filter((c) => ids.includes(c.id) && c.state !== 'working');
  if (!list.length) return;
  list.forEach((c) => comments.set(c.id, { state: 'working', reply: '' }));
  comments.tell(fileId);
  const next = (line.get(fileId) ?? Promise.resolve()).then(() => work(fileId, list, model)).catch((e) => console.error('[comment]', e));
  line.set(fileId, next);
  void next.finally(() => { if (line.get(fileId) === next) line.delete(fileId); });
}
async function work(fileId: string, list: FileComment[], wish?: string) {
  const f = files.get(fileId);
  if (!f) return;
  const s = getSettings(), thread = f.meta.threadId ? threads.get(f.meta.threadId) : undefined, model = [wish, thread?.model, s.defaultModel].find((m) => m && findModel(m)), stop = new AbortController(), path = thread ? messages.path(thread.id, thread.leaf) : [], pictures = picturesOf(path);
  const fail = (reply: string) => { list.forEach((c) => comments.set(c.id, { state: 'failed', reply })); comments.tell(fileId); };
  if (!model) return fail('No model is available. Pick one in Settings.');
  running.set(fileId, stop);
  try {
    const talk = path.slice(-6).map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${shortened(m, textOf(m)).slice(0, 900)}`).join('\n').slice(-3500);
    const { text } = await generateText({
      model: resolveModel(model, { effort: 'medium', search: false }), instructions: commentPrompt(f.meta.kind), maxRetries: 1, abortSignal: AbortSignal.any([stop.signal, AbortSignal.timeout(300_000)]),
      prompt: `<file title="${f.meta.title}">\n${withValues(f.data, 90_000)}\n</file>\n${talk ? `<conversation-it-came-from>\n${talk}\n</conversation-it-came-from>\n` : ''}${pictures.length ? `The user's pictures: ${pictures.map((_, i) => `image:${i + 1}`).join(', ')}\n` : ''}${list.map((c, i) => `<comment n="${i + 1}">\nSpot: ${spot(c.anchor, f.data)}\nComment: ${c.text}\n</comment>`).join('\n')}`,
    });
    const now = files.get(fileId);
    if (!now) return;
    const block = [...text.matchAll(/^ {0,3}(`{3,})\s*edit\b[^\n]*\n([\s\S]*?)(?:\n {0,3}\1\s*$|$(?![\s\S]))/gm)].map((m) => m[2]!).join('\n'), r = block.trim() ? applyEdits(now.data, block, finder(pictures)) : null, reply = (n: number) => words(text.match(new RegExp(`<reply\\s+n="${n}"\\s*>([\\s\\S]*?)</reply>`))?.[1] ?? '');
    const lone = words(text.replace(/`{3,}[\s\S]*/, '')).slice(0, 600);
    if (r?.count) {
      const before = lastVersion(fileId)!.id as string, same = r.data === now.data && !r.title;
      if (!same) { files.write(fileId, { data: r.data, ...(r.title && { title: r.title }) }, list[0]!.text.slice(0, 90), 'ai'); emit({ type: 'file-changed', id: fileId, units: r.units }); }
      list.forEach((c, i) => comments.set(c.id, { state: 'done', reply: reply(i + 1) || lone || 'Done.', versionBefore: before }));
    } else if (block.trim()) return fail('The change did not fit the file. Try again, or select a smaller area.');
    else list.forEach((c, i) => comments.set(c.id, { state: 'done', reply: reply(i + 1) || lone || 'Nothing needed to change.', versionBefore: null }));
    comments.tell(fileId);
  } catch (e) {
    const raw = e instanceof Error ? e.message : String(e), auth = /sign in|log ?in|not logged|unauthori|\b401\b/i.test(raw);
    if (auth) noteAuthFailure(model.split(':')[0]!);
    fail(stop.signal.aborted ? 'Stopped.' : auth ? 'This model needs you to sign in again. Open Settings, Models and sign-in.' : /limit|quota|\b429\b/i.test(raw) ? 'This plan has reached its limit for now. Pick another model and try again.' : `It did not work: ${raw.slice(0, 200)}`);
  } finally { if (running.get(fileId) === stop) running.delete(fileId); }
}
export function repairFiles() { run("UPDATE file_comments SET state = 'failed', reply = 'The app was restarted before this was done.' WHERE state = 'working'"); }

export function checkedFile(b: any): { kind: FileKind; data: FileData } | null {
  if (!validFile(b?.data)) return null;
  return { kind: b.data.kind, data: b.data };
}
export { isRtlText, uploads };
export type { SheetData };
