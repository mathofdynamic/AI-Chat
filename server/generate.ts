import { generateText, readUIMessageStream, streamText, toUIMessageStream, type ModelMessage, type UIMessageChunk } from 'ai';
import type { AppEvent, ChatMessage, Effort, MessageMeta, SendRequest, Thread, UiLevel } from '../shared/types';
import { getSettings, messages, newId, threads, tx, uploads, usage } from './db';
import { findModel, helperModel, noteAuthFailure, noteAuthOk, resolveModel } from './providers';
import { projectKnowledge, systemPrompt } from './prompt';
import { files, filesForModel, keepFiles, onFileEvent, shortened, suggestions } from './files';

/**
 * Answers are generated here, not in the request that asked for them. A browser can close,
 * reload or open a second window: it replays what was written so far and follows along.
 */
interface Run { id: string; threadId: string; chunks: UIMessageChunk[]; followers: Set<(c: UIMessageChunk | null) => void>; abort: AbortController; done: boolean }
const runs = new Map<string, Run>();

/* ---------- app-wide events ---------- */
const listeners = new Set<(e: AppEvent) => void>();
export const onEvent = (fn: (e: AppEvent) => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export const emit = (e: AppEvent) => listeners.forEach((l) => l(e));
onFileEvent(emit);

export const running = (threadId: string) => [...runs.values()].filter((r) => r.threadId === threadId && !r.done).map((r) => r.id);
export const allRunning = () => [...runs.values()].filter((r) => !r.done).map((r) => ({ id: r.id, threadId: r.threadId }));

export function follow(id: string, fn: (c: UIMessageChunk | null) => void): (() => void) | undefined {
  const run = runs.get(id);
  if (!run) return undefined;
  run.chunks.forEach((c) => fn(c));
  if (run.done) { fn(null); return () => {}; }
  run.followers.add(fn);
  return () => { run.followers.delete(fn); };
}
export function stop(ids: string[]) {
  ids.forEach((id) => runs.get(id)?.abort.abort());
}

/* ---------- conversation → model messages ---------- */
export function toModelMessages(path: ChatMessage[], knowledge?: string, current?: string): ModelMessage[] {
  const out: ModelMessage[] = [];
  let images = 0; // counted through the whole conversation, so "image:3" means one picture
  const lastUser = path.findLast((m) => m.role === 'user');
  if (knowledge) out.push({ role: 'user', content: knowledge }, { role: 'assistant', content: 'Thanks, I have the project files and will use them where they help.' });
  for (const m of path) {
    if (m.role === 'assistant') {
      const text = shortened(m, m.parts.filter((p) => p.type === 'text').map((p) => p.text).join('\n\n')).trim();
      const ui = m.metadata.ui && Object.keys(m.metadata.ui).length ? `\n\n[What the user has entered in the interface above: ${JSON.stringify(m.metadata.ui).slice(0, 4000)}]` : '';
      out.push({ role: 'assistant', content: (text || '(no answer was written)') + ui });
      continue;
    }
    const content: any[] = [];
    if (m === lastUser && current) content.push({ type: 'text', text: current });
    for (const p of m.parts) {
      if (p.type === 'text') content.push({ type: 'text', text: p.text });
      else if (p.type === 'data-file') content.push({ type: 'text', text: `<attachment name="${p.data.name}">\n${p.data.data}\n</attachment>` });
      else if (p.type === 'data-quote') content.push({ type: 'text', text: `About this part of the conversation:\n> ${String(p.data.text).replace(/\n/g, '\n> ')}` });
      else if (p.type === 'data-work') content.push({ type: 'text', text: `[The user attached the file "${p.data.title}" (file ${p.data.id}).]` });
      else if (p.type === 'data-form') content.push({ type: 'text', text: `Values from the interface: ${JSON.stringify(p.data)}` });
      else if (p.type === 'file') {
        const inline = String(p.url).startsWith('data:'), bytes = inline ? undefined : uploads.read(p.url);
        if (!inline && !bytes) content.push({ type: 'text', text: `[The file ${p.filename} is no longer available]` });
        else if (!p.mediaType.startsWith('image/')) content.push({ type: 'text', text: `<attachment name="${p.filename}">\n${bytes!.toString('utf8')}\n</attachment>` });
        // The label marks the place in the sentence, because some models receive pictures separately from the text.
        else content.push({ type: 'text', text: `[Image ${++images}: ${p.filename ?? 'picture'}]` }, { type: 'file', mediaType: p.mediaType, data: inline ? String(p.url).replace(/^data:[^,]*,/, '') : bytes!.toString('base64') });
      }
    }
    out.push({ role: 'user', content });
  }
  return out;
}

/* ---------- send ---------- */
export class RequestError extends Error {}

export function send(req: SendRequest): { thread: Thread; messages: ChatMessage[] } {
  const settings = getSettings();
  const models = [...new Set(req.models)].slice(0, 3);
  if (!models.length) throw new RequestError('Pick a model first.');
  for (const m of models) if (!findModel(m)) throw new RequestError(`The model "${m}" is not available. Pick another one.`);

  let thread = req.threadId ? threads.get(req.threadId) : undefined;
  if (req.threadId && !thread) throw new RequestError('This conversation no longer exists.');
  const made: ChatMessage[] = [];
  tx(() => {
    thread ??= threads.create({ projectId: req.projectId ?? null, temporary: !!req.temporary, model: models[0]! });
    const parent = req.parentId ? messages.get(req.parentId) : undefined;
    if (req.parentId && parent?.threadId !== thread.id) throw new RequestError('That message is not part of this conversation.');
    let userId = req.parentId;
    if (req.text !== undefined || req.content) {
      const parts: any[] = [];
      const extra = req.extraParts;
      if (Array.isArray(extra)) parts.push(...extra.filter((p) => p?.type === 'data-quote' || p?.type === 'data-form' || (p?.type === 'data-work' && files.get(String(p.data?.id)))));
      for (const p of req.content ?? [{ type: 'text', text: req.text }]) {
        if (p?.type === 'text' && p.text) parts.push({ type: 'text', text: String(p.text) });
        else if (p?.type === 'data-file') parts.push(p);
        else if (p?.type === 'file') {
          if (!String(p.url).startsWith('data:image/') && !uploads.read(p.url)) throw new RequestError(`The file ${p.filename} did not arrive. Attach it again.`);
          parts.push({ type: 'file', filename: String(p.filename).slice(0, 200), mediaType: String(p.mediaType), url: p.url, size: Number(p.size) || 0 });
        }
      }
      if (!parts.length) throw new RequestError('Write a message first.');
      const user: ChatMessage = { id: newId(), threadId: thread.id, parentId: req.parentId, role: 'user', parts, metadata: {}, created: Date.now() };
      messages.save(user, thread.temporary);
      made.push(user);
      userId = user.id;
    } else if (parent?.role !== 'user') throw new RequestError('There is no question to answer again.');

    const compare = models.length > 1 ? newId() : undefined;
    models.forEach((model, i) => {
      const info = findModel(model)!;
      const metadata: MessageMeta = {
        model, modelName: info.name, status: 'streaming', startedAt: Date.now(), search: req.search,
        ...(info.efforts.length && { effort: req.effort ?? 'medium' }), ...(req.style !== 'normal' && { style: req.style }), ...(compare && { compare }), ...(req.make && { make: req.make }),
      };
      const m: ChatMessage = { id: newId(), threadId: thread!.id, parentId: userId, role: 'assistant', parts: [], metadata, created: Date.now() + 1 + i };
      messages.save(m, thread!.temporary);
      made.push(m);
    });
    thread = threads.update(thread.id, { leaf: made.find((m) => m.role === 'assistant')!.id, model: models[0]! }, true)!;
  });
  emit({ type: 'thread', thread: thread! });
  if (settings.autoTitle && thread!.titleSource === 'none' && made[0]?.role === 'user') void name(thread!.id, made[0], models[0]!).catch((e) => console.error('[title]', String(e).slice(0, 200)));
  for (const m of made) if (m.role === 'assistant') void answer(thread!, m, { effort: req.effort, search: req.search, style: req.style, ui: req.ui });
  return { thread: thread!, messages: made };
}

function explain(e: unknown): { error: string; errorKind: MessageMeta['errorKind'] } {
  const raw = e instanceof Error ? e.message : typeof e === 'string' ? e : JSON.stringify(e);
  const text = raw.replace(/^(APICallError|Error):\s*/, '').slice(0, 600);
  if (/sign in again|log ?out|not logged in|login|unauthori[sz]ed|authentication|invalid api key|\b401\b/i.test(text)) return { error: text, errorKind: 'auth' };
  if (/limit reached|usage limit|rate.?limit|too many requests|quota|\b429\b/i.test(text)) return { error: text, errorKind: 'limit' };
  return { error: text || 'The model stopped without an answer.', errorKind: 'other' };
}

async function answer(thread: Thread, message: ChatMessage, o: { effort?: Effort; search: boolean; style: string; ui: UiLevel }) {
  const run: Run = { id: message.id, threadId: thread.id, chunks: [], followers: new Set(), abort: new AbortController(), done: false };
  runs.set(run.id, run);
  const push = (c: UIMessageChunk) => { run.chunks.push(c); run.followers.forEach((f) => f(c)); };
  const meta = message.metadata;
  const provider = meta.model!.split(':')[0]!;
  const persist = () => messages.save(message, thread.temporary);
  let failure: unknown;
  let reasoningFrom = 0;
  let lastSave = Date.now();

  try {
    const settings = getSettings();
    const path = messages.path(thread.id, message.parentId);
    const result = streamText({
      model: resolveModel(meta.model!, { effort: o.effort, search: o.search }),
      instructions: systemPrompt({ settings, style: o.style, ui: o.ui, projectId: thread.projectId, temporary: thread.temporary, search: o.search, modelName: meta.modelName ?? 'an AI model', make: meta.make, ...suggestions(path) }),
      messages: toModelMessages(path, projectKnowledge(thread.projectId), filesForModel(path)),
      abortSignal: run.abort.signal,
      maxRetries: 1,
      onError: ({ error }) => { failure ??= error; },
    });
    const stream = toUIMessageStream({
      stream: result.stream, sendReasoning: true, sendSources: true, sendStart: true,
      onError: (e) => { failure ??= e; return explain(e).error; },
    });
    const [live, stored] = stream.tee();
    const building = (async () => {
      for await (const m of readUIMessageStream({ stream: stored, terminateOnError: false })) {
        message.parts = m.parts;
        if (Date.now() - lastSave > 3000) { lastSave = Date.now(); persist(); }
      }
    })().catch(() => {});
    for await (const c of live as unknown as AsyncIterable<UIMessageChunk>) {
      if (c.type === 'error' || c.type === 'finish' || c.type === 'abort') continue; // the final status goes out once, below
      if (c.type === 'reasoning-start') reasoningFrom ||= Date.now();
      if (c.type === 'reasoning-end' && reasoningFrom) { meta.reasoningMs = (meta.reasoningMs ?? 0) + Date.now() - reasoningFrom; reasoningFrom = 0; }
      if (c.type === 'text-delta') meta.firstTokenAt ??= Date.now();
      push(c);
    }
    await building;
    if (!failure && !run.abort.signal.aborted) {
      const u = await result.usage;
      meta.input = u.inputTokens ?? 0;
      meta.output = u.outputTokens ?? 0;
    }
  } catch (e) {
    failure ??= e;
  }

  meta.finishedAt = Date.now();
  if (run.abort.signal.aborted) meta.status = 'stopped';
  else if (failure || !message.parts.some((p) => p.type === 'text' && p.text.trim())) {
    meta.status = 'error';
    Object.assign(meta, explain(failure ?? 'The model stopped without writing an answer.'));
    if (meta.errorKind === 'auth') noteAuthFailure(provider);
  } else {
    meta.status = 'done';
    noteAuthOk(provider);
    usage.add(meta.model!, meta.input ?? 0, meta.output ?? 0);
  }
  message.parts = message.parts.map((p) => (p.state === 'streaming' ? { ...p, state: 'done' } : p));
  if (threads.get(thread.id)) { keepFiles(message, threads.get(thread.id)!, messages.path(thread.id, message.parentId)); persist(); }
  push({ type: 'message-metadata', messageMetadata: meta } as UIMessageChunk);
  push({ type: 'finish' } as UIMessageChunk);
  run.done = true;
  run.followers.forEach((f) => f(null));
  run.followers.clear();
  setTimeout(() => runs.delete(run.id), 60_000).unref();
  emit({ type: 'message', message });
  if (meta.status === 'done' && threads.get(thread.id)) void afterwards(thread.id, message).catch((e) => console.error('[helper]', String(e).slice(0, 200)));
}

const textOf = (m?: ChatMessage) => (m ? shortened(m, m.parts.filter((p: any) => p.type === 'text').map((p: any) => p.text).join('\n')) : '');
/** Names a new conversation from its first message, while the answer is still being written. */
async function name(threadId: string, first: ChatMessage, model: string) {
  const files = first.parts.map((p: any) => (p.type === 'data-file' ? p.data.name : p.type === 'file' ? p.filename : p.type === 'data-work' ? p.data.title : '')).filter(Boolean).join(', ');
  const question = textOf(first).slice(0, 1500);
  let title = '';
  try {
    const { text } = await generateText({
      model: helperModel(model),
      instructions: "You name conversations. You never answer them. Reply with a specific label of 2 to 6 words that says what the person wants. Write it in the language the person wrote in: an English message gets an English label, a Persian one a Persian label. No quotes, no full stop, nothing else.",
      prompt: `<first-message>\n${question}\n${files ? `Attached: ${files}` : ''}\n</first-message>`,
      abortSignal: AbortSignal.timeout(45_000),
    });
    title = clean(text);
  } finally {
    const now = threads.get(threadId);
    if (now?.titleSource === 'none') {
      const t = threads.update(threadId, { title: title || clean(question) || files || 'Conversation', titleSource: 'auto' });
      if (t) emit({ type: 'thread', thread: t });
    }
  }
}
const clean = (s: string) => s.trim().split('\n')[0]!.replace(/^(title:\s*)?["'«*]*/i, '').replace(/["'».*]+$/, '').slice(0, 80);

/** Suggests what to ask next, with a small model. */
async function afterwards(threadId: string, message: ChatMessage) {
  if (!getSettings().followups) return;
  const question = textOf(message.parentId ? messages.get(message.parentId) : undefined).slice(0, 1500);
  const { text } = await generateText({
    model: helperModel(message.metadata.model!),
    instructions: `You suggest follow-up questions. You never answer. Write three short questions the user might ask next, in the user's voice and language, each different and under 12 words. One per line, no numbering, nothing else.`,
    prompt: `<user>\n${question || '(sent an attachment)'}\n</user>\n<assistant>\n${textOf(message).slice(0, 2500)}\n</assistant>`,
    abortSignal: AbortSignal.timeout(45_000),
  });
  const next = text.split('\n').map((l) => l.replace(/^[\s\-*\d.)]+|["*]+$/g, '').trim()).filter((l) => l.length > 3 && l.length < 140).slice(0, 3);
  const fresh = messages.get(message.id);
  if (!next.length || !fresh) return;
  fresh.metadata.followups = next;
  messages.save(fresh, threads.get(threadId)?.temporary);
  emit({ type: 'message', message: fresh });
}
export async function retitle(threadId: string) {
  const thread = threads.get(threadId);
  if (!thread?.leaf) return;
  const last = messages.path(threadId, thread.leaf);
  const { text } = await generateText({
    model: helperModel(thread.model),
    instructions: "Name this conversation in 2 to 6 words, in the language the user writes in (English chat, English title). Reply with the title only: no quotes, no full stop.",
    prompt: last.map((m) => `<${m.role}>${textOf(m).slice(0, 1200)}</${m.role}>`).join('\n').slice(-8000),
    abortSignal: AbortSignal.timeout(45_000),
  });
  const t = threads.update(threadId, { title: clean(text), titleSource: 'auto' });
  if (t) emit({ type: 'thread', thread: t });
}

/** Answers cut off by a restart are marked, not left spinning. */
export function repairInterrupted() {
  for (const t of threads.list()) for (const m of messages.list(t.id)) {
    if (m.metadata.status === 'streaming') {
      m.metadata.status = m.parts.length ? 'stopped' : 'error';
      if (!m.parts.length) Object.assign(m.metadata, { error: 'The app was restarted before this answer was written.', errorKind: 'other' });
      messages.save(m);
    }
  }
}
