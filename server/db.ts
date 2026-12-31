import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { chmodSync, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type {
  ChatMessage, CustomComponent, MemoryItem, MemoryKind, Notice, Project, ProjectFile, SavedPrompt, SearchHit, Settings, Style, Thread,
} from '../shared/types';
import { DEFAULT_SETTINGS } from '../shared/types';
import type { Schedule } from '../shared/schedule';
import { readable } from '../src/lib/segments';

/** Chats live on the SSD in the user's data folder, never inside the source tree. */
/** The folder kept its first name when the app was renamed, so nobody's chats have to move. */
export const DATA_DIR = process.env.AICHAT_DATA ?? join(homedir(), '.local/share/weft');
mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
const file = join(DATA_DIR, 'weft.db');
export const db = new DatabaseSync(file);
chmodSync(file, 0o600);

db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, icon TEXT NOT NULL DEFAULT 'folder', color TEXT NOT NULL DEFAULT 'blue',
  description TEXT NOT NULL DEFAULT '', instructions TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL, updated INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS project_files (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL, content TEXT NOT NULL, created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS threads (
  id TEXT PRIMARY KEY, title TEXT NOT NULL DEFAULT '', title_source TEXT NOT NULL DEFAULT 'none',
  project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
  pinned INTEGER NOT NULL DEFAULT 0, archived INTEGER NOT NULL DEFAULT 0, temporary INTEGER NOT NULL DEFAULT 0,
  model TEXT NOT NULL DEFAULT '', leaf TEXT, created INTEGER NOT NULL, updated INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY, thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE, parent_id TEXT,
  role TEXT NOT NULL, parts TEXT NOT NULL, metadata TEXT NOT NULL DEFAULT '{}', created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS messages_thread ON messages(thread_id, created);
CREATE INDEX IF NOT EXISTS threads_updated ON threads(updated DESC);
CREATE VIRTUAL TABLE IF NOT EXISTS search USING fts5(body, message_id UNINDEXED, thread_id UNINDEXED, tokenize = 'unicode61 remove_diacritics 2');
CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS memories (id TEXT PRIMARY KEY, text TEXT NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS prompts (id TEXT PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS styles (id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL, instructions TEXT NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS components (
  id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, description TEXT NOT NULL, code TEXT NOT NULL, props TEXT NOT NULL DEFAULT '{}',
  enabled INTEGER NOT NULL DEFAULT 1, created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS usage (
  day TEXT NOT NULL, model TEXT NOT NULL, messages INTEGER NOT NULL DEFAULT 0, input INTEGER NOT NULL DEFAULT 0, output INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, model)
);
CREATE TABLE IF NOT EXISTS files (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL, title TEXT NOT NULL, data TEXT NOT NULL,
  project_id TEXT REFERENCES projects(id) ON DELETE SET NULL, thread_id TEXT REFERENCES threads(id) ON DELETE SET NULL,
  temporary INTEGER NOT NULL DEFAULT 0, version INTEGER NOT NULL DEFAULT 1, created INTEGER NOT NULL, updated INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS file_versions (
  id TEXT PRIMARY KEY, file_id TEXT NOT NULL REFERENCES files(id) ON DELETE CASCADE,
  title TEXT NOT NULL, data TEXT NOT NULL, note TEXT NOT NULL, by TEXT NOT NULL, created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS file_versions_file ON file_versions(file_id);
CREATE TABLE IF NOT EXISTS file_comments (
  id TEXT PRIMARY KEY, file_id TEXT NOT NULL REFERENCES files(id) ON DELETE CASCADE,
  anchor TEXT NOT NULL, text TEXT NOT NULL, state TEXT NOT NULL, reply TEXT NOT NULL, version_before TEXT, created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS file_comments_file ON file_comments(file_id);
CREATE TABLE IF NOT EXISTS schedules (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, kind TEXT NOT NULL, text TEXT NOT NULL, rule TEXT NOT NULL, zone TEXT NOT NULL,
  is_on INTEGER NOT NULL DEFAULT 1, tell TEXT NOT NULL DEFAULT 'always', model TEXT NOT NULL DEFAULT '', effort TEXT NOT NULL DEFAULT 'medium', search INTEGER NOT NULL DEFAULT 0,
  project_id TEXT REFERENCES projects(id) ON DELETE SET NULL, into_chat TEXT NOT NULL DEFAULT 'same', thread_id TEXT REFERENCES threads(id) ON DELETE SET NULL,
  next INTEGER, last INTEGER, state TEXT NOT NULL DEFAULT 'idle', error TEXT, fails INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS notices (id TEXT PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL, path TEXT NOT NULL, bad INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
DELETE FROM files WHERE temporary = 1;
DELETE FROM threads WHERE temporary = 1;
DELETE FROM search WHERE thread_id NOT IN (SELECT id FROM threads);
`);
// Columns that came later.
const memoryColumns = (db.prepare('PRAGMA table_info(memories)').all() as { name: string }[]).map((c) => c.name);
for (const [name, kind] of [['source', "TEXT NOT NULL DEFAULT 'you'"], ['thread_id', 'TEXT'], ['updated', 'INTEGER'], ['kind', 'TEXT'], ['project_id', 'TEXT REFERENCES projects(id) ON DELETE CASCADE']] as const) if (!memoryColumns.includes(name)) db.exec(`ALTER TABLE memories ADD COLUMN ${name} ${kind}`);

type Row = Record<string, any>;
export const all = (sql: string, ...p: SQLInputValue[]) => db.prepare(sql).all(...p) as Row[];
export const one = (sql: string, ...p: SQLInputValue[]) => db.prepare(sql).get(...p) as Row | undefined;
export const run = (sql: string, ...p: SQLInputValue[]) => db.prepare(sql).run(...p);

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
export const newId = () => {
  const b = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(b, (x) => ALPHABET[x % 36]).join('');
};

export function tx<T>(fn: () => T): T {
  db.exec('BEGIN');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

/* ---------- settings ---------- */
export const kvGet = (key: string) => {
  const r = one('SELECT value FROM kv WHERE key = ?', key);
  return r ? JSON.parse(r.value) : undefined;
};
export const kvSet = (key: string, value: unknown) =>
  run('INSERT INTO kv(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, JSON.stringify(value));

export const getSettings = (): Settings => ({ ...DEFAULT_SETTINGS, ...(kvGet('settings') ?? {}) });
export const saveSettings = (patch: Partial<Settings>): Settings => {
  const known = Object.fromEntries(Object.entries(patch).filter(([k]) => k in DEFAULT_SETTINGS));
  const next = { ...getSettings(), ...known };
  kvSet('settings', next);
  return next;
};
/** The clock of the device the user has in front of them. The computer the app runs on may be set to another one. */
export const userZone = (): string => kvGet('zone') ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
export const saveZone = (z: string) => { if (z !== kvGet('zone')) kvSet('zone', z); };
export interface Endpoint { id: string; name: string; baseURL: string; apiKey: string; models: string[] }
export const getEndpoints = (): Endpoint[] => kvGet('endpoints') ?? [];
export const saveEndpoints = (e: Endpoint[]) => kvSet('endpoints', e);

/* ---------- projects ---------- */
const toProject = (r: Row): Project => ({
  id: r.id, name: r.name, icon: r.icon, color: r.color, description: r.description, instructions: r.instructions,
  created: r.created, updated: r.updated, threads: r.n ?? 0,
});
export const projects = {
  list: () => all('SELECT p.*, (SELECT count(*) FROM threads t WHERE t.project_id = p.id AND t.archived = 0) n FROM projects p ORDER BY updated DESC').map(toProject),
  get: (id: string) => { const r = one('SELECT * FROM projects WHERE id = ?', id); return r && toProject(r); },
  create(p: Partial<Project>) {
    const id = newId(), t = Date.now();
    run('INSERT INTO projects VALUES(?,?,?,?,?,?,?,?)', id, p.name?.trim() || 'Untitled project', p.icon ?? 'folder', p.color ?? 'blue', p.description ?? '', p.instructions ?? '', t, t);
    return this.get(id)!;
  },
  update(id: string, p: Partial<Project>) {
    const c = this.get(id);
    if (!c) return undefined;
    const n = { ...c, ...p };
    run('UPDATE projects SET name=?, icon=?, color=?, description=?, instructions=?, updated=? WHERE id=?', n.name, n.icon, n.color, n.description, n.instructions, Date.now(), id);
    return this.get(id);
  },
  remove: (id: string) => run('DELETE FROM projects WHERE id = ?', id),
  files: (id: string): ProjectFile[] => all('SELECT * FROM project_files WHERE project_id = ? ORDER BY created', id)
    .map((r) => ({ id: r.id, name: r.name, size: Buffer.byteLength(r.content), created: r.created })),
  fileContents: (id: string) => all('SELECT name, content FROM project_files WHERE project_id = ? ORDER BY created', id) as { name: string; content: string }[],
  addFile(id: string, name: string, content: string) {
    run('INSERT INTO project_files VALUES(?,?,?,?,?)', newId(), id, name, content, Date.now());
    return this.files(id);
  },
  removeFile: (id: string) => run('DELETE FROM project_files WHERE id = ?', id),
};

/* ---------- threads ---------- */
const toThread = (r: Row): Thread => ({
  id: r.id, title: r.title, titleSource: r.title_source, projectId: r.project_id, pinned: !!r.pinned, archived: !!r.archived,
  temporary: !!r.temporary, model: r.model, leaf: r.leaf, created: r.created, updated: r.updated,
});
export const threads = {
  list: () => all('SELECT * FROM threads WHERE temporary = 0 ORDER BY updated DESC').map(toThread),
  get: (id: string) => { const r = one('SELECT * FROM threads WHERE id = ?', id); return r && toThread(r); },
  create(t: Partial<Thread>) {
    const id = newId(), now = Date.now();
    run('INSERT INTO threads(id,title,title_source,project_id,temporary,model,created,updated) VALUES(?,?,?,?,?,?,?,?)',
      id, t.title ?? '', t.titleSource ?? 'none', t.projectId ?? null, t.temporary ? 1 : 0, t.model ?? '', now, now);
    return this.get(id)!;
  },
  update(id: string, p: Partial<Thread>, touch = false) {
    const c = this.get(id);
    if (!c) return undefined;
    const n = { ...c, ...p };
    run('UPDATE threads SET title=?, title_source=?, project_id=?, pinned=?, archived=?, temporary=?, model=?, leaf=?, updated=? WHERE id=?',
      n.title, n.titleSource, n.projectId, +n.pinned, +n.archived, +n.temporary, n.model, n.leaf, touch ? Date.now() : c.updated, id);
    return this.get(id);
  },
  remove(id: string) {
    run('DELETE FROM search WHERE thread_id = ?', id);
    run('DELETE FROM threads WHERE id = ?', id);
  },
  removeAll: () => tx(() => { db.exec('DELETE FROM search; DELETE FROM threads;'); }),
};

/* ---------- messages (a tree: every edit or retry is a sibling) ---------- */
const toMessage = (r: Row): ChatMessage => ({
  id: r.id, threadId: r.thread_id, parentId: r.parent_id, role: r.role, parts: JSON.parse(r.parts), metadata: JSON.parse(r.metadata), created: r.created,
});
const plain = (parts: any[]) => parts.filter((p) => p.type === 'text').map((p) => (/^ {0,3}```(document|spreadsheet|presentation|edit|suggest|remember|app)/m.test(p.text) ? readable(p.text) : p.text)).join('\n');
export const messages = {
  list: (threadId: string) => all('SELECT * FROM messages WHERE thread_id = ? ORDER BY created, rowid', threadId).map(toMessage),
  get: (id: string) => { const r = one('SELECT * FROM messages WHERE id = ?', id); return r && toMessage(r); },
  save(m: ChatMessage, temporary = false) {
    run(`INSERT INTO messages VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET parts = excluded.parts, metadata = excluded.metadata`,
      m.id, m.threadId, m.parentId, m.role, JSON.stringify(m.parts), JSON.stringify(m.metadata ?? {}), m.created);
    if (temporary) return;
    run('DELETE FROM search WHERE message_id = ?', m.id);
    const body = plain(m.parts);
    if (body) run('INSERT INTO search VALUES(?,?,?)', body, m.id, m.threadId);
  },
  path(threadId: string, leaf: string | null): ChatMessage[] {
    const by = new Map(this.list(threadId).map((m) => [m.id, m]));
    const out: ChatMessage[] = [];
    for (let m = leaf ? by.get(leaf) : undefined; m; m = m.parentId ? by.get(m.parentId) : undefined) out.unshift(m);
    return out;
  },
  /** Removes a message and everything that grew from it. */
  remove(id: string) {
    const ids = all('WITH RECURSIVE t(id) AS (SELECT ? UNION ALL SELECT m.id FROM messages m JOIN t ON m.parent_id = t.id) SELECT id FROM t', id).map((r) => r.id);
    tx(() => ids.forEach((x) => { run('DELETE FROM search WHERE message_id = ?', x); run('DELETE FROM messages WHERE id = ?', x); }));
    return ids as string[];
  },
};

export function search(q: string): SearchHit[] {
  const terms = q.match(/[\p{L}\p{N}]+/gu);
  if (!terms) return [];
  const match = terms.map((t) => `"${t}"*`).join(' ');
  return all(
    `SELECT s.thread_id, s.message_id, t.title, t.updated, snippet(search, 0, '\u0001', '\u0002', '…', 14) snip
     FROM search s JOIN threads t ON t.id = s.thread_id WHERE search MATCH ? ORDER BY rank LIMIT 30`, match,
  ).map((r) => ({ threadId: r.thread_id, messageId: r.message_id, title: r.title, snippet: r.snip, updated: r.updated }));
}

/* ---------- uploads: one file each, named by a random id ---------- */
const UPLOADS = join(DATA_DIR, 'uploads');
mkdirSync(UPLOADS, { recursive: true, mode: 0o700 });
const uploadId = (url: unknown) => String(url).match(/^\/api\/uploads\/([a-z0-9]{16})$/)?.[1];
export const uploads = {
  save(bytes: Uint8Array) { const id = newId(); writeFileSync(join(UPLOADS, id), bytes, { mode: 0o600 }); return `/api/uploads/${id}`; },
  read(url: unknown): Buffer | undefined { const id = uploadId(url); try { return id ? readFileSync(join(UPLOADS, id)) : undefined; } catch { return undefined; } },
  /** Removes files that no message, document or older version uses, once they are a day old. */
  sweep() {
    for (const id of readdirSync(UPLOADS)) {
      if (Date.now() - statSync(join(UPLOADS, id)).mtimeMs < 86_400_000) continue;
      if (!one("SELECT 1 FROM messages WHERE parts LIKE '%/api/uploads/' || ? || '%' LIMIT 1", id) && !one("SELECT 1 FROM files WHERE data LIKE '%/api/uploads/' || ? || '%' UNION ALL SELECT 1 FROM file_versions WHERE data LIKE '%/api/uploads/' || ? || '%' LIMIT 1", id, id)) unlinkSync(join(UPLOADS, id));
    }
  },
};

/* ---------- small collections ---------- */
export const memories = {
  list: () => all('SELECT id, text, created, updated, source, thread_id AS threadId, kind, project_id AS projectId FROM memories ORDER BY created, rowid') as unknown as MemoryItem[],
  /** What a chat may see: the general notes, and those of its own project. */
  seen(projectId: string | null) { return this.list().filter((m) => !m.projectId || m.projectId === projectId); },
  add(text: string, source: 'you' | 'chat' = 'you', threadId: string | null = null, id = newId(), o: { kind?: MemoryKind | null; projectId?: string | null; created?: number; updated?: number | null } = {}) {
    run('INSERT OR IGNORE INTO memories(id, text, created, source, thread_id, kind, project_id, updated) VALUES(?,?,?,?,?,?,?,?)', id, text.trim(), o.created ?? Date.now(), source, threadId, o.kind ?? null, o.projectId && projects.get(o.projectId) ? o.projectId : null, o.updated ?? null); return id;
  },
  /** Moves a note to another group or project. The words and the date stay. */
  place(id: string, o: { kind?: MemoryKind | null; projectId?: string | null }) { if (o.kind !== undefined) run('UPDATE memories SET kind=? WHERE id=?', o.kind, id); if (o.projectId !== undefined) run('UPDATE memories SET project_id=? WHERE id=?', o.projectId && projects.get(o.projectId) ? o.projectId : null, id); },
  update(id: string, text: string, source?: 'you' | 'chat', threadId?: string | null) { run('UPDATE memories SET text=?, updated=? WHERE id=?', text.trim(), Date.now(), id); if (source) run('UPDATE memories SET source=?, thread_id=? WHERE id=?', source, threadId ?? null, id); return this.list(); },
  remove(id: string) { run('DELETE FROM memories WHERE id=?', id); return this.list(); },
  clear() { run('DELETE FROM memories'); return this.list(); },
};
export const prompts = {
  list: () => all('SELECT * FROM prompts ORDER BY title') as unknown as SavedPrompt[],
  save(p: Partial<SavedPrompt>) {
    run('INSERT INTO prompts VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title, body=excluded.body', p.id || newId(), p.title?.trim() || 'Untitled', p.body ?? '', Date.now());
    return this.list();
  },
  remove(id: string) { run('DELETE FROM prompts WHERE id=?', id); return this.list(); },
};
export const styles = {
  list: () => all('SELECT * FROM styles ORDER BY created') as unknown as Style[],
  save(s: Partial<Style>) {
    run('INSERT INTO styles VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name, description=excluded.description, instructions=excluded.instructions',
      s.id || newId(), s.name?.trim() || 'My style', s.description ?? '', s.instructions ?? '', Date.now());
    return this.list();
  },
  remove(id: string) { run('DELETE FROM styles WHERE id=?', id); return this.list(); },
};
const toComponent = (r: Row): CustomComponent => ({ ...(r as any), enabled: !!r.enabled });
export const components = {
  list: () => all('SELECT * FROM components ORDER BY created DESC').map(toComponent),
  save(c: Partial<CustomComponent>) {
    const name = (c.name ?? 'MyComponent').replace(/[^A-Za-z0-9]/g, '').replace(/^[^A-Za-z]+/, '') || 'MyComponent';
    const id = c.id || (one('SELECT id FROM components WHERE name = ?', name)?.id as string) || newId();
    run(`INSERT INTO components VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name, description=excluded.description,
         code=excluded.code, props=excluded.props, enabled=excluded.enabled`,
      id, name[0]!.toUpperCase() + name.slice(1), c.description ?? '', c.code ?? '', c.props ?? '{}', +(c.enabled ?? true), Date.now());
    return this.list();
  },
  remove(id: string) { run('DELETE FROM components WHERE id=?', id); return this.list(); },
};

/* ---------- scheduled tasks, and what the user should see ---------- */
const toSchedule = (r: Row): Schedule => ({
  id: r.id, title: r.title, kind: r.kind, text: r.text, rule: JSON.parse(r.rule), zone: r.zone, on: !!r.is_on, tell: r.tell, model: r.model, effort: r.effort, search: !!r.search,
  projectId: r.project_id, into: r.into_chat, threadId: r.thread_id, next: r.next, last: r.last, state: r.state, error: r.error, fails: r.fails, created: r.created,
});
export const schedules = {
  list: () => all('SELECT * FROM schedules ORDER BY is_on DESC, next IS NULL, next, created DESC').map(toSchedule),
  get: (id: string) => { const r = one('SELECT * FROM schedules WHERE id = ?', id); return r && toSchedule(r); },
  put(s: Schedule) {
    run(`INSERT INTO schedules VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title, kind=excluded.kind, text=excluded.text, rule=excluded.rule, zone=excluded.zone,
      is_on=excluded.is_on, tell=excluded.tell, model=excluded.model, effort=excluded.effort, search=excluded.search, project_id=excluded.project_id, into_chat=excluded.into_chat, thread_id=excluded.thread_id,
      next=excluded.next, last=excluded.last, state=excluded.state, error=excluded.error, fails=excluded.fails`,
      s.id, s.title, s.kind, s.text, JSON.stringify(s.rule), s.zone, +s.on, s.tell, s.model, s.effort, +s.search, s.projectId, s.into, s.threadId, s.next, s.last, s.state, s.error, s.fails, s.created);
    return this.get(s.id)!;
  },
  patch(id: string, p: Partial<Schedule>) { const c = this.get(id); return c && this.put({ ...c, ...p }); },
  remove: (id: string) => run('DELETE FROM schedules WHERE id = ?', id),
};
export const notices = {
  list: () => all('SELECT * FROM notices ORDER BY created DESC').map((r) => ({ ...r, bad: !!r.bad })) as unknown as Notice[],
  add(n: Omit<Notice, 'id' | 'created'>) { run('INSERT INTO notices VALUES(?,?,?,?,?,?)', newId(), n.title, n.body, n.path, +n.bad, Date.now()); run('DELETE FROM notices WHERE id NOT IN (SELECT id FROM notices ORDER BY created DESC LIMIT 50)'); },
  seen: (o: { id?: string; path?: string }) => (o.id ? run('DELETE FROM notices WHERE id = ?', o.id) : o.path ? run('DELETE FROM notices WHERE path = ?', o.path) : run('DELETE FROM notices')),
};

export const usage = {
  add(model: string, input: number, output: number) {
    const day = new Date().toLocaleDateString('en-CA');
    run(`INSERT INTO usage VALUES(?,?,1,?,?) ON CONFLICT(day, model) DO UPDATE SET messages = messages + 1, input = input + excluded.input, output = output + excluded.output`, day, model, input, output);
  },
  list: () => all('SELECT * FROM usage ORDER BY day') as unknown as { day: string; model: string; messages: number; input: number; output: number }[],
};
