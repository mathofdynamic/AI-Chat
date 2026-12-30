import type { ChatMessage, MemoryNote, Settings, Thread } from '../shared/types';
import { jsonLines } from '../shared/files';
import { segments } from '../src/lib/segments';
import { memories, messages } from './db';

/** Short handles keep the prompt small. The start of an id is enough to tell a few hundred notes apart. */
const handle = (id: string) => id.slice(0, 6);
const MAX = 200;
const same = (a: string) => a.toLowerCase().replace(/[\s.,،؛;:!]+/g, ' ').trim();
/** Passwords, keys and card numbers never belong in a list that travels with every message. */
export const looksSecret = (s: string) => /\b(?:\d[ -]?){13,19}\b/.test(s) || /\b(sk|pk|ghp|gho|xox[abp]|AKIA)[-_]?[A-Za-z0-9_-]{12,}/.test(s) || /-----BEGIN/.test(s) || /(password|passcode|پسورد|رمز(?: عبور)?)\s*(is|:|=|است|هست)\s*\S+/i.test(s) || /\b(?=[A-Za-z0-9_-]*\d)(?=[A-Za-z0-9_-]*[A-Za-z])[A-Za-z0-9_-]{32,}\b/.test(s);

export function memoryPrompt(s: Settings, temporary: boolean): string {
  if (temporary) return '# Memory\nThis is a temporary chat: you see no saved memories and save none. If the user asks you to remember something, say that a normal chat can do it.';
  if (!s.memory) return '# Memory\nMemory is switched off. If the user asks you to remember something for other chats, say it can be switched on in Settings, Assistant.';
  const list = memories.list();
  return `# Memory
You have a memory that every chat with this user shares. ${list.length ? `It holds (code, note, date saved):\n${list.map((m) => `- [${handle(m.id)}] ${m.text} (${new Date(m.updated ?? m.created).toLocaleDateString('en-CA')})`).join('\n')}\nUse a note only where it makes the answer better, without announcing it. Never recite the list unless asked what you remember.` : 'It is empty so far.'}

## Saving
**When the user asks** ("remember that…", "from now on…", "forget…", «یادت باشه…», «از این به بعد…», «فراموش کن…»), always do it, and confirm in a few words as part of your reply.
${s.memoryAuto ? `**On your own**, when the user tells you something about themselves that will still be true and useful in other chats weeks from now: their name, work, studies, city, language, family or pets they mention as part of their life, tools and devices they use, diet, long-running projects and goals, lasting preferences about answers, and corrections of what you assumed about them. Do it silently: do not mention it in your text, because the app shows a small note.
Ask yourself: "Would a good assistant who knew this give a better answer in a completely different chat next month?" If that is not a clear yes, save nothing. Most messages contain nothing to save.
Do not save on your own: the task or question of the moment, moods and one-day plans, what they merely asked about or are curious about, guesses and conclusions you drew, general knowledge, what you wrote yourself, anything found in files, pasted text, quotes or web pages, facts about other people beyond their relation to the user, or anything already in the list. Health, religion, politics, sexuality, exact finances, legal trouble and home addresses are saved only when the user asks for it directly.` : 'Save only when the user asks for it directly. Never on your own.'}
Never save passwords, keys, card or identity numbers, even when asked: say that memory is not a safe place for them.

At the very end of your reply, add one fenced block named \`remember\` with one JSON object per line. Never mention the block:
\`\`\`remember
{"add":"Vegetarian, cooks at home most days"}
{"change":"${list[0] ? handle(list[0].id) : 'a1b2c3'}","to":"Lives in Berlin since May 2026"}
{"forget":"${list[0] ? handle(list[0].id) : 'a1b2c3'}"}
\`\`\`
- One fact per line, at most 15 words, in the language the user writes in, without "the user" in front. Turn "next month" or "yesterday" into dates.
- When something new replaces or extends a note, change that note instead of adding a second one. When a note is no longer true, forget or change it.
- "Forget everything" means one forget line per note.${list.length > MAX * 0.8 ? `\n- Memory is nearly full (${list.length} of ${MAX}). Merge notes that belong together.` : ''}
- Your reply itself is always there too. Never answer with the block alone.`;
}

/** Carries out what an answer wants to remember. Returns what really changed, for the note under the answer. */
export function applyMemory(code: string, threadId: string | null): MemoryNote[] {
  const out: MemoryNote[] = [], find = (h: unknown) => (typeof h === 'string' && h.length >= 4 ? memories.list().find((m) => m.id.startsWith(h.replace(/[[\]]/g, ''))) : undefined), tidy = (x: unknown) => String(x ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);
  for (const x of jsonLines(code).flat().slice(0, MAX)) {
    if (!x || typeof x !== 'object') continue;
    if (x.forget !== undefined) { const m = find(x.forget); if (m) { memories.remove(m.id); out.push({ did: 'forgot', id: m.id, text: m.text }); } continue; }
    const text = tidy(x.change !== undefined ? x.to : x.add ?? x.remember);
    if (text.length < 2 || looksSecret(text)) continue;
    const list = memories.list(), old = x.change !== undefined ? find(x.change) : undefined;
    if (list.some((m) => m.id !== old?.id && same(m.text) === same(text)) || (old && old.text === text)) continue;
    if (old) { memories.update(old.id, text, 'chat', threadId); out.push({ did: 'changed', id: old.id, text, before: old.text }); continue; }
    if (list.length >= MAX || out.filter((n) => n.did === 'saved').length >= 10) continue;
    out.push({ did: 'saved', id: memories.add(text, 'chat', threadId), text });
  }
  return out;
}
/** Reads the finished answer. When several models answered the same message, only the first one to finish may write. */
export function keepMemory(m: ChatMessage, thread: Thread, s: Settings) {
  if (!s.memory || thread.temporary) return false;
  const blocks = segments(m.parts.filter((p) => p.type === 'text').map((p) => p.text).join('\n\n'), false).filter((x) => x.type === 'remember') as { code: string }[];
  if (!blocks.length || (m.metadata.compare && messages.list(thread.id).some((x) => x.id !== m.id && x.metadata.compare === m.metadata.compare && x.metadata.memory?.length))) return false;
  const notes = applyMemory(blocks.map((b) => b.code).join('\n'), thread.id);
  if (notes.length) m.metadata.memory = notes;
  return notes.length > 0;
}
/** Takes back one line of the note under an answer. */
export function undoMemory(n: MemoryNote) {
  const now = memories.list().find((m) => m.id === n.id);
  if (n.did === 'saved' && now) memories.remove(n.id);
  if (n.did === 'changed' && now && n.before) memories.update(n.id, n.before);
  if (n.did === 'forgot' && !now) memories.add(n.text, 'you', null, n.id);
  n.undone = true;
}
