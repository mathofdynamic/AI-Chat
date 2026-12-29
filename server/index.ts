import { existsSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '@hono/node-server';
import { getConnInfo } from '@hono/node-server/conninfo';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono, type Context } from 'hono';
import { compress } from 'hono/compress';
import { streamSSE } from 'hono/streaming';
import type { SendRequest, Thread } from '../shared/types';
import {
  components, run, getEndpoints, getSettings, memories, messages, newId, projects, prompts, saveEndpoints, saveSettings, search, styles, threads, uploads, usage,
} from './db';
import { allRunning, emit, follow, onEvent, repairInterrupted, RequestError, retitle, running, send, stop } from './generate';
import { carryOut, checkedFile, comments, files, repairFiles, stopFile } from './files';
import { emptyFile, type Anchor, type FileKind } from '../shared/files';
import { cancelCodexLogin, closeProviders, connections, forgetConnections, listModels, loginState, startCodexLogin } from './providers';

(globalThis as any).AI_SDK_LOG_WARNINGS = false;
// A provider reports a failed sign-in from a background callback. It must not take the server down.
process.on('uncaughtException', (e) => console.error('[uncaught]', e?.message ?? e));
process.on('unhandledRejection', (e: any) => console.error('[unhandled]', String(e?.message ?? e).slice(0, 300)));

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.AICHAT_DIST ?? join(ROOT, 'node_modules/.aichat-dist');
const PORT = Number(process.env.PORT ?? 4850);
const app = new Hono();
const body = (c: Context): Promise<any> => c.req.json();

/**
 * This app can spend the user's subscriptions and holds private chats, so it answers only this
 * computer and the user's own Tailscale devices, and only pages it served itself.
 */
const trusted = (ip = '') => {
  const v4 = ip.replace(/^::ffff:/, '');
  if (v4 === '127.0.0.1' || v4 === '::1') return true;
  const [a, b] = v4.split('.').map(Number);
  return (a === 100 && b! >= 64 && b! <= 127) || v4.toLowerCase().startsWith('fd7a:115c:a1e0:');
};
const goodHost = (host = '') => /^(localhost|127\.0\.0\.1|\[::1\]|100\.\d+\.\d+\.\d+|[\w-]+|[\w-]+\.[\w-]+\.ts\.net)(:\d+)?$/i.test(host);
app.use(async (c, next) => {
  if (!trusted(getConnInfo(c).remote.address)) return c.text('AI Chat only answers this computer and your Tailscale devices.', 403);
  if (!goodHost(c.req.header('host'))) return c.text('Unknown host', 403);
  const origin = c.req.header('origin');
  if (c.req.path.startsWith('/api/') && origin && origin.replace(/^https?:\/\//, '') !== c.req.header('host')) return c.text('Blocked', 403);
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('Referrer-Policy', 'no-referrer');
  await next();
});
app.onError((e, c) => {
  if (e instanceof RequestError) return c.json({ error: e.message }, 400);
  console.error('[api]', e);
  return c.json({ error: e.message || 'Something went wrong.' }, 500);
});

const api = new Hono();
api.get('/boot', async (c) => c.json({
  settings: getSettings(), models: listModels(), projects: projects.list(), threads: threads.list(), running: allRunning(),
  memories: memories.list(), prompts: prompts.list(), styles: styles.list(), components: components.list(),
}));
api.get('/models', (c) => c.json(listModels()));

api.patch('/settings', async (c) => c.json(saveSettings(await body(c))));

/* chat */
api.post('/send', async (c) => c.json(send((await body(c)) as SendRequest)));
/* uploads start as soon as a file is attached, so sending never waits for a large body */
api.post('/uploads', async (c) => {
  if (Number(c.req.header('content-length') ?? 0) > 12e6) return c.json({ error: 'Files up to 12 MB only.' }, 413);
  const bytes = new Uint8Array(await c.req.arrayBuffer());
  if (!bytes.length || bytes.length > 12e6) return c.json({ error: 'Files up to 12 MB only.' }, 413);
  return c.json({ url: uploads.save(bytes), size: bytes.length });
});
api.get('/uploads/:id', (c) => {
  const bytes = uploads.read(`/api/uploads/${c.req.param('id')}`);
  if (!bytes) return c.text('Not found', 404);
  // The type comes from the bytes, never from the sender, so nothing here can run as a page.
  const h = bytes.subarray(0, 12).toString('latin1');
  const type = h.startsWith('\x89PNG') ? 'image/png' : h.startsWith('\xff\xd8') ? 'image/jpeg' : h.startsWith('GIF8') ? 'image/gif' : h.startsWith('RIFF') && h.endsWith('WEBP') ? 'image/webp' : 'text/plain; charset=utf-8';
  return c.body(new Uint8Array(bytes), 200, { 'Content-Type': type, 'Cache-Control': 'private, max-age=31536000, immutable' });
});
api.post('/stop', async (c) => { stop((await body(c)).ids ?? []); return c.json({ ok: true }); });
api.get('/runs/:id', (c) => streamSSE(c, async (s) => {
  let release!: () => void;
  const ended = new Promise<void>((r) => { release = r; });
  let queue = Promise.resolve();
  const off = follow(c.req.param('id'), (chunk) => {
    queue = queue.then(() => s.writeSSE({ data: chunk ? JSON.stringify(chunk) : '[DONE]' })).catch(() => {});
    if (!chunk) void queue.then(release);
  });
  if (!off) { await s.writeSSE({ data: '[GONE]' }); return; }
  s.onAbort(() => { off(); release(); });
  await ended;
}));
api.get('/events', (c) => streamSSE(c, async (s) => {
  let release!: () => void;
  const ended = new Promise<void>((r) => { release = r; });
  const off = onEvent((e) => { void s.writeSSE({ data: JSON.stringify(e) }).catch(() => {}); });
  const beat = setInterval(() => void s.writeSSE({ event: 'ping', data: '' }).catch(() => {}), 25_000);
  s.onAbort(() => { off(); clearInterval(beat); release(); });
  await ended;
}));

/* threads */
api.get('/threads/:id', (c) => {
  const thread = threads.get(c.req.param('id'));
  return thread ? c.json({ thread, messages: messages.list(thread.id), running: running(thread.id) }) : c.json({ error: 'This conversation no longer exists.' }, 404);
});
api.patch('/threads/:id', async (c) => {
  const p = (await body(c)) as Partial<Thread>;
  const allowed: Partial<Thread> = {};
  for (const k of ['title', 'pinned', 'archived', 'projectId', 'leaf', 'model', 'temporary'] as const) if (k in p) (allowed as any)[k] = p[k];
  if (allowed.title !== undefined) allowed.titleSource = 'user';
  const thread = threads.update(c.req.param('id'), allowed);
  if (!thread) return c.json({ error: 'This conversation no longer exists.' }, 404);
  if (p.temporary === false) { run('UPDATE files SET temporary = 0 WHERE thread_id = ?', thread.id); }
  if (p.temporary === false) messages.list(thread.id).forEach((m) => messages.save(m)); // now searchable
  emit({ type: 'thread', thread });
  return c.json(thread);
});
api.post('/threads/:id/retitle', async (c) => { await retitle(c.req.param('id')); return c.json(threads.get(c.req.param('id'))); });
api.delete('/threads/:id', (c) => {
  const id = c.req.param('id');
  stop(running(id));
  threads.remove(id);
  emit({ type: 'thread-removed', id });
  return c.json({ ok: true });
});
api.delete('/threads', (c) => { stop(allRunning().map((r) => r.id)); threads.removeAll(); return c.json({ ok: true }); });
/** Copies the conversation up to one message into a new thread. */
api.post('/threads/:id/fork', async (c) => {
  const from = threads.get(c.req.param('id'));
  const { leaf } = await body(c);
  if (!from) return c.json({ error: 'This conversation no longer exists.' }, 404);
  const path = messages.path(from.id, leaf);
  const next = threads.create({ title: from.title, titleSource: from.titleSource, projectId: from.projectId, model: from.model });
  let parent: string | null = null;
  for (const m of path) {
    const id = newId();
    const { compare: _drop, ...metadata } = m.metadata;
    messages.save({ ...m, id, threadId: next.id, parentId: parent, metadata });
    parent = id;
  }
  const thread = threads.update(next.id, { leaf: parent }, true)!;
  emit({ type: 'thread', thread });
  return c.json(thread);
});
api.patch('/messages/:id', async (c) => {
  const m = messages.get(c.req.param('id'));
  if (!m) return c.json({ error: 'Message not found.' }, 404);
  const { ui, suggest } = await body(c);
  if (ui) m.metadata.ui = { ...m.metadata.ui, ...ui };
  if (suggest) { m.metadata.suggest = { ...m.metadata.suggest, ...suggest }; emit({ type: 'message', message: m }); }
  messages.save(m, threads.get(m.threadId)?.temporary);
  return c.json({ ok: true });
});
api.delete('/messages/:id', (c) => {
  const m = messages.get(c.req.param('id'));
  if (!m) return c.json({ removed: [] });
  stop(running(m.threadId));
  const removed = messages.remove(m.id);
  const thread = threads.get(m.threadId)!;
  if (thread.leaf && removed.includes(thread.leaf)) threads.update(thread.id, { leaf: m.parentId });
  return c.json({ removed, leaf: threads.get(thread.id)!.leaf });
});
api.get('/search', (c) => c.json(search(c.req.query('q') ?? '')));

/* documents, spreadsheets and presentations */
const gone = (c: Context) => c.json({ error: 'This file no longer exists.' }, 404);
api.use('/files/*', async (c, next) => { if (Number(c.req.header('content-length') ?? 0) > 40e6) return c.json({ error: 'This file is too large. 40 MB at most.' }, 413); return next(); });
api.get('/files', (c) => c.json(files.list()));
api.post('/files', async (c) => {
  const b = await body(c), sent = b.data ? checkedFile(b) : null;
  if (b.data ? !sent : !['doc', 'sheet', 'deck'].includes(b.kind)) return c.json({ error: 'This file could not be read.' }, 400);
  return c.json(files.create({ kind: sent?.kind ?? (b.kind as FileKind), title: String(b.title ?? ''), data: sent?.data ?? emptyFile(b.kind, !!b.rtl), projectId: b.projectId ?? null }));
});
api.get('/files/:id', (c) => { const f = files.get(c.req.param('id')); return f ? c.json({ ...f, comments: comments.list(f.meta.id) }) : gone(c); });
api.put('/files/:id', async (c) => { const b = await body(c), sent = checkedFile(b), base = b.base ? checkedFile({ data: b.base })?.data : undefined; if (!sent) return c.json({ error: 'This file could not be read.' }, 400); const r = files.save(c.req.param('id'), sent.data, base, Number(b.version)); return r ? c.json(r) : gone(c); });
api.patch('/files/:id', async (c) => { const b = await body(c), m = files.update(c.req.param('id'), { ...(typeof b.title === 'string' && { title: b.title }), ...('projectId' in b && { projectId: b.projectId }) }); return m ? c.json(m) : gone(c); });
api.delete('/files/:id', (c) => { files.remove(c.req.param('id')); return c.json({ ok: true }); });
api.post('/files/:id/copy', (c) => { const f = files.get(c.req.param('id')); return f ? c.json(files.create({ kind: f.meta.kind, title: `${f.meta.title} (copy)`, data: f.data, projectId: f.meta.projectId })) : gone(c); });
api.get('/files/:id/versions', (c) => c.json(files.versions(c.req.param('id'))));
api.get('/files/:id/versions/:v', (c) => { const d = files.version(c.req.param('id'), c.req.param('v')); return d ? c.json(d) : gone(c); });
api.post('/files/:id/restore', async (c) => { const r = files.restore(c.req.param('id'), String((await body(c)).version)); return r ? c.json(r) : gone(c); });
api.post('/files/:id/undo', async (c) => {
  const b = await body(c), r = files.undo(c.req.param('id'), String(b.before));
  if (!r) return c.json({ error: 'This change can no longer be taken back. Older versions are in the history.' }, 400);
  if (b.comment) { comments.set(String(b.comment), { state: 'open', reply: '', versionBefore: null }); comments.tell(c.req.param('id')); }
  return c.json(r);
});
api.post('/files/:id/comments', async (c) => {
  const id = c.req.param('id'), b = await body(c);
  if (!files.get(id)) return gone(c);
  if (!String(b.text ?? '').trim() || !b.anchor) return c.json({ error: 'Write what should change.' }, 400);
  const made = comments.add(id, b.anchor as Anchor, String(b.text));
  if (b.ask) carryOut(id, [made], b.model);
  return c.json(comments.list(id));
});
api.post('/files/:id/ask', async (c) => { const b = await body(c); carryOut(c.req.param('id'), b.ids ?? [], b.model); return c.json(comments.list(c.req.param('id'))); });
api.post('/files/:id/stop', (c) => { stopFile(c.req.param('id')); return c.json({ ok: true }); });
api.patch('/comments/:id', async (c) => { const b = await body(c), f = comments.set(c.req.param('id'), { ...(b.text && { text: String(b.text) }), ...(['open', 'done'].includes(b.state) && { state: b.state }) }); return c.json(f ? comments.tell(f) : []); });
api.delete('/comments/:id', (c) => c.json(comments.remove(c.req.param('id')) ?? []));

/* projects */
api.post('/projects', async (c) => c.json(projects.create(await body(c))));
api.patch('/projects/:id', async (c) => c.json(projects.update(c.req.param('id'), await body(c))));
api.delete('/projects/:id', (c) => { projects.remove(c.req.param('id')); return c.json({ ok: true }); });
api.get('/projects/:id/previews', (c) => c.json(Object.fromEntries(threads.list().filter((t) => t.projectId === c.req.param('id') && t.leaf).map((t) => [t.id, (messages.get(t.leaf!)?.parts ?? []).filter((p) => p.type === 'text').map((p) => p.text).join(' ').slice(0, 4000)]))));
api.get('/projects/:id/files', (c) => c.json(projects.files(c.req.param('id'))));
api.post('/projects/:id/files', async (c) => {
  const { name, content } = await body(c);
  if (typeof content !== 'string' || content.length > 2_000_000) return c.json({ error: 'Text files up to 2 MB only.' }, 400);
  return c.json(projects.addFile(c.req.param('id'), String(name).slice(0, 200), content));
});
api.delete('/projects/:id/files/:file', (c) => { projects.removeFile(c.req.param('file')); return c.json(projects.files(c.req.param('id'))); });

/* small collections */
api.post('/memories', async (c) => c.json(memories.add((await body(c)).text)));
api.patch('/memories/:id', async (c) => c.json(memories.update(c.req.param('id'), (await body(c)).text)));
api.delete('/memories/:id', (c) => c.json(memories.remove(c.req.param('id'))));
api.post('/prompts', async (c) => c.json(prompts.save(await body(c))));
api.delete('/prompts/:id', (c) => c.json(prompts.remove(c.req.param('id'))));
api.post('/styles', async (c) => c.json(styles.save(await body(c))));
api.delete('/styles/:id', (c) => c.json(styles.remove(c.req.param('id'))));
api.post('/components', async (c) => c.json(components.save(await body(c))));
api.delete('/components/:id', (c) => c.json(components.remove(c.req.param('id'))));
api.get('/usage', (c) => c.json(usage.list()));
api.get('/export', (c) => {
  c.header('Content-Disposition', `attachment; filename="ai-chat-${new Date().toLocaleDateString('en-CA')}.json"`);
  return c.json({ exported: new Date().toISOString(), settings: getSettings(), projects: projects.list(), memories: memories.list(), prompts: prompts.list(), styles: styles.list(), components: components.list(), files: files.list().map((f) => ({ ...f, preview: undefined, data: files.get(f.id)!.data, comments: comments.list(f.id) })), threads: threads.list().map((t) => ({ ...t, messages: messages.list(t.id).map((m) => ({ ...m, parts: m.parts.map((p) => { const b = p.type === 'file' ? uploads.read(p.url) : undefined; return b ? { ...p, url: `data:${p.mediaType};base64,${b.toString('base64')}` } : p; }) })) })) });
});

/* connections */
api.get('/connections', async (c) => c.json(await connections(c.req.query('fresh') === '1')));
api.get('/connections/codex/login', (c) => c.json(loginState()));
api.post('/connections/codex/login', (c) => c.json(startCodexLogin()));
api.delete('/connections/codex/login', (c) => { cancelCodexLogin(); return c.json({ ok: true }); });
api.get('/endpoints', (c) => c.json(getEndpoints().map(({ apiKey, ...e }) => ({ ...e, hasKey: !!apiKey }))));
api.post('/endpoints', async (c) => {
  const b = await body(c);
  let url: URL;
  try { url = new URL(b.baseURL); } catch { return c.json({ error: 'The address must start with http:// or https://' }, 400); }
  if (!/^https?:$/.test(url.protocol)) return c.json({ error: 'The address must start with http:// or https://' }, 400);
  const list = getEndpoints();
  const old = list.find((e) => e.id === b.id);
  const models = (b.models as string[]).map((m) => m.trim()).filter(Boolean);
  if (!models.length) return c.json({ error: 'Add at least one model name.' }, 400);
  const next = { id: old?.id ?? `x${newId().slice(0, 8)}`, name: String(b.name || url.hostname), baseURL: url.href.replace(/\/$/, ''), apiKey: b.apiKey || old?.apiKey || '', models };
  saveEndpoints(old ? list.map((e) => (e.id === old.id ? next : e)) : [...list, next]);
  forgetConnections();
  return c.json({ ok: true });
});
api.delete('/endpoints/:id', (c) => { saveEndpoints(getEndpoints().filter((e) => e.id !== c.req.param('id'))); forgetConnections(); return c.json({ ok: true }); });

app.route('/api', api);

/* the app itself */
app.use(compress());
const root = relative(process.cwd(), DIST) || '.';
app.use('/assets/*', async (c, next) => { await next(); if (c.res.ok) c.header('Cache-Control', 'public, max-age=31536000, immutable'); });
app.use('/sandbox/*', async (c, next) => { await next(); c.header('Cache-Control', c.req.query('v') ? 'public, max-age=31536000, immutable' : 'no-cache'); });
app.use('*', serveStatic({ root }));
app.get('*', serveStatic({ path: join(root, 'index.html') }));

if (!existsSync(join(DIST, 'index.html'))) console.warn('The interface is not built yet. Run: npm run build');
repairInterrupted();
repairFiles();
uploads.sweep();
const server = serve({ fetch: app.fetch, port: PORT, hostname: '0.0.0.0' }, () => {
  const tail = Object.values(networkInterfaces()).flat().find((i) => i?.family === 'IPv4' && trusted(i.address) && !i.internal)?.address;
  console.log(`AI Chat is running\n  http://localhost:${PORT}${tail ? `\n  http://${tail}:${PORT}` : ''}`);
});
server.on('error', (e: NodeJS.ErrnoException) => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is already in use. Start with another one: PORT=4860 npm start` : e.message);
  process.exit(1);
});
const bye = () => { void closeProviders().finally(() => { server.close(); process.exit(0); }); };
process.on('SIGINT', bye);
process.on('SIGTERM', bye);
