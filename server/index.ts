import { existsSync, readFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { serve } from '@hono/node-server';
import { getConnInfo } from '@hono/node-server/conninfo';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono, type Context } from 'hono';
import { compress } from 'hono/compress';
import { streamSSE } from 'hono/streaming';
import type { SendRequest, Thread } from '../shared/types';
import {
  components, run, getEndpoints, getSettings, memories, messages, newId, notices, projects, prompts, saveEndpoints, saveSettings, saveZone, schedules, search, styles, threads, uploads, usage,
} from './db';
import { allRunning, compactNow, emit, guessNow, follow, onEvent, repairInterrupted, RequestError, retitle, roomNow, running, send, stop } from './generate';
import { carryOut, checkedFile, comments, files, repairFiles, stopFile } from './files';
import { emptyFile, type Anchor, type FileKind } from '../shared/files';
import { validZone } from '../shared/schedule';
import { kindOf, looksSecret, sortMemory, undoMemory } from './memory';
import { decide, stopActions, stopThread, undoAction } from './control';
import { fetchPack, onVoiceEvent, packs, removePack, secureAddress, stopPack, voiceFile } from './voice';
import { closeAll, connectAll, finishSignIn, gateway, listServers, onTools, readConfig, removeServer, retryServer, saveServer, setRule, signOut, startSignIn, switchServer } from './mcp';
import { isOwner } from './owner';
import { addDevice, listDevices, publicKey, push, removeDevice, tellNotices, windowOpen, windowSeen } from './push';
import { removeSchedule, saveSchedule, start, startClock, stopClock, stopSchedule } from './schedule';
import { closeDraft, finish, readyDraft, sharpen } from './draft';
import { stopCompact, undoCompact } from './room';
import { listKeys, makeKey, removeKey, shared } from './share';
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
/** The main script of the interface on disk. Its name changes with every version. */
const build = () => { try { return readFileSync(join(DIST, 'index.html'), 'utf8').match(/assets\/index-[\w-]+\.js/)?.[0]; } catch { return undefined; } };
api.get('/boot', async (c) => c.json({
  settings: getSettings(), models: listModels(), projects: projects.list(), threads: threads.list(), running: allRunning(),
  memories: memories.list(), prompts: prompts.list(), styles: styles.list(), components: components.list(),
  schedules: schedules.list(), servers: listServers(), notices: notices.list(), build: build(),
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
  const w = c.req.query('w'), left = w ? windowOpen(w) : () => {};
  s.onAbort(() => { off(); left(); clearInterval(beat); release(); });
  await ended;
}));

/* what the assistant does in the app */
const noCard = (c: Context) => c.json({ error: 'This card no longer exists.' }, 404);
api.post('/messages/:id/app', async (c) => { const b = await body(c), m = decide(c.req.param('id'), Array.isArray(b.yes) ? b.yes.map(Number) : []); return m ? c.json(m) : noCard(c); });
api.post('/messages/:id/app/stop', (c) => { stopActions(c.req.param('id')); return c.json({ ok: true }); });
api.post('/messages/:id/app/:n/undo', (c) => { const m = undoAction(c.req.param('id'), Number(c.req.param('n'))); return m ? c.json(m) : noCard(c); });

/* speech files for Live */
onVoiceEvent(emit);
api.get('/voice', async (c) => c.json({ packs: packs(), secure: await secureAddress(PORT) }));
api.post('/voice/:pack', async (c) => { const key = String((await body(c)).key ?? '').trim(); fetchPack(c.req.param('pack'), key || undefined); return c.json(packs()); });
api.post('/voice/:pack/stop', (c) => { stopPack(c.req.param('pack')); return c.json(packs()); });
api.delete('/voice/:pack', (c) => { removePack(c.req.param('pack')); return c.json(packs()); });
api.get('/voice/:pack/:file', (c) => {
  const f = voiceFile(c.req.param('pack'), c.req.param('file'));
  if (!f) return c.json({ error: 'This voice is not downloaded yet.' }, 404);
  return c.body(Readable.toWeb(f.stream()) as ReadableStream, 200, { 'Content-Type': c.req.param('file').endsWith('.json') ? 'application/json' : 'application/octet-stream', 'Content-Length': String(f.size), 'Cache-Control': 'private, max-age=31536000, immutable' });
});

/* scheduled tasks and notifications */
const tried = <T>(f: () => T): T => { try { return f(); } catch (e) { throw new RequestError((e as Error).message); } };
api.post('/schedules', async (c) => { const b = await body(c); return c.json(tried(() => saveSchedule(b))); });
api.patch('/schedules/:id', async (c) => { const b = await body(c); return c.json(tried(() => saveSchedule(b, c.req.param('id')))); });
api.delete('/schedules/:id', (c) => c.json(removeSchedule(c.req.param('id'))));
api.post('/schedules/:id/run', (c) => { void start(c.req.param('id')); return c.json({ ok: true }); });
api.post('/schedules/:id/stop', (c) => { stopSchedule(c.req.param('id')); return c.json({ ok: true }); });
api.post('/seen', async (c) => { const b = await body(c); if (b.window) { windowSeen(String(b.window), !!b.visible); if (b.visible && validZone(b.zone)) saveZone(b.zone); } if (b.id || b.path || b.all) { notices.seen(b.all ? {} : { id: b.id && String(b.id), path: b.path && String(b.path) }); tellNotices(); } return c.json({ ok: true }); });
api.get('/push', async (c) => c.json({ key: publicKey(), devices: listDevices(), secure: await secureAddress(PORT) }));
api.post('/push', async (c) => { const d = addDevice(await body(c)); return d ? c.json(d) : c.json({ error: 'This browser uses a push service the app does not know.' }, 400); });
api.post('/push/test', async (c) => { const r = await push({ title: 'Notifications work', body: 'This is how AI Chat tells you when something is ready.', path: '/settings/notifications' }, String((await body(c)).endpoint)); return r.sent ? c.json(r) : c.json({ error: r.error ?? 'This device is not switched on yet.' }, 400); });
api.post('/push/remove', async (c) => c.json(removeDevice(String((await body(c)).id))));

/* tools of other services, and this app as a tool for others */
onTools(emit);
api.use('/tools/*', async (c, next) => {
  if (c.req.method !== 'GET' && !(await isOwner(getConnInfo(c).remote.address ?? '', (n) => c.req.header(n)))) return c.json({ error: 'Only the owner of the computer AI Chat runs on can change this.' }, 403);
  return next();
});
api.get('/tools/state', async (c) => c.json({ servers: listServers(), keys: listKeys(), secure: await secureAddress(PORT) }));
api.post('/tools/servers', async (c) => { const b = await body(c); try { if (b.config) { let l = listServers(); for (const s of tried(() => readConfig(String(b.config))).slice(0, 20)) l = await saveServer(s); return c.json(l); } return c.json(await saveServer(b)); } catch (e) { throw new RequestError((e as Error).message); } });
api.delete('/tools/servers/:id', (c) => c.json(removeServer(c.req.param('id'))));
api.post('/tools/servers/:id/on', async (c) => c.json(await switchServer(c.req.param('id'), !!(await body(c)).on)));
api.post('/tools/servers/:id/retry', async (c) => c.json(await retryServer(c.req.param('id'))));
api.post('/tools/servers/:id/rule', async (c) => { const b = await body(c); return c.json(setRule(c.req.param('id'), b.tool ?? null, b.rule ?? null)); });
api.post('/tools/servers/:id/signin', async (c) => {
  // Services only send people back to a secure address, so that one is used when there is one.
  const here = new URL(c.req.header('origin') ?? `http://localhost:${PORT}`).origin, to = here.startsWith('https:') || /\/\/(localhost|127\.0\.0\.1)/.test(here) ? here : (await secureAddress(PORT)) ?? here;
  try { return c.json({ url: await startSignIn(c.req.param('id'), to) }); } catch (e) { throw new RequestError((e as Error).message); }
});
api.post('/tools/servers/:id/signout', (c) => c.json(signOut(c.req.param('id'))));
api.get('/tools/signed-in', async (c) => {
  try { if (!c.req.query('code')) throw new Error(c.req.query('error_description') ?? 'The sign-in was cancelled.'); const id = await finishSignIn(c.req.query('state') ?? '', c.req.query('code')!); return c.redirect(`/settings/tools?ready=${encodeURIComponent(id)}`); } catch (e) { return c.redirect(`/settings/tools?problem=${encodeURIComponent((e as Error).message.slice(0, 200))}`); }
});
api.post('/tools/keys', async (c) => { const b = await body(c); return c.json(makeKey(b.name, b.level)); });
api.delete('/tools/keys/:id', (c) => c.json(removeKey(c.req.param('id'))));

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
  stopThread(id);
  threads.remove(id);
  emit({ type: 'thread-removed', id });
  return c.json({ ok: true });
});
/* how full a chat is, and making room */
api.get('/threads/:id/room', (c) => { const r = roomNow(c.req.param('id'), c.req.query('model')); return r ? c.json(r) : c.json({ error: 'This conversation no longer exists.' }, 404); });
api.post('/threads/:id/compact', async (c) => { const b = await body(c); return c.json(await compactNow(c.req.param('id'), b.model && String(b.model), String(b.keep ?? '').trim().slice(0, 500))); });
api.post('/threads/:id/compact/stop', (c) => { stopCompact(c.req.param('id')); return c.json({ ok: true }); });
/* help while writing */
api.post('/draft/ideas', async (c) => c.json({ ideas: await sharpen(await body(c), c.req.raw.signal) }));
api.post('/draft/ready', async (c) => { readyDraft((await body(c)).model); return c.json({ ok: true }); });
api.post('/draft/rest', async (c) => c.json({ rest: await finish(await body(c), c.req.raw.signal) }));
api.post('/messages/:id/next', (c) => c.json({ ok: guessNow(c.req.param('id')) }));
api.delete('/messages/:id/compact', (c) => { const m = undoCompact(c.req.param('id')); return m ? c.json(m) : c.json({ error: 'This summary is already gone.' }, 404); });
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
  const { ui, suggest, heard } = await body(c);
  if (typeof heard === 'string' && m.role === 'assistant') m.metadata.heard = heard.slice(0, 8000);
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
api.delete('/projects/:id', (c) => { projects.remove(c.req.param('id')); memoryNews(); return c.json({ ok: true }); });
api.get('/projects/:id/previews', (c) => c.json(Object.fromEntries(threads.list().filter((t) => t.projectId === c.req.param('id') && t.leaf).map((t) => [t.id, (messages.get(t.leaf!)?.parts ?? []).filter((p) => p.type === 'text').map((p) => p.text).join(' ').slice(0, 4000)]))));
api.get('/projects/:id/files', (c) => c.json(projects.files(c.req.param('id'))));
api.post('/projects/:id/files', async (c) => {
  const { name, content } = await body(c);
  if (typeof content !== 'string' || content.length > 2_000_000) return c.json({ error: 'Text files up to 2 MB only.' }, 400);
  return c.json(projects.addFile(c.req.param('id'), String(name).slice(0, 200), content));
});
api.delete('/projects/:id/files/:file', (c) => { projects.removeFile(c.req.param('file')); return c.json(projects.files(c.req.param('id'))); });

/* small collections */
const memoryNews = () => { const list = memories.list(); emit({ type: 'memories', memories: list }); return list; };
const UNSAFE = 'This looks like a password, key or card number. Notes go to the model with every message, so this is not a safe place for it.';
const placeOf = (b: any) => ({ ...(b.kind !== undefined && { kind: kindOf(b.kind) ?? null }), ...(b.projectId !== undefined && { projectId: typeof b.projectId === 'string' ? b.projectId : null }) });
api.post('/memories', async (c) => { const b = await body(c), text = String(b.text ?? '').trim().slice(0, 1000); if (!text) return c.json({ error: 'Write what to remember.' }, 400); if (looksSecret(text)) return c.json({ error: UNSAFE }, 400); memories.add(text, 'you', null, undefined, placeOf(b)); return c.json(memoryNews()); });
/** Brings back notes exactly as they were. */
api.post('/memories/restore', async (c) => { const list = (await body(c)).items; for (const m of Array.isArray(list) ? list.slice(0, 1000) : []) if (typeof m?.id === 'string' && typeof m.text === 'string' && m.text.trim()) memories.add(m.text.slice(0, 1000), m.source === 'chat' ? 'chat' : 'you', typeof m.threadId === 'string' ? m.threadId : null, m.id, { ...placeOf(m), ...(Number.isFinite(m.created) && { created: m.created }), ...(Number.isFinite(m.updated) && { updated: m.updated }) }); return c.json(memoryNews()); });
api.post('/memories/forget', async (c) => { const ids = (await body(c)).ids; for (const id of Array.isArray(ids) ? ids : []) memories.remove(String(id)); return c.json(memoryNews()); });
api.post('/memories/sort', async (c) => { await sortMemory().catch((e) => console.error('[memory]', String(e).slice(0, 200))); return c.json(memoryNews()); });
api.patch('/memories/:id', async (c) => { const b = await body(c), id = c.req.param('id'), text = b.text === undefined ? undefined : String(b.text).trim().slice(0, 1000); if (text === '') return c.json({ error: 'Write what to remember.' }, 400); if (text && looksSecret(text)) return c.json({ error: UNSAFE }, 400); if (text) memories.update(id, text); memories.place(id, placeOf(b)); return c.json(memoryNews()); });
api.delete('/memories/:id', (c) => { memories.remove(c.req.param('id')); return c.json(memoryNews()); });
api.delete('/memories', (c) => { memories.clear(); return c.json(memoryNews()); });
api.post('/messages/:id/memory/:n/undo', (c) => {
  const m = messages.get(c.req.param('id')), note = m?.metadata.memory?.[Number(c.req.param('n'))];
  if (!m || !note) return c.json({ error: 'This can no longer be taken back.' }, 404);
  if (!note.undone) { undoMemory(note); messages.save(m, threads.get(m.threadId)?.temporary); emit({ type: 'message', message: m }); }
  return c.json(memoryNews());
});
api.post('/prompts', async (c) => c.json(prompts.save(await body(c))));
api.delete('/prompts/:id', (c) => c.json(prompts.remove(c.req.param('id'))));
api.post('/styles', async (c) => c.json(styles.save(await body(c))));
api.delete('/styles/:id', (c) => c.json(styles.remove(c.req.param('id'))));
api.post('/components', async (c) => c.json(components.save(await body(c))));
api.delete('/components/:id', (c) => c.json(components.remove(c.req.param('id'))));
api.get('/usage', (c) => c.json(usage.list()));
api.get('/export', (c) => {
  c.header('Content-Disposition', `attachment; filename="ai-chat-${new Date().toLocaleDateString('en-CA')}.json"`);
  return c.json({ exported: new Date().toISOString(), settings: getSettings(), projects: projects.list(), memories: memories.list(), prompts: prompts.list(), styles: styles.list(), components: components.list(), schedules: schedules.list(), files: files.list().map((f) => ({ ...f, preview: undefined, data: files.get(f.id)!.data, comments: comments.list(f.id) })), threads: threads.list().map((t) => ({ ...t, messages: messages.list(t.id).map((m) => ({ ...m, parts: m.parts.map((p) => { const b = p.type === 'file' ? uploads.read(p.url) : undefined; return b ? { ...p, url: `data:${p.mediaType};base64,${b.toString('base64')}` } : p; }) })) })) });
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
app.all('/mcp/run/:token', (c) => (/^(::ffff:)?127\.0\.0\.1$|^::1$/.test(getConnInfo(c).remote.address ?? '') && !c.req.header('x-forwarded-for') ? gateway(c.req.param('token'), c.req.raw) : c.text('Not here', 403)));
app.all('/mcp', (c) => shared(c.req.raw));

/* the app itself */
app.use(compress());
const root = relative(process.cwd(), DIST) || '.';
app.use('/assets/*', async (c, next) => { await next(); if (c.res.ok) c.header('Cache-Control', 'public, max-age=31536000, immutable'); });
app.use('/sandbox/*', async (c, next) => { await next(); c.header('Cache-Control', c.req.query('v') ? 'public, max-age=31536000, immutable' : 'no-cache'); });
app.use('/sw.js', async (c, next) => { await next(); c.header('Cache-Control', 'no-cache'); });
// The page itself is asked for every time, or a browser goes on showing an older version of the app.
app.use('*', async (c, next) => { await next(); if (/text\/html/.test(c.res.headers.get('content-type') ?? '') && !c.res.headers.get('cache-control')) c.header('Cache-Control', 'no-cache'); });
app.use('*', serveStatic({ root }));
app.get('*', serveStatic({ path: join(root, 'index.html') }));

if (!existsSync(join(DIST, 'index.html'))) console.warn('The interface is not built yet. Run: npm run build');
repairInterrupted();
repairFiles();
uploads.sweep();
const server = serve({ fetch: app.fetch, port: PORT, hostname: '0.0.0.0' }, () => {
  const tail = Object.values(networkInterfaces()).flat().find((i) => i?.family === 'IPv4' && trusted(i.address) && !i.internal)?.address;
  startClock();
  connectAll();
  console.log(`AI Chat is running\n  http://localhost:${PORT}${tail ? `\n  http://${tail}:${PORT}` : ''}`);
});
server.on('error', (e: NodeJS.ErrnoException) => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is already in use. Start with another one: PORT=4860 npm start` : e.message);
  process.exit(1);
});
const bye = () => { stopClock(); closeDraft(); void Promise.all([closeProviders(), closeAll()]).finally(() => { server.close(); process.exit(0); }); };
process.on('SIGINT', bye);
process.on('SIGTERM', bye);
